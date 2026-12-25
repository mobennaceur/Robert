import type { Row, TableName } from './schema.ts';

type Condition<V> = V | null | { in: V[] } | { has: string } | { gte?: V; gt?: V; lt?: V; lte?: V } | { not: V | null };
export type Where<T extends TableName> = { [K in keyof Row<T>]?: Condition<Row<T>[K]> };
export type FindOptions<T extends TableName, K extends keyof Row<T> = keyof Row<T>> = {
  order?: [keyof Row<T> & string, 'asc' | 'desc'][];
  limit?: number;
  /** Colonnes à lire. Les tracés et les photos pèsent lourd : une liste ne les demande pas. */
  only?: K[];
};

/** Accès aux données dans une transaction. Tout ou rien : une erreur annule l'ensemble. */
export interface Tx {
  get<T extends TableName>(table: T, id: string, options?: { lock?: boolean }): Promise<Row<T> | undefined>;
  find<T extends TableName, K extends keyof Row<T> = keyof Row<T>>(
    table: T,
    where?: Where<T>,
    options?: FindOptions<T, K>,
  ): Promise<Pick<Row<T>, K>[]>;
  /** Total d'une colonne, calculé par la base : une cagnotte de cent mille lignes ne se charge pas pour être additionnée. */
  sum<T extends TableName>(table: T, column: keyof Row<T>, where?: Where<T>): Promise<number>;
  insert<T extends TableName>(table: T, row: Row<T>): Promise<void>;
  update<T extends TableName>(table: T, id: string, patch: Partial<Row<T>>): Promise<void>;
  remove<T extends TableName>(table: T, id: string): Promise<void>;
}

/**
 * Isolation demandée à la base :
 * - `read` : lecture seule, sur une image figée ;
 * - `light` : écriture dont la justesse ne dépend que des lignes verrouillées par l'opération ;
 * - `strict` : écriture qui dépend d'un ensemble de lignes (agenda, plafond, cagnotte). C'est le choix par défaut.
 */
export type Mode = 'read' | 'light' | 'strict';

export interface Store {
  tx<R>(work: (tx: Tx) => Promise<R>, mode?: Mode): Promise<R>;
}

/** Levée quand trop de transactions se disputent les mêmes données, après plusieurs reprises. */
export class Contention extends Error {}

/** Levée quand une contrainte d'unicité refuse une écriture. */
export class Duplicate extends Error {
  readonly table: string;
  constructor(table: string) {
    super(`duplicate in ${table}`);
    this.table = table;
  }
}
