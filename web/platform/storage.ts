import type { Change } from '../../core/store/memory.ts';
import { type Row, TABLES, type TableName } from '../../core/store/schema.ts';
import { modern } from '../../core/store/upgrade.ts';

/** Base du téléphone (IndexedDB) : une copie durable du magasin en mémoire. Elle ne quitte jamais l'appareil. */
const NAME = 'robert';
const VERSION = 2;

const promise = <T>(r: IDBRequest<T>) =>
  new Promise<T>((ok, no) => {
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });

export async function openDatabase(): Promise<IDBDatabase | null> {
  try {
    const request = indexedDB.open(NAME, VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      for (const t of Object.keys(TABLES)) if (!db.objectStoreNames.contains(t)) db.createObjectStore(t, { keyPath: 'id' });
      // Données d'une version antérieure : reprises dans la même transaction, tout ou rien.
      const tx = request.transaction as IDBTransaction;
      for (const old of ['kilometer', 'voucher']) {
        if (!db.objectStoreNames.contains(old)) continue;
        const all = tx.objectStore(old).getAll();
        all.onsuccess = () => {
          for (const row of all.result) {
            const now = modern(old, row);
            if (now) tx.objectStore(now.table).put(now.row);
          }
          if (old === 'kilometer') db.deleteObjectStore(old);
        };
      }
    };
    const db = await promise(request);
    // Une autre page ouvre une version plus récente : celle-ci lui laisse la place au lieu de la bloquer.
    db.onversionchange = () => db.close();
    return db;
  } catch {
    return null;
  }
}

const EMPTY = { text: '', int: 0, real: 0, bool: false, json: null, ts: '1970-01-01T00:00:00.000Z' } as const;

/** Complète une ligne écrite par une version plus ancienne : une colonne ajoutée depuis reçoit une valeur neutre. */
export function complete(table: TableName, row: any): Row<any> {
  const out: any = {};
  for (const [column, kind] of Object.entries(TABLES[table]))
    out[column] = row[column] !== undefined ? row[column] : kind.endsWith('?') ? null : EMPTY[kind as keyof typeof EMPTY];
  return out;
}

export async function readAll(db: IDBDatabase): Promise<[TableName, Row<any>[]][]> {
  const names = Object.keys(TABLES) as TableName[];
  const tx = db.transaction(names, 'readonly');
  return Promise.all(
    names.map(
      async (t) => [t, (await promise(tx.objectStore(t).getAll())).map((r) => complete(t, r))] as [TableName, Row<any>[]],
    ),
  );
}

export async function writeAll(db: IDBDatabase, changes: Change[]): Promise<void> {
  const tx = db.transaction([...new Set(changes.map((c) => c.table))], 'readwrite');
  for (const c of changes) {
    const store = tx.objectStore(c.table);
    if (c.row) store.put(c.row);
    else store.delete(c.id);
  }
  await new Promise<void>((ok, no) => {
    tx.oncomplete = () => ok();
    tx.onerror = () => no(tx.error);
    tx.onabort = () => no(tx.error);
  });
}

export async function eraseAll(db: IDBDatabase): Promise<void> {
  const names = Object.keys(TABLES);
  const tx = db.transaction(names, 'readwrite');
  for (const t of names) tx.objectStore(t).clear();
  await new Promise<void>((ok, no) => {
    tx.oncomplete = () => ok();
    tx.onerror = () => no(tx.error);
  });
}

/** Petits réglages de l'appareil. En navigation privée, ils ne durent que le temps de la visite. */
const fallback = new Map<string, string>();
export const pocket = {
  get(key: string): string | null {
    try {
      return localStorage.getItem(`robert.${key}`);
    } catch {
      return fallback.get(key) ?? null;
    }
  },
  set(key: string, value: string | null) {
    try {
      if (value === null) localStorage.removeItem(`robert.${key}`);
      else localStorage.setItem(`robert.${key}`, value);
    } catch {
      if (value === null) fallback.delete(key);
      else fallback.set(key, value);
    }
  },
};
