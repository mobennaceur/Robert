import { readdirSync, readFileSync } from 'node:fs';
import type pg from 'pg';

const DIR = new URL('./migrations/', import.meta.url);

/** Applique les migrations manquantes, dans l'ordre des noms de fichiers. Un verrou empêche deux serveurs de migrer en même temps. */
export async function migrate(pool: pg.Pool): Promise<string[]> {
  const client = await pool.connect();
  const applied: string[] = [];
  try {
    await client.query('SELECT pg_advisory_lock(7262378)');
    await client.query(
      'CREATE TABLE IF NOT EXISTS migration (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())',
    );
    const known = new Set((await client.query('SELECT name FROM migration')).rows.map((r) => r.name));
    for (const name of readdirSync(DIR)
      .filter((f) => f.endsWith('.sql'))
      .sort()) {
      if (known.has(name)) continue;
      await client.query('BEGIN');
      try {
        await client.query(readFileSync(new URL(name, DIR), 'utf8'));
        await client.query('INSERT INTO migration (name) VALUES ($1)', [name]);
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      }
      applied.push(name);
    }
  } finally {
    await client.query('SELECT pg_advisory_unlock(7262378)').catch(() => undefined);
    client.release();
  }
  return applied;
}
