import pg from 'pg';
import { type Column, TABLES, type TableName } from '../core/store/schema.ts';
import { Contention, Duplicate, type FindOptions, type Mode, type Store, type Tx, type Where } from '../core/store/store.ts';

/** Magasin PostgreSQL. Même interface et mêmes résultats que le magasin en mémoire : test/server/pg.test.ts joue les mêmes parcours sur les deux. */

// Les dates reviennent en ISO UTC, comme dans le reste du code.
pg.types.setTypeParser(pg.types.builtins.TIMESTAMPTZ, (v) => new Date(v).toISOString());

export const snake = (name: string) => name.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
const q = (name: string) => `"${snake(name)}"`;
const kindOf = (table: TableName, column: string) => ((TABLES[table] as Record<string, Column>)[column] ?? '').replace('?', '');

const select = (columns: string[]) => columns.map((c) => `${q(c)} AS "${c}"`).join(', ');
/** Colonnes de chaque table, dans l'ordre du modèle, avec leur nom d'origine. */
const LIST = Object.fromEntries((Object.keys(TABLES) as TableName[]).map((t) => [t, select(Object.keys(TABLES[t]))])) as Record<
  TableName,
  string
>;

const encode = (table: TableName, column: string, value: unknown) =>
  value !== null && value !== undefined && kindOf(table, column) === 'json' ? JSON.stringify(value) : value;

function condition(table: TableName, column: string, want: unknown, params: unknown[]): string {
  const add = (v: unknown) => `$${params.push(encode(table, column, v))}`;
  if (want === null) return `${q(column)} IS NULL`;
  if (typeof want !== 'object') return `${q(column)} = ${add(want)}`;
  const w = want as Record<string, unknown>;
  if ('in' in w) return `${q(column)} = ANY(${`$${params.push(w.in)}`})`;
  if ('has' in w) return `${q(column)} @> $${params.push(JSON.stringify([w.has]))}::jsonb`;
  if ('not' in w) return w.not === null ? `${q(column)} IS NOT NULL` : `${q(column)} IS DISTINCT FROM ${add(w.not)}`;
  const signs = { gte: '>=', gt: '>', lt: '<', lte: '<=' } as const;
  return Object.entries(signs)
    .filter(([k]) => w[k] !== undefined)
    .map(([k, sign]) => `${q(column)} ${sign} ${add(w[k])}`)
    .join(' AND ');
}

const check = (table: TableName, columns: string[]) => {
  // Les noms de colonnes viennent du code, jamais d'une requête ; ce contrôle attrape une faute de frappe.
  for (const c of columns) if (!(c in TABLES[table])) throw new Error(`colonne inconnue : ${table}.${c}`);
};

function filter(table: TableName, where: object, params: unknown[]): string {
  const wanted = Object.entries(where).filter(([, v]) => v !== undefined);
  check(
    table,
    wanted.map(([c]) => c),
  );
  const parts = wanted.map(([c, v]) => condition(table, c, v, params)).filter(Boolean);
  return parts.length ? ` WHERE ${parts.join(' AND ')}` : '';
}

function access(client: pg.PoolClient): Tx {
  const run = async (table: TableName, text: string, values: unknown[]) => {
    try {
      return await client.query(text, values);
    } catch (error) {
      if ((error as { code?: string }).code === '23505') throw new Duplicate(table);
      throw error;
    }
  };
  return {
    async get(table, id, options) {
      const r = await run(table, `SELECT ${LIST[table]} FROM ${q(table)} WHERE id = $1${options?.lock ? ' FOR UPDATE' : ''}`, [
        id,
      ]);
      return r.rows[0];
    },
    async find<T extends TableName>(table: T, where: Where<T> = {}, options: FindOptions<T, any> = {}) {
      const params: unknown[] = [];
      const only = options.only as string[] | undefined;
      check(table, [...(options.order ?? []).map(([c]) => c), ...(only ?? [])]);
      const order = [
        ...(options.order ?? []).map(([c, way]) => `${q(c)}${kindOf(table, c) === 'text' ? ' COLLATE "C"' : ''} ${way}`),
        'id COLLATE "C" asc',
      ];
      const text = `SELECT ${only ? select(only) : LIST[table]} FROM ${q(table)}${filter(table, where, params)} ORDER BY ${order.join(', ')}${options.limit ? ` LIMIT ${Number(options.limit)}` : ''}`;
      return (await run(table, text, params)).rows as any;
    },
    async sum(table, column, where = {}) {
      const params: unknown[] = [];
      check(table, [column as string]);
      const text = `SELECT coalesce(sum(${q(column as string)}), 0)::float8 AS total FROM ${q(table)}${filter(table, where, params)}`;
      return (await run(table, text, params)).rows[0].total;
    },
    async insert(table, row) {
      const columns = Object.keys(row);
      check(table, columns);
      const values = columns.map((c) => encode(table, c, (row as Record<string, unknown>)[c]));
      await run(
        table,
        `INSERT INTO ${q(table)} (${columns.map(q).join(', ')}) VALUES (${columns.map((_, i) => `$${i + 1}`).join(', ')})`,
        values,
      );
    },
    async update(table, id, patch) {
      const columns = Object.keys(patch).filter((c) => (patch as Record<string, unknown>)[c] !== undefined);
      if (!columns.length) return;
      check(table, columns);
      const values = columns.map((c) => encode(table, c, (patch as Record<string, unknown>)[c]));
      await run(table, `UPDATE ${q(table)} SET ${columns.map((c, i) => `${q(c)} = $${i + 2}`).join(', ')} WHERE id = $1`, [
        id,
        ...values,
      ]);
    },
    async remove(table, id) {
      await run(table, `DELETE FROM ${q(table)} WHERE id = $1`, [id]);
    },
  };
}

const BEGIN: Record<Mode, string> = {
  read: 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY',
  light: 'BEGIN ISOLATION LEVEL READ COMMITTED',
  strict: 'BEGIN ISOLATION LEVEL SERIALIZABLE',
};
const ATTEMPTS = 10;
/** Attente au hasard, de plus en plus longue : les transactions en conflit ne se retrouvent pas toutes au même instant. */
const pause = (attempt: number) => new Promise((r) => setTimeout(r, Math.random() * Math.min(400, 12 * 2 ** attempt)));
const conflict = (error: unknown) => ['40001', '40P01'].includes((error as { code?: string }).code ?? '');

export class PgStore implements Store {
  readonly pool: pg.Pool;
  constructor(pool: pg.Pool) {
    this.pool = pool;
  }

  /**
   * En mode strict, PostgreSQL refuse deux transactions dont l'ordre changerait le résultat, et la perdante est rejouée.
   * Les règles (agenda, plafond, cagnotte, numéros de facture) restent donc justes sans verrou particulier.
   */
  async tx<R>(work: (tx: Tx) => Promise<R>, mode: Mode = 'strict'): Promise<R> {
    for (let attempt = 1; ; attempt++) {
      try {
        return await this.once(work, mode);
      } catch (error) {
        if (!conflict(error)) throw error;
        if (attempt === ATTEMPTS) throw new Contention('trop de conflits', { cause: error });
      }
      // La connexion est rendue avant l'attente : elle sert aux autres pendant ce temps.
      await pause(attempt);
    }
  }

  private async once<R>(work: (tx: Tx) => Promise<R>, mode: Mode): Promise<R> {
    const client = await this.pool.connect();
    try {
      await client.query(BEGIN[mode]);
      const result = await work(access(client));
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }
}
