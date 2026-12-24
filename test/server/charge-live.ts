/*
 * Charge du monde réel : des milliers de téléphones reliés en même temps, dont une part roule et une part cherche.
 *   node test/server/charge-live.ts [téléphones] [secondes]
 * Le serveur tourne dans son propre processus, sans base : elle est remplacée par une attente de trois millisecondes.
 * Les téléphones parlent le protocole de l'application.
 */
import { fork } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { WebSocket } from 'ws';
import { tileOf, tilesIn } from '../../core/live/grid.ts';
import { Network } from '../../core/live/network.ts';
import { GATES, PLACES } from '../../core/live/places.ts';
import { PROTOCOL } from '../../core/live/protocol.ts';
import { dice } from '../../core/live/simulation.ts';
import { Track } from '../../core/live/track.ts';

const PHONES = Number(process.argv[2] ?? 2000);
const SECONDS = Number(process.argv[3] ?? 60);
const random = dice(5);
const file = readFileSync(new URL('../../static/reseau/paris.bin', import.meta.url));
const network = new Network(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer);
const vertex = () => Math.floor(random() * network.size);
const pick = <T>(list: T[]) => list[Math.floor(random() * list.length)];

const server = fork(fileURLToPath(new URL('./charge-serveur.ts', import.meta.url)), [], {
  stdio: 'inherit',
  execArgv: process.env.PROFIL ? ['--cpu-prof', `--cpu-prof-dir=${process.env.PROFIL}`] : [],
});
const url = await new Promise<string>((ok) => server.once('message', (m) => ok((m as { url: string }).url)));

type Phone = { ws: WebSocket; driver: boolean; at: [number, number]; track: Track | null; m: number; n: number; busy: boolean };
const phones: Phone[] = [];
const delays: number[] = [];
let bytes = 0;
/** Octets reçus par rôle et par nature de message. */
let parts: Record<string, number> = {};
let messages = 0;
let closed = 0;
let rides = 0;
let refused = 0;
const sent = new Map<string, number>();
const send = (p: Phone, m: object) => p.ws.readyState === 1 && p.ws.send(JSON.stringify(m));
const order = (p: Phone, o: object) => {
  const n = `n${++p.n}`;
  sent.set(`${phones.indexOf(p)}|${n}`, performance.now());
  send(p, { t: 'order', n, order: o });
};

const open = (i: number) =>
  new Promise<void>((ok) => {
    const driver = i % 4 === 0;
    const start = network.point(vertex());
    // Chaque téléphone a sa propre adresse, comme derrière un frontal.
    const ws = new WebSocket(url, { headers: { 'x-forwarded-for': `10.${(i >> 16) & 255}.${(i >> 8) & 255}.${i & 255}` } });
    const p: Phone = { ws, driver, at: [start.lon, start.lat], track: null, m: 0, n: 0, busy: false };
    phones.push(p);
    ws.on('open', () => {
      const car = { model: 'Mégane', color: 'bleue', plate: 'AB-123-CD', electric: i % 8 === 0, seats: 4 };
      const profile = driver ? { role: 'driver', name: `Ch${i}`, car, home: pick(GATES) } : { role: 'client', name: `Cl${i}` };
      send(p, { t: 'hello', v: PROTOCOL, session: `charge-${i}`.padEnd(24, '0'), profile, at: p.at });
      const around = { lon: p.at[0], lat: p.at[1] };
      // Le cadre d'un écran de téléphone à l'ouverture de l'application : trois kilomètres et demi sur neuf.
      send(p, { t: 'frame', tiles: tilesIn([around.lon - 0.025, around.lat - 0.04, around.lon + 0.025, around.lat + 0.04]) });
      if (driver)
        order(p, random() < 0.5 ? { kind: 'openReturn', to: pick(GATES), discount: 0.3, maxDetourMin: 12 } : { kind: 'online' });
      if (driver) p.track = new Track(network.between(network.nearest(around), vertex()).line);
      ok();
    });
    ws.on('message', (data) => {
      const text = data.toString();
      bytes += text.length;
      const part = `${driver ? 'chauffeur' : 'client'} ${text.slice(6, text.indexOf('"', 6))}`;
      parts[part] = (parts[part] ?? 0) + text.length;
      messages++;
      if (text.startsWith('{"t":"reply"')) {
        const m = JSON.parse(text);
        const key = `${phones.indexOf(p)}|${m.n}`;
        delays.push(performance.now() - (sent.get(key) ?? performance.now()));
        sent.delete(key);
        if (!m.reply.ok) refused++;
      } else if (text.startsWith('{"t":"me"')) {
        const { me } = JSON.parse(text);
        if (me.role === 'driver' && me.requests?.length && !p.busy) {
          p.busy = true;
          setTimeout(
            () => {
              order(p, { kind: 'take', requestId: me.requests[0].id });
              setTimeout(() => (p.busy = false), 2_000);
            },
            400 + random() * 1_500,
          );
        }
        if (me.role === 'driver' && me.state === 'approach' && !p.busy) {
          p.busy = true;
          rides++;
          for (const [k, kind] of ['here', 'start', 'finish'].entries()) setTimeout(() => order(p, { kind }), 1_500 * (k + 1));
          setTimeout(() => (p.busy = false), 6_000);
        }
        if (me.role === 'client' && me.state === 'search' && me.search?.proposals.length && !p.busy && random() < 0.3) {
          p.busy = true;
          order(p, { kind: 'request', driverId: me.search.proposals[0].driverId });
          setTimeout(() => (p.busy = false), 8_000);
        }
      }
    });
    ws.on('close', () => closed++);
    ws.on('error', () => ok());
  });

for (let i = 0; i < PHONES; i += 50) await Promise.all(Array.from({ length: Math.min(50, PHONES - i) }, (_, k) => open(i + k)));
console.log(`${phones.length} téléphones reliés`);
await new Promise((ok) => setTimeout(ok, 3_000));
bytes = 0;
parts = {};
messages = 0;
delays.length = 0;
server.send('zero');

let beat = 0;
const timer = setInterval(() => {
  beat++;
  for (const [i, p] of phones.entries()) {
    if (p.driver && p.track && (i + beat) % 4 === 0) {
      // Une voiture envoie sa position toutes les quatre secondes.
      p.m = (p.m + 4 * 7) % p.track.meters;
      p.at = p.track.at(p.m);
      send(p, { t: 'position', at: p.at });
    }
    if (!p.driver && !p.busy && random() < 0.004) {
      const from = { label: 'Départ', lon: p.at[0], lat: p.at[1] };
      order(p, { kind: 'search', from, to: pick(PLACES) });
    }
  }
}, 1_000);
await new Promise((ok) => setTimeout(ok, SECONDS * 1_000));
clearInterval(timer);
const report = await new Promise<Record<string, number>>((ok) => {
  server.once('message', (m) => ok(m as Record<string, number>));
  server.send('bilan');
});
delays.sort((a, b) => a - b);
const at = (q: number) => Math.round(delays[Math.min(delays.length - 1, Math.floor(delays.length * q))] ?? 0);
console.log(
  JSON.stringify({
    telephones: PHONES,
    secondes: SECONDS,
    ordres: delays.length,
    refus: refused,
    courses: rides,
    reponseMedianeMs: at(0.5),
    reponse95Ms: at(0.95),
    reponse99Ms: at(0.99),
    messagesParSeconde: Math.round(messages / SECONDS),
    koParTelephoneParMinute: Number((((bytes / PHONES / SECONDS) * 60) / 1024).toFixed(1)),
    connexionsPerdues: closed,
    koParMinuteEtParTelephone: Object.fromEntries(
      Object.entries(parts).map(([k, v]) => [
        k,
        Math.round(((v / (k.startsWith('chauffeur') ? PHONES / 4 : (PHONES * 3) / 4) / SECONDS) * 60) / 1024),
      ]),
    ),
    ...report,
    tuile: tileOf({ lon: 2.35, lat: 48.86 }),
  }),
);
for (const p of phones) p.ws.terminate();
server.send('fin');
await new Promise((ok) => server.once('exit', ok));
process.exit(0);
