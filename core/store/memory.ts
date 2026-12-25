import { INDEXES, type Row, TABLES, type TableName } from './schema.ts';
import { Duplicate, type FindOptions, type Mode, type Store, type Tx, type Where } from './store.ts';

export type Change = { table: TableName; id: string; row: Row<any> | null };
type Tables = Map<TableName, Map<string, Row<any>>>;

const matches = (row: any, where: any) =>
  Object.entries(where).every(([key, want]: [string, any]) => {
    const have = row[key];
    if (want === undefined) return true;
    if (want === null || typeof want !== 'object') return have === want;
    if ('in' in want) return want.in.includes(have);
    if ('not' in want) return have !== want.not;
    if ('has' in want) return Array.isArray(have) && have.includes(want.has);
    if (have === null) return false;
    return (
      (want.gte === undefined || have >= want.gte) &&
      (want.gt === undefined || have > want.gt) &&
      (want.lt === undefined || have < want.lt) &&
      (want.lte === undefined || have <= want.lte)
    );
  });

const unique = INDEXES.filter(([, , u]) => u);

/**
 * Magasin en mémoire, utilisé par l'application autonome et par les tests.
 * Les transactions passent une par une ; les écritures ne sont visibles qu'une fois validées.
 * `persist` reçoit les lignes modifiées, ce qui permet de les garder dans IndexedDB.
 */
export class MemoryStore implements Store {
  private tables: Tables = new Map(Object.keys(TABLES).map((t) => [t as TableName, new Map()]));
  private queue: Promise<unknown> = Promise.resolve();
  private persist?: (changes: Change[]) => Promise<void>;

  constructor(persist?: (changes: Change[]) => Promise<void>) {
    this.persist = persist;
  }

  load(table: TableName, rows: Row<any>[]) {
    for (const row of rows) this.tables.get(table)?.set(row.id, row);
  }

  dump(): Record<string, Row<any>[]> {
    return Object.fromEntries([...this.tables].map(([t, rows]) => [t, [...rows.values()]]));
  }

  tx<R>(work: (tx: Tx) => Promise<R>, mode: Mode = 'strict'): Promise<R> {
    const run = this.queue.then(() => this.run(work, mode));
    this.queue = run.catch(() => undefined);
    return run;
  }

  private async run<R>(work: (tx: Tx) => Promise<R>, mode: Mode): Promise<R> {
    const draft = new Map<string, Change>();
    const key = (t: TableName, id: string) => `${t}/${id}`;
    const read = (t: TableName, id: string) => {
      const d = draft.get(key(t, id));
      return d ? d.row : this.tables.get(t)?.get(id);
    };
    const all = (t: TableName) => {
      const rows = new Map(this.tables.get(t));
      for (const c of draft.values()) if (c.table === t) c.row ? rows.set(c.id, c.row) : rows.delete(c.id);
      return rows.values();
    };
    // Même refus que PostgreSQL : une opération déclarée en lecture qui écrit se voit dès les essais.
    const allow = () => {
      if (mode === 'read') throw new Error('écriture dans une transaction en lecture seule');
    };
    const write = (table: TableName, row: Row<any>) => {
      allow();
      for (const [t, columns] of unique) {
        if (t !== table || columns.some((c) => row[c] === null)) continue;
        for (const other of all(table))
          if (other.id !== row.id && columns.every((c) => other[c] === row[c])) throw new Duplicate(table);
      }
      draft.set(key(table, row.id), { table, id: row.id, row });
    };
    const tx: Tx = {
      get: async (t, id) => structuredClone(read(t, id) ?? undefined) as any,
      find: async <T extends TableName>(t: T, where: Where<T> = {}, options: FindOptions<T, any> = {}) => {
        const rows = [...all(t)].filter((r) => matches(r, where));
        const order = options.order ?? [];
        rows.sort((a, b) => {
          for (const [c, way] of order) {
            if (a[c] === b[c]) continue;
            const less = a[c] === null ? false : b[c] === null ? true : a[c] < b[c];
            return less === (way === 'asc') ? -1 : 1;
          }
          return a.id < b.id ? -1 : 1;
        });
        const found = options.limit ? rows.slice(0, options.limit) : rows;
        const { only } = options;
        return structuredClone(only ? found.map((r) => Object.fromEntries(only.map((c: any) => [c, r[c]]))) : found) as any;
      },
      sum: async (t, column, where = {}) => {
        let total = 0;
        for (const r of all(t)) if (matches(r, where)) total += (r as any)[column] ?? 0;
        return total;
      },
      insert: async (t, row) => {
        if (read(t, row.id)) throw new Duplicate(t);
        write(t, structuredClone(row));
      },
      update: async (t, id, patch) => {
        const row = read(t, id);
        const given = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined));
        if (row) write(t, { ...row, ...structuredClone(given) } as any);
      },
      remove: async (t, id) => {
        allow();
        draft.set(key(t, id), { table: t, id, row: null });
      },
    };
    const result = await work(tx);
    const changes = [...draft.values()];
    if (changes.length) await this.persist?.(changes);
    for (const c of changes) c.row ? this.tables.get(c.table)?.set(c.id, c.row) : this.tables.get(c.table)?.delete(c.id);
    return result;
  }
}
