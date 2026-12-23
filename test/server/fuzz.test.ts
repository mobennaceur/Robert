import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { after, before, describe, test } from 'node:test';
import { OPS } from '../../core/api/index.ts';
import type { Op } from '../../core/api/op.ts';
import { roughRoute } from '../../core/domain/geo.ts';
import { openApp } from '../../server/app.ts';
import { readConfig } from '../../server/config.ts';
import { makeLog } from '../../server/log.ts';
import { PLACES } from '../core/world.ts';
import { freshUrl, skip } from './database.ts';

/** Tirage reproductible : un échec se rejoue à l'identique avec la même graine. */
const random = (seed: number) => () => {
  seed = (seed * 1_103_515_245 + 12_345) & 0x7fffffff;
  return seed / 0x7fffffff;
};
const NASTY: unknown[] = [
  null,
  '',
  ' ',
  0,
  -1,
  1e308,
  true,
  [],
  {},
  [[]],
  'x'.repeat(5_000),
  "'; DROP TABLE account; --",
  '\u0000\u0001',
  '\ud800 seul',
  '🚕'.repeat(40),
  '../../etc/passwd',
  '2027-02-31',
  '9999-12-31T23:59:59Z',
  '{"$gt":""}',
  { __proto__: null, constructor: 'x' },
  JSON.parse('{"__proto__":{"admin":true}}'),
];

/** Une valeur conforme au schéma publié, pour atteindre le code situé derrière la validation. */
function plausible(schema: any, next: () => number): unknown {
  if (schema.anyOf) return plausible(schema.anyOf[Math.floor(next() * schema.anyOf.length)], next);
  if (schema.enum) return schema.enum[Math.floor(next() * schema.enum.length)];
  switch (schema.type) {
    case 'string': {
      if (schema.format === 'date-time') return new Date(Date.now() + (next() - 0.2) * 40 * 86_400_000).toISOString();
      if (schema.format === 'date') return new Date(Date.now() + next() * 40 * 86_400_000).toISOString().slice(0, 10);
      const words = ['karim', 'abc123', '0612345678', 'claire@exemple.fr', '2026-12', 'Été à Orly', '\ud83d seul', '732829320'];
      return words[Math.floor(next() * words.length)].padEnd(schema.minLength ?? 0, 'a').slice(0, schema.maxLength ?? 200);
    }
    case 'integer':
      return Math.round(schema.minimum + next() * (Math.min(schema.maximum, schema.minimum + 5_000) - schema.minimum));
    case 'number':
      return schema.minimum + next() * (schema.maximum - schema.minimum);
    case 'boolean':
      return next() > 0.5;
    case 'array':
      if (schema.prefixItems) return schema.prefixItems.map((i: any) => plausible(i, next));
      return Array.from({ length: Math.floor(next() * 3) }, () => plausible(schema.items, next));
    case 'object':
      if (schema.additionalProperties) return { '2027-01-05': plausible(schema.additionalProperties, next), '\u0000': [] };
      return Object.fromEntries(
        Object.entries(schema.properties ?? {})
          .filter(([k]) => schema.required?.includes(k) || next() > 0.4)
          .map(([k, v]) => [k, plausible(v, next)]),
      );
    default:
      return null;
  }
}

const asText = (v: unknown) => (typeof v === 'object' ? JSON.stringify(v) : String(v)).toWellFormed();

describe('entrées hostiles', { skip }, () => {
  let app: Awaited<ReturnType<typeof openApp>>;
  let base = '';
  const errors: string[] = [];
  before(async () => {
    const config = readConfig({
      DATABASE_URL: await freshUrl(),
      ROBERT_URL: 'http://localhost:9',
      PORT: '0',
      ROBERT_TRUST_PROXY: '1',
    });
    app = await openApp(
      config,
      makeLog('error', (line) => errors.push(line)),
      {
        geo: { search: async () => [PLACES.gare], reverse: async () => null, route: async (a, b) => roughRoute(a, b) },
        sights: { around: async () => [] },
      },
    );
    await new Promise<void>((ok) => app.server.listen(0, '127.0.0.1', ok));
    base = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
  });
  after(() => app?.close());

  test('aucune requête mal formée ou tordue ne provoque d’erreur interne', async () => {
    const next = random(20_261_223);
    let ip = 0;
    const send = async (method: string, path: string, body: unknown, token?: string) => {
      ip++;
      const r = await fetch(base + path, {
        method,
        headers: {
          'content-type': 'application/json',
          'x-forwarded-for': `10.${(ip >> 16) & 255}.${(ip >> 8) & 255}.${ip & 255}`,
          ...(token ? { authorization: `Bearer ${token}` } : {}),
        },
        body: method === 'GET' ? undefined : JSON.stringify(body),
      });
      const text = await r.text();
      if (r.status >= 500)
        assert.fail(`${method} ${path} ${JSON.stringify(body)?.slice(0, 300)} : ${r.status} ${text}\n${errors.at(-1)}`);
      return r.status;
    };
    // Une personne qui a tous les rôles : le contrôle d'accès ne masque pas le code qui suit.
    const made = await fetch(`${base}/v1/accounts`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        firstName: 'Tout',
        lastName: 'Faire',
        phone: '0612345678',
        kind: 'driver',
        email: 'a@exemple.fr',
        password: 'un-long-secret',
      }),
    });
    const { token, accountId } = (await made.json()) as { token: string; accountId: string };
    await app.pool.query(`UPDATE "account" SET "roles" = '["client","driver","operator"]' WHERE "id" = $1`, [accountId]);

    const seen: Record<number, number> = {};
    for (const [name, op] of Object.entries(OPS) as [string, Op][]) {
      // La suppression et la fermeture couperaient l'essai lui-même.
      if (op.role === 'system' || ['me.delete', 'session.close', 'me.password'].includes(name)) continue;
      const { properties = {} } = op.input.json as { properties?: Record<string, any> };
      for (let i = 0; i < 24; i++) {
        const values = plausible(op.input.json, next) as Record<string, unknown>;
        if (i % 2) {
          const keys = Object.keys(properties);
          const key = keys.length ? keys[Math.floor(next() * keys.length)] : 'intrus';
          values[key] = NASTY[Math.floor(next() * NASTY.length)];
        }
        const path = op.path.replace(/\{(\w+)\}/g, (_, k) => {
          const v = values[k];
          delete values[k];
          return encodeURIComponent(asText(v ?? 'x')) || 'x';
        });
        const query =
          op.method === 'GET' || op.method === 'DELETE'
            ? `?${new URLSearchParams(Object.entries(values).map(([k, v]) => [k, asText(v)]))}`
            : '';
        const status = await send(op.method, path + query, values, token);
        seen[status] = (seen[status] ?? 0) + 1;
      }
    }
    for (const body of ['', '{', '[]', '"x"', 'null', '123']) {
      const r = await fetch(`${base}/v1/quotes`, { method: 'POST', body, headers: { 'x-forwarded-for': '10.9.9.9' } });
      assert.equal(r.status, 400, body);
    }
    for (const path of ['/v1/%E0%A4%A', '/v1/rides/%00', '/%2e%2e/%2e%2e/etc/passwd', `/v1/${'a'.repeat(4_000)}`])
      assert.ok((await fetch(base + path)).status < 500, path);
    // L'essai n'a de sens que si une bonne part des requêtes passe la validation.
    assert.ok((seen[200] ?? 0) > 300, JSON.stringify(seen));
  });
});
