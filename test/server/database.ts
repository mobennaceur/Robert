import { randomBytes } from 'node:crypto';
import { after } from 'node:test';
import pg from 'pg';
import { migrate } from '../../server/migrate.ts';

/**
 * Une base neuve par appel, supprimée à la fin des tests.
 * TEST_DATABASE_URL désigne un serveur PostgreSQL où l'on peut créer des bases, par exemple
 * postgres://robert@127.0.0.1:5432/postgres. Sans cette variable, les tests qui ont besoin de la base sont ignorés, et le disent.
 */
export const BASE = process.env.TEST_DATABASE_URL;
export const skip = BASE ? false : 'TEST_DATABASE_URL absente';

const cleanup: (() => Promise<unknown>)[] = [];
after(async () => {
  for (const c of cleanup.reverse()) await c();
});

export async function freshUrl(): Promise<string> {
  const name = `essai_${randomBytes(6).toString('hex')}`;
  const admin = new pg.Client({ connectionString: BASE });
  await admin.connect();
  await admin.query(`CREATE DATABASE ${name}`);
  await admin.end();
  cleanup.push(async () => {
    const again = new pg.Client({ connectionString: BASE });
    await again.connect();
    await again.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
    await again.end();
  });
  const url = new URL(BASE as string);
  url.pathname = `/${name}`;
  return url.href;
}

export async function freshPool(): Promise<pg.Pool> {
  const pool = new pg.Pool({ connectionString: await freshUrl(), max: 8 });
  // Une base supprimée de force coupe ses connexions : c'est attendu en fin de test.
  pool.on('error', () => undefined);
  await migrate(pool);
  cleanup.push(() => pool.end());
  return pool;
}
