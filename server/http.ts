import { randomBytes } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { AppError, ERRORS } from '../core/api/errors.ts';
import { OPS, type OpName, type Platform } from '../core/api/index.ts';
import type { Op } from '../core/api/op.ts';
import { RELAYS } from '../core/live/room.ts';
import { Contention } from '../core/store/store.ts';
import type { Config } from './config.ts';
import type { Hub } from './hub.ts';
import { Limits } from './limits.ts';
import type { Log } from './log.ts';
import { openapi } from './openapi.ts';

type Route = { name: OpName; op: Op; pattern: RegExp; keys: string[] };

/** Une opération, une route : la table vient du contrat, rien n'est déclaré deux fois. */
const ROUTES: Route[] = (Object.entries(OPS) as [OpName, Op][])
  .filter(([, op]) => op.role !== 'system')
  .map(([name, op]) => ({
    name,
    op,
    keys: [...op.path.matchAll(/\{(\w+)\}/g)].map((m) => m[1]),
    pattern: new RegExp(`^${op.path.replace(/\{\w+\}/g, '([^/]+)')}$`),
  }))
  // Une adresse fixe passe avant une adresse à paramètre : /v1/rides/claim n'est pas une course nommée « claim ».
  .sort((a, b) => a.keys.length - b.keys.length);

const SMALL = 64 * 1024;
const LARGE = 2_300_000;
/** Opérations qui reçoivent une photo ou un PDF. */
const FILES = new Set<string>(['driver.document', 'incidents.add']);
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};
const HEADERS = {
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'no-referrer',
  'permissions-policy': 'camera=(self), geolocation=(self), microphone=(), payment=()',
  'cross-origin-opener-policy': 'same-origin',
};
/** Servie par son propre serveur, l'application n'a plus besoin de joindre une autre adresse que la sienne et les services publics. */
const csp = (site: string) =>
  [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self'",
    "img-src 'self' data: blob: https://upload.wikimedia.org https://tiles.openfreemap.org",
    // Cartes, adresses, récit de route, monde réel de ce serveur et relais des salons d'essai.
    `connect-src 'self' ${site.replace(/^http/, 'ws')} https://data.geopf.fr https://photon.komoot.io https://tiles.openfreemap.org https://fr.wikipedia.org https://opendata.paris.fr https://data.economie.gouv.fr ${RELAYS.map((r) => new URL(r).origin).join(' ')}`,
    "font-src 'self'",
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');

async function body(request: IncomingMessage, max: number): Promise<unknown> {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const part of request) {
    size += part.length;
    if (size > max) throw new AppError('payload_too_large');
    parts.push(part as Buffer);
  }
  if (!size) return {};
  try {
    return JSON.parse(Buffer.concat(parts).toString('utf8'));
  } catch {
    throw new AppError('invalid', { message: 'Le corps de la requête n’est pas du JSON.' });
  }
}

/** Les paramètres d'adresse arrivent en texte : ils prennent le type annoncé par le schéma avant d'être vérifiés. */
export function typed(op: Op, values: Record<string, string>): Record<string, unknown> {
  const shape = (op.input.json as { properties?: Record<string, { type?: string }> }).properties ?? {};
  return Object.fromEntries(
    Object.entries(values).map(([k, v]) => {
      const type = shape[k]?.type;
      if ((type === 'number' || type === 'integer') && v.trim() !== '' && Number.isFinite(Number(v))) return [k, Number(v)];
      if (type === 'boolean' && (v === 'true' || v === 'false')) return [k, v === 'true'];
      return [k, v];
    }),
  );
}

export function makeServer(deps: {
  platform: Platform;
  hub: Hub;
  config: Config;
  log: Log;
  version: string;
  healthy: () => Promise<boolean>;
}): Server {
  const { platform, hub, config, log, version, healthy } = deps;
  const limits = new Limits();
  setInterval(() => limits.sweep(), 300_000).unref();

  const send = (response: ServerResponse, status: number, value: unknown) => {
    const text = JSON.stringify(value);
    response.writeHead(status, {
      'content-type': TYPES['.json'],
      'content-length': Buffer.byteLength(text),
      'cache-control': 'no-store',
    });
    response.end(text);
  };

  return createServer(async (request, response) => {
    const began = performance.now();
    const requestId = randomBytes(6).toString('hex');
    const url = new URL(request.url ?? '/', 'http://interne');
    const method = request.method ?? 'GET';
    let label = 'inconnue';
    for (const [k, v] of Object.entries(HEADERS)) response.setHeader(k, v);
    response.setHeader('x-request-id', requestId);
    response.on('finish', () => {
      if (label !== 'fichier')
        log('info', 'requête', {
          requestId,
          method,
          route: label,
          status: response.statusCode,
          ms: Math.round(performance.now() - began),
        });
    });
    try {
      const origin = request.headers.origin;
      if (origin && config.origins.includes(origin)) {
        response.setHeader('access-control-allow-origin', origin);
        response.setHeader('vary', 'origin');
        response.setHeader('access-control-expose-headers', 'x-request-id');
      }
      if (method === 'OPTIONS') {
        label = 'préparation';
        response.writeHead(204, {
          'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE',
          'access-control-allow-headers': 'authorization, content-type',
          'access-control-max-age': '86400',
        });
        return response.end();
      }
      const ip =
        (config.trustProxy && request.headers['x-forwarded-for']?.toString().split(',').pop()?.trim()) ||
        request.socket.remoteAddress ||
        '?';
      const token = /^Bearer (\w{20,80})$/.exec(request.headers.authorization ?? '')?.[1];

      if (url.pathname === '/v1/health') {
        label = 'santé';
        const ok = await healthy();
        return send(response, ok ? 200 : 503, { app: 'robert', version, ok });
      }
      if (url.pathname === '/v1/openapi.json') {
        label = 'contrat';
        return send(response, 200, openapi(version));
      }
      if (url.pathname === '/v1/push/key') {
        label = 'clé';
        return send(response, 200, { key: config.push?.publicKey ?? null });
      }
      if (url.pathname === '/v1/stream' && method === 'GET') {
        label = 'flux';
        if (!limits.take('stream', ip)) throw new AppError('rate_limited');
        return await stream(response, token, url.searchParams.get('ride'));
      }
      if (url.pathname.startsWith('/v1/')) {
        const match = ROUTES.filter((r) => r.op.method === method)
          .map((r) => ({ r, found: r.pattern.exec(url.pathname) }))
          .find((x) => x.found);
        if (!match?.found) throw new AppError('not_found');
        const { r, found } = match;
        label = r.name;
        if (!limits.take(r.name, ip)) throw new AppError('rate_limited');
        const fromPath = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent((found as RegExpExecArray)[i + 1])]));
        const values =
          method === 'GET' || method === 'DELETE'
            ? typed(r.op, { ...Object.fromEntries(url.searchParams), ...fromPath })
            : { ...((await body(request, FILES.has(r.name) ? LARGE : SMALL)) as object), ...typed(r.op, fromPath) };
        return send(response, 200, await platform.run(r.name, values as never, { token }));
      }
      label = 'fichier';
      return await file(response, method, url.pathname);
    } catch (error) {
      const known = error instanceof AppError;
      const code = known ? error.code : error instanceof URIError ? 'invalid' : error instanceof Contention ? 'busy' : 'internal';
      const status = ERRORS[code][0];
      if (status >= 500) log('error', 'échec', { requestId, route: label, error: known ? (error.cause ?? error) : error });
      if (response.headersSent) return response.end();
      return send(response, status, {
        error: { code, message: known ? error.message : ERRORS[code][1], field: known ? error.field : undefined, requestId },
      });
    }
  });

  async function stream(response: ServerResponse, token: string | undefined, rideToken: string | null) {
    let accountId: string;
    let rideId: string | null = null;
    if (rideToken) {
      const ride = await platform.run('public.ride', { token: rideToken });
      rideId = ride.id;
      accountId = await platform.store.tx(async (tx) => (await tx.get('ride', ride.id))?.clientId as string, 'read');
    } else accountId = (await platform.run('me', {}, { token })).id;
    response.writeHead(200, {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-store',
      connection: 'keep-alive',
      'x-accel-buffering': 'no',
    });
    response.write(': ouvert\n\n');
    hub.join(accountId, response, rideId);
  }

  /** Le serveur livre aussi l'application : une seule adresse à ouvrir pour l'installer. */
  async function file(response: ServerResponse, method: string, path: string) {
    if (!config.site || (method !== 'GET' && method !== 'HEAD')) throw new AppError('not_found');
    const wanted = normalize(decodeURIComponent(path)).replace(/^([/\\]|\.\.)+/, '') || 'index.html';
    const full = join(config.site, wanted);
    const info = full.startsWith(join(config.site, '/')) ? await stat(full).catch(() => null) : null;
    if (!info?.isFile()) throw new AppError('not_found');
    const page = wanted === 'index.html' || wanted === 'activite.html';
    const lasting = wanted.startsWith('parts/') ? 'public, max-age=31536000, immutable' : /^(fonts|icons)\//.test(wanted);
    response.writeHead(200, {
      'content-type': TYPES[extname(wanted)] ?? 'application/octet-stream',
      // Seuls les fichiers dont le nom change avec le contenu sont gardés longtemps : une page récente n'appelle jamais un script ancien.
      'cache-control': typeof lasting === 'string' ? lasting : lasting ? 'public, max-age=86400' : 'no-cache',
      ...(page ? { 'content-security-policy': csp(new URL(config.publicUrl).origin) } : {}),
    });
    if (method === 'HEAD') return response.end();
    // La page livrée par ce serveur s'ouvre directement en mode connecté.
    if (page)
      return response.end((await readFile(full, 'utf8')).replace('<title>', '<meta name="robert-api" content="self">\n<title>'));
    await pipeline(createReadStream(full), response).catch(() => response.destroy());
  }
}
