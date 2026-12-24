import { publicGeo } from '../../core/adapters/geo.ts';
import { makeWikipedia } from '../../core/adapters/wikipedia.ts';
import { Platform } from '../../core/api/index.ts';
import { makeClock, operator } from '../../core/local/device.ts';
import { type AppEvent, type Ports, randomId } from '../../core/ports.ts';
import { MemoryStore } from '../../core/store/memory.ts';
import { modern } from '../../core/store/upgrade.ts';
import { complete, eraseAll, openDatabase, pocket, readAll, writeAll } from './storage.ts';

/** Mode autonome : la plateforme entière tourne dans le téléphone, sans compte en ligne ni serveur. */
export type Local = {
  platform: Platform;
  clock: ReturnType<typeof makeClock>;
  durable: boolean;
  backup(): string;
  restore(text: string): Promise<void>;
  erase(): Promise<void>;
};

export async function openLocal(emit: (e: AppEvent) => void): Promise<Local> {
  const db = await openDatabase();
  const store = new MemoryStore(db ? (changes) => writeAll(db, changes) : undefined);
  if (db) for (const [table, rows] of await readAll(db)) store.load(table, rows);
  const clock = makeClock();
  clock.offsetMin = Number(pocket.get('offset') ?? 0);
  const ports: Ports = {
    mode: 'local',
    now: () => clock.now(),
    id: randomId,
    // Aucun mot de passe en mode autonome : le verrou est celui du téléphone.
    hash: async () => '',
    verify: async () => false,
    geo: publicGeo(),
    sights: makeWikipedia(),
    emit,
    log: (level, message, data) => {
      if (level !== 'info') console.warn(message, data ?? '');
    },
  };
  const platform = new Platform(store, ports);
  await operator(platform);
  if (db) navigator.storage?.persist?.().catch(() => undefined);
  return {
    platform,
    clock,
    durable: !!db,
    backup: () => JSON.stringify({ app: 'robert', version: 1, at: new Date().toISOString(), tables: store.dump() }),
    async restore(text) {
      const file = JSON.parse(text);
      if (file?.app !== 'robert' || typeof file.tables !== 'object') throw new Error('format');
      const changes = Object.entries<any[]>(file.tables).flatMap(([t, rows]) =>
        rows.flatMap((r) => {
          const now = modern(t, r);
          return now ? [{ table: now.table, id: now.row.id, row: complete(now.table, now.row) }] : [];
        }),
      );
      if (db) {
        await eraseAll(db);
        await writeAll(db, changes);
      }
    },
    async erase() {
      if (db) await eraseAll(db);
    },
  };
}
