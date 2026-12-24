import { readFileSync } from 'node:fs';
import pg from 'pg';
import { publicGeo } from '../core/adapters/geo.ts';
import { orRough } from '../core/adapters/geoplateforme.ts';
import { makeValhalla } from '../core/adapters/valhalla.ts';
import { makeWikipedia } from '../core/adapters/wikipedia.ts';
import { Platform } from '../core/api/index.ts';
import type { SpeedLimits } from '../core/drive/limits.ts';
import { NAME } from '../core/name.ts';
import { type AppEvent, type Geo, randomId, type Sights } from '../core/ports.ts';
import type { Config } from './config.ts';
import { makeServer } from './http.ts';
import { Hub } from './hub.ts';
import { openLive } from './live.ts';
import type { Log } from './log.ts';
import { migrate } from './migrate.ts';
import { hash, verify } from './passwords.ts';
import { PgStore } from './pg-store.ts';
import { makePush } from './push.ts';

export const VERSION = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version as string;

/** Assemble le serveur. Les services extérieurs se remplacent ici, ce que font les tests. */
export async function openApp(
  config: Config,
  log: Log,
  outside: { geo?: Geo; sights?: Sights; limits?: SpeedLimits; now?: () => string } = {},
) {
  const pool = new pg.Pool({
    connectionString: config.databaseUrl,
    max: 12,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
  });
  pool.on('error', (error) => log('error', 'connexion à la base perdue', { error }));
  for (const name of await migrate(pool)) log('info', 'migration appliquée', { file: name });

  const store = new PgStore(pool);
  const hub = new Hub();
  const push = makePush(store, config, log);
  const emit = (event: AppEvent) => {
    hub.publish(event);
    push.deliver(event).catch((error) => log('error', 'notifications', { error }));
  };
  const platform = new Platform(store, {
    mode: 'server',
    now: outside.now ?? (() => new Date().toISOString()),
    id: randomId,
    hash,
    verify,
    geo: outside.geo
      ? orRough(outside.geo, (error) => log('warn', 'itinéraire indisponible, distance estimée', { error }))
      : publicGeo(config.geoUrl, (what, error) => log('warn', 'service d’adresses en difficulté', { what, error })),
    sights: outside.sights ?? makeWikipedia(`${NAME} (https://github.com/mobennaceur/Robert)`),
    limits: outside.limits ?? (config.limitsUrl ? makeValhalla(config.limitsUrl) : undefined),
    emit,
    log,
  });
  const healthy = async () => {
    try {
      await pool.query('SELECT 1');
      return true;
    } catch {
      return false;
    }
  };
  const server = makeServer({ platform, hub, config, log, version: VERSION, healthy });
  server.requestTimeout = 30_000;
  server.headersTimeout = 10_000;
  const live = await openLive({ server, platform, config, log });

  let busy = false;
  const tick = async () => {
    if (busy) return;
    busy = true;
    try {
      const { expired } = await platform.run('system.tick', {}, { system: true });
      if (expired) log('info', 'demandes expirées', { expired });
    } catch (error) {
      log('error', 'travail périodique', { error });
    } finally {
      busy = false;
    }
  };
  const clean = async () => {
    // Sessions et prix périmés, avis anciens : aucune raison de les garder.
    await pool.query('DELETE FROM "session" WHERE "expires_at" < now()');
    await pool.query('DELETE FROM "quote" WHERE "expires_at" < now() - interval \'1 day\'');
    await pool.query('DELETE FROM "notice" WHERE "at" < now() - interval \'90 days\'');
  };
  const timers = [
    setInterval(tick, 30_000),
    setInterval(() => hub.beat(), 25_000),
    setInterval(() => clean().catch((error) => log('error', 'nettoyage', { error })), 3_600_000),
  ];

  return {
    platform,
    store,
    pool,
    server,
    hub,
    live,
    tick,
    async close() {
      for (const t of timers) clearInterval(t);
      hub.close();
      live.close();
      await new Promise((ok) => {
        server.close(ok);
        server.closeIdleConnections();
      });
      await pool.end();
    },
  };
}
