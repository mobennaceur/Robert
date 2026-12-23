import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { describe, test } from 'node:test';
import { promisify } from 'node:util';
import pg from 'pg';
import { verify } from '../../server/passwords.ts';
import { freshUrl, skip } from './database.ts';

const run = promisify(execFile);
const root = new URL('../..', import.meta.url).pathname;

describe('commandes d’exploitation', { skip }, () => {
  test('équipe et mot de passe provisoire', async () => {
    const url = await freshUrl();
    const cli = async (...args: string[]) => {
      const env = { ...process.env, DATABASE_URL: url };
      return (await run('node', ['server/cli.ts', ...args], { cwd: root, env })).stdout;
    };
    assert.match(await cli('migrer'), /0001_schema_initial\.sql/);
    assert.match(await cli('migrer'), /Aucune migration/);
    await assert.rejects(cli('acces', 'lea@exemple.fr'), /Aucun compte actif/);

    const pool = new pg.Pool({ connectionString: url, max: 1 });
    try {
      await pool.query(
        `INSERT INTO "account" ("id", "email", "first_name", "last_name", "roles", "status", "fictional", "created_at")
         VALUES ('a1', 'lea@exemple.fr', 'Léa', 'Roux', '["client"]', 'active', false, now())`,
      );
      await pool.query(
        `INSERT INTO "session" ("id", "account_id", "device", "created_at", "expires_at") VALUES ('s1', 'a1', '', now(), now() + interval '1 day')`,
      );
      assert.match(await cli('equipe', 'ajouter', 'Lea@Exemple.fr'), /client, operator/);
      assert.match(await cli('equipe', 'retirer', 'lea@exemple.fr'), /: client$/m);

      const secret = (await cli('acces', 'lea@exemple.fr')).match(/provisoire : (\S{12})/)?.[1] as string;
      const { password_hash } = (await pool.query('SELECT "password_hash" FROM "account"')).rows[0];
      assert.ok(await verify(secret, password_hash));
      assert.equal((await pool.query('SELECT 1 FROM "session"')).rowCount, 0, 'les sessions ouvertes sont fermées');
      const traces = (await pool.query('SELECT "action" FROM "audit" ORDER BY "at"')).rows.map((r) => r.action);
      assert.deepEqual(traces, ['cli.equipe.ajouter', 'cli.equipe.retirer', 'cli.acces']);
    } finally {
      await pool.end();
    }
  });

  test('clés de notification : une paire complète, prête à copier', async () => {
    const { stdout } = await run('node', ['server/cli.ts', 'cles'], { cwd: root });
    assert.match(stdout, /^ROBERT_PUSH_PUBLIC_KEY=\S{80,}\nROBERT_PUSH_PRIVATE_KEY=\S{40,}$/m);
  });
});
