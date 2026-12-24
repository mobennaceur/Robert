import type { IncomingMessage, Server } from 'node:http';
import type { Socket } from 'node:net';
import { type WebSocket, WebSocketServer } from 'ws';
import { AppError } from '../core/api/errors.ts';
import { OPS, onMap, type Platform } from '../core/api/index.ts';
import { livePerson, livePlaces, metBefore, openSteps, recordSignal, recordStep } from '../core/api/live.ts';
import { apartFrom } from '../core/api/operations/safe.ts';
import type { Point, Route } from '../core/domain/geo.ts';
import { readMessage } from '../core/live/check.ts';
import { Host, type Known } from '../core/live/host.ts';
import type { RouteInfo } from '../core/live/protocol.ts';
import { World } from '../core/live/world.ts';
import { randomId } from '../core/ports.ts';
import type { Config } from './config.ts';
import { Limits } from './limits.ts';
import type { Log } from './log.ts';

const PATH = '/v1/live';
/** Garde-fous par connexion. Un téléphone normal envoie au plus une position toutes les deux secondes. */
const RULE = { messages: 30, everyMs: 10_000, bytes: 4_096, helloMs: 10_000, silentMs: 25_000, lateBytes: 1_000_000, faults: 5 };

const info = (r: Route): RouteInfo => ({
  line: r.line,
  meters: Math.max(1, r.distanceM),
  seconds: Math.max(1, r.durationS),
  estimated: r.estimated,
});

/**
 * Le monde réel, servi par WebSocket. Les positions restent en mémoire ; seules les étapes d'une course sont écrites en base,
 * avant d'être annoncées aux téléphones.
 */
export async function openLive(deps: { server: Server; platform: Platform; config: Config; log: Log }) {
  const { server, platform, config, log } = deps;
  const { geo } = platform.ports;
  const limits = new Limits();
  const world = new World({
    realm: 'real',
    display: config.display,
    rhythm: 3,
    id: randomId,
    route: (a, b, done) => {
      geo
        .route(a, b)
        .then((r) => done(info(r)))
        .catch((error) => log('warn', 'approche estimée', { error }));
    },
  });
  const host = new Host(world, {
    route: async (a: Point, b: Point) => info(await geo.route(a, b)),
    save: async (steps, signals) => {
      // Une alerte d'abord : elle ne doit attendre aucune écriture.
      for (const signal of signals) await platform.work(null, (ctx) => recordSignal(ctx, signal));
      // Une étape après l'autre, dans l'ordre : la base raconte la même course que les téléphones.
      for (const step of steps) await platform.work(null, (ctx) => recordStep(ctx, step));
    },
    identify: async (hello): Promise<Known | string> => {
      try {
        const { id } = await platform.run('me', {}, { token: hello.session });
        const { person, met, apart } = await platform.work(id, async (ctx) => ({
          person: await livePerson(ctx, hello.profile),
          met: hello.profile.role === 'client' ? await metBefore(ctx, id) : [],
          apart: await apartFrom(ctx, id),
        }));
        if (typeof person === 'string') return person;
        for (const pair of met) world.met.add(pair);
        keepApart(id, apart);
        return { id, profile: person };
      } catch (error) {
        if (error instanceof AppError && error.code === 'auth_required') return 'Votre session a expiré. Reconnectez-vous.';
        log('error', 'identification impossible', { error });
        return 'Le service ne peut pas vous reconnaître pour l’instant. Réessayez dans une minute.';
      }
    },
    call: async (id, name, input, session) => {
      if (!onMap(name)) throw new AppError('not_found');
      if (!limits.take(name, id)) throw new AppError('rate_limited');
      const out = await platform.run(name, input as never, { token: session });
      if (OPS[name].method !== 'GET') await learn(id);
      return out;
    },
    log: (level, message, data) => log(level, message, data),
  });
  /** Personnes séparées par un incident. Une séparation levée par le pilotage disparaît aussi de la carte. */
  const keepApart = (id: string, pairs: string[]) => {
    for (const pair of world.apart) if (pair.split('|').includes(id)) world.apart.delete(pair);
    for (const pair of pairs) world.apart.add(pair);
  };
  /** Un incident sépare deux personnes, une fiche de véhicule change les émissions annoncées : la carte l'apprend aussitôt. */
  const learn = async (id: string) => {
    const p = world.people.get(id);
    if (!p) return;
    const [person, apart] = await platform.work(
      id,
      async (ctx) => [await livePerson(ctx, p.profile), await apartFrom(ctx, id)] as const,
    );
    keepApart(id, apart);
    if (typeof person !== 'string' && person.role === p.role) p.profile = person;
  };

  // Le lien remis à un proche lit la course ici, en mémoire : aucune position n'est écrite en base.
  platform.ports.live = {
    follow: (accountId) => {
      const me = world.me(accountId, host.now());
      const p = world.people.get(accountId);
      return me?.ride && p ? { now: host.now(), ride: me.ride, alarm: p.alarm, profile: p.profile } : null;
    },
    seen: (accountId, name) => world.seenBy(accountId, name, host.now()),
  };

  const saved = await platform.work(null, openSteps);
  for (const { step, client, driver } of saved) world.resume(step, client, driver, host.now());
  if (saved.length) log('info', 'courses reprises', { rides: saved.length });

  const loadPlaces = async () => {
    world.options.places = await platform.work(null, livePlaces);
  };
  await loadPlaces();

  const wss = new WebSocketServer({ noServer: true, maxPayload: RULE.bytes });
  const alive = new WeakSet<WebSocket>();

  const allowed = (request: IncomingMessage) => {
    const { origin, host: name } = request.headers;
    // Un navigateur annonce toujours son origine : une autre page ne peut pas ouvrir une connexion au nom de la personne.
    return !origin || config.origins.includes(origin) || new URL(origin).host === name;
  };
  const refuse = (socket: Socket, status: string) =>
    socket.end(`HTTP/1.1 ${status}\r\nconnection: close\r\ncontent-length: 0\r\n\r\n`);
  server.on('upgrade', (request: IncomingMessage, socket: Socket, head: Buffer) => {
    socket.on('error', () => socket.destroy());
    const ip =
      (config.trustProxy && request.headers['x-forwarded-for']?.toString().split(',').pop()?.trim()) ||
      request.socket.remoteAddress ||
      '?';
    let fits = false;
    try {
      fits = new URL(request.url ?? '/', 'http://interne').pathname === PATH && allowed(request);
    } catch {
      fits = false;
    }
    if (!fits) return refuse(socket, '403 Forbidden');
    if (!limits.take('live', ip)) return refuse(socket, '429 Too Many Requests');
    wss.handleUpgrade(request, socket, head, (ws) => welcome(ws));
  });

  function welcome(ws: WebSocket) {
    alive.add(ws);
    const wire = host.connect({
      send: (m) => push(ws, JSON.stringify(m)),
      text: (raw) => push(ws, raw),
      close: () => ws.close(1008),
    });
    let greeted = false;
    let tokens = RULE.messages;
    let at = Date.now();
    let faults = 0;
    // Les messages d'un téléphone sont traités dans l'ordre où il les a envoyés.
    let turn: Promise<void> = Promise.resolve();
    const hello = setTimeout(() => !greeted && ws.close(1008), RULE.helloMs);
    ws.on('pong', () => alive.add(ws));
    ws.on('message', (data) => {
      const t = Date.now();
      tokens = Math.min(RULE.messages, tokens + ((t - at) * RULE.messages) / RULE.everyMs);
      at = t;
      if (--tokens < 0) {
        log('warn', 'connexion trop bavarde, fermée');
        return ws.close(1008);
      }
      const m = readMessage(data.toString());
      if (!m) {
        if (!greeted)
          push(ws, JSON.stringify({ t: 'bye', reason: 'Votre application n’a pas pu se présenter. Mettez-la à jour.' }));
        if (!greeted || ++faults >= RULE.faults) ws.close(1008);
        return;
      }
      if (m.t === 'hello') greeted = true;
      turn = turn.then(() => wire.receive(m)).catch((error) => log('error', 'message non traité', { error, kind: m.t }));
    });
    ws.on('close', () => {
      clearTimeout(hello);
      wire.close();
    });
    ws.on('error', () => ws.terminate());
  }
  const push = (ws: WebSocket, text: string) => {
    // Un téléphone trop lent accumulerait des messages périmés : il est coupé et reviendra avec un état à jour.
    if (ws.bufferedAmount > RULE.lateBytes) return ws.terminate();
    if (ws.readyState === ws.OPEN) ws.send(text);
  };

  let busy = false;
  let last = Date.now();
  let slowest = 0;
  const beat = async () => {
    if (busy) return;
    busy = true;
    const began = performance.now();
    const now = Date.now();
    try {
      await host.beat((now - last) / 1000);
    } catch (error) {
      log('error', 'battement du monde', { error });
    } finally {
      last = now;
      slowest = Math.max(slowest, performance.now() - began);
      busy = false;
    }
  };
  const timers = [
    setInterval(beat, 1_000),
    setInterval(() => {
      for (const ws of wss.clients) {
        if (!alive.has(ws)) {
          ws.terminate();
          continue;
        }
        alive.delete(ws);
        ws.ping();
      }
    }, RULE.silentMs),
    setInterval(() => {
      if (host.size) log('info', 'monde', { ...count(), slowestBeatMs: Math.round(slowest) });
      slowest = 0;
      limits.sweep();
      loadPlaces().catch((error) => log('warn', 'commerces non relus', { error }));
    }, 60_000),
  ];
  const count = () => {
    let drivers = 0;
    for (const p of world.people.values()) if (p.role === 'driver') drivers++;
    return { connections: host.size, clients: world.size - drivers, drivers, rides: world.rides.size };
  };

  return {
    world,
    host,
    count,
    close() {
      for (const t of timers) clearInterval(t);
      // 1012 : le serveur redémarre. Les téléphones reviennent d'eux-mêmes.
      for (const ws of wss.clients) ws.close(1012);
      wss.close();
      setTimeout(() => {
        for (const ws of wss.clients) ws.terminate();
      }, 1_500).unref();
    },
  };
}
