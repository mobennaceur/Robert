import type { Row, TableName } from './schema.ts';

type Condition<V> = V | null | { in: V[] } | { gte?: V; gt?: V; lt?: V; lte?: V } | { not: V | null };
export type Where<T extends TableName> = { [K in keyof Row<T>]?: Condition<Row<T>[K]> };
export type FindOptions<T extends TableName> = { order?: [keyof Row<T> & string, 'asc' | 'desc'][]; limit?: number };

/** Accès aux données dans une transaction. Tout ou rien : une erreur annule l'ensemble. */
export interface Tx {
  get<T extends TableName>(table: T, id: string, options?: { lock?: boolean }): Promise<Row<T> | undefined>;
  find<T extends TableName>(table: T, where?: Where<T>, options?: FindOptions<T>): Promise<Row<T>[]>;
  insert<T extends TableName>(table: T, row: Row<T>): Promise<void>;
  update<T extends TableName>(table: T, id: string, patch: Partial<Row<T>>): Promise<void>;
  remove<T extends TableName>(table: T, id: string): Promise<void>;
}

export interface Store {
  tx<R>(work: (tx: Tx) => Promise<R>): Promise<R>;
}

/** Levée quand une contrainte d'unicité refuse une écriture. */
export class Duplicate extends Error {
  readonly table: string;
  constructor(table: string) {
    super(`duplicate in ${table}`);
    this.table = table;
  }
}
