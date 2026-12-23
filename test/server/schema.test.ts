import assert from 'node:assert/strict';
import { test } from 'node:test';
import { INDEXES, TABLES, type TableName } from '../../core/store/schema.ts';
import { migrate } from '../../server/migrate.ts';
import { snake } from '../../server/pg-store.ts';
import { freshPool, skip } from './database.ts';

const TYPE: Record<string, string> = {
  text: 'text',
  int: 'integer',
  real: 'double precision',
  bool: 'boolean',
  json: 'jsonb',
  ts: 'timestamp with time zone',
};

test('les migrations produisent exactement le modèle de données du code', { skip }, async () => {
  const pool = await freshPool();
  const { rows } = await pool.query(
    `SELECT table_name, column_name, data_type, is_nullable FROM information_schema.columns WHERE table_schema = 'public' AND table_name <> 'migration' ORDER BY table_name, ordinal_position`,
  );
  const found = rows.map((r) => `${r.table_name}.${r.column_name} ${r.data_type}${r.is_nullable === 'YES' ? '?' : ''}`);
  const wanted = (Object.keys(TABLES) as TableName[])
    .sort()
    .flatMap((t) =>
      Object.entries(TABLES[t]).map(
        ([c, k]) => `${snake(t)}.${snake(c)} ${TYPE[k.replace('?', '')]}${k.endsWith('?') ? '?' : ''}`,
      ),
    );
  assert.deepEqual(found.sort(), wanted.sort());

  const indexes = (await pool.query(`SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = 'public'`)).rows;
  for (const [table, columns, unique] of INDEXES) {
    const name = `${snake(table)}_${columns.map(snake).join('_')}_idx`;
    const def = indexes.find((i) => i.indexname === name)?.indexdef;
    assert.ok(def, `index absent : ${name}`);
    assert.equal(def.includes('UNIQUE'), !!unique, name);
  }
});

test('rejouer les migrations ne change rien', { skip }, async () => {
  const pool = await freshPool();
  assert.deepEqual(await migrate(pool), []);
  await Promise.all([migrate(pool), migrate(pool), migrate(pool)]);
});
