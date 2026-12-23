import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { DOCUMENTS } from '../../core/domain/compliance.ts';
import { roughRoute } from '../../core/domain/geo.ts';
import { fromLocal, local } from '../../core/domain/time.ts';
import { openApp } from '../../server/app.ts';
import { readConfig } from '../../server/config.ts';
import { Limits } from '../../server/limits.ts';
import { makeLog } from '../../server/log.ts';
import { hash, verify } from '../../server/passwords.ts';
import { makePush } from '../../server/push.ts';
import { PLACES } from '../core/world.ts';
import { freshUrl, skip } from './database.ts';

describe('API HTTP', { skip }, () => {
  let app: Awaited<ReturnType<typeof openApp>>;
  let base = '';
  const lines: string[] = [];
  // Une horloge proche de l'heure réelle, calée à midi : les sessions restent valables et les courses tiennent dans la journée.
  const now = fromLocal(local(new Date().toISOString()).date, 12 * 60);
  const tomorrow = (hour: number) => new Date(Date.parse(now) + (24 + hour - 12) * 3_600_000).toISOString();

  before(async () => {
    const site = mkdtempSync(join(tmpdir(), 'robert-'));
    writeFileSync(join(site, 'index.html'), '<!DOCTYPE html><title>ROBERT</title>');
    writeFileSync(join(site, 'activite.html'), '<!DOCTYPE html><title>ROBERT</title>');
    writeFileSync(join(site, 'app.js'), 'export {};');
    const config = readConfig({
      DATABASE_URL: await freshUrl(),
      ROBERT_URL: 'http://localhost:9',
      ROBERT_ORIGINS: 'https://mobennaceur.github.io',
      ROBERT_SITE: site,
      PORT: '0',
      ROBERT_TRUST_PROXY: '1',
    });
    app = await openApp(
      config,
      makeLog('info', (l) => lines.push(l)),
      {
        now: () => now,
        geo: {
          search: async () => [PLACES.gare],
          reverse: async () => PLACES.gare,
          route: async (a, b) => ({ ...roughRoute(a, b), estimated: false }),
        },
        sights: { around: async () => [] },
      },
    );
    await new Promise<void>((ok) => app.server.listen(0, '127.0.0.1', ok));
    base = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
  });
  after(() => app?.close());

  let visitor = 0;
  const http = async (
    method: string,
    path: string,
    o: { token?: string; body?: unknown; ip?: string; headers?: Record<string, string> } = {},
  ) => {
    const r = await fetch(base + path, {
      method,
      headers: {
        'x-forwarded-for': o.ip ?? `10.0.0.${(visitor++ % 250) + 1}`,
        ...(o.token ? { authorization: `Bearer ${o.token}` } : {}),
        ...(o.body ? { 'content-type': 'application/json' } : {}),
        ...o.headers,
      },
      body: o.body ? JSON.stringify(o.body) : undefined,
    });
    const text = await r.text();
    return {
      status: r.status,
      headers: r.headers,
      json: r.headers.get('content-type')?.includes('json') ? JSON.parse(text) : null,
      text,
    };
  };
  const signup = async (firstName: string, kind = 'person', extra: object = {}) => {
    const r = await http('POST', '/v1/accounts', {
      body: {
        firstName,
        lastName: 'Essai',
        phone: `06${String(10_000_000 + visitor * 7 + Math.floor(Math.random() * 1e6))}`,
        kind,
        email: `${firstName.toLowerCase()}@exemple.fr`,
        password: 'un-long-secret',
        ...extra,
      },
    });
    assert.equal(r.status, 200, r.text);
    return r.json as { accountId: string; token: string };
  };

  test('course complète entre deux téléphones, signal en direct compris', async () => {
    const team = await signup('Olivia');
    await app.pool.query(`UPDATE "account" SET "roles" = '["client","operator"]' WHERE "id" = $1`, [team.accountId]);
    const karim = await signup('Karim', 'driver');
    const as = { token: karim.token };
    const { driver } = (await http('GET', '/v1/driver', as)).json;
    await http('PUT', '/v1/driver', {
      ...as,
      body: {
        legalName: 'Karim Transport',
        siren: '732829320',
        vtcCard: '1',
        registryNumber: 'EVTC1',
        address: '10 rue de Bercy',
        base: PLACES.gare,
      },
    });
    await http('PUT', '/v1/driver/vehicle', {
      ...as,
      body: { make: 'Kia', model: 'EV6', color: 'Grise', plate: 'AB123CD', energy: 'electric', seats: 4, bags: 3 },
    });
    await http('PUT', '/v1/driver/schedule', {
      ...as,
      body: { weekly: Array.from({ length: 7 }, () => [[0, 1_440]]), exceptions: {} },
    });
    for (const d of DOCUMENTS)
      assert.equal(
        (await http('PUT', `/v1/driver/documents/${d.kind}`, { ...as, body: { number: 'A1', expiresOn: '2099-01-01' } })).status,
        200,
      );
    assert.equal((await http('POST', '/v1/driver/submit', { ...as, body: {} })).status, 200);
    const file = (await http('GET', `/v1/ops/drivers/${karim.accountId}`, { token: team.token })).json;
    for (const d of file.documents)
      await http('POST', `/v1/ops/documents/${d.id}`, { token: team.token, body: { accept: true } });

    const claire = await signup('Claire', 'person', { invitedBy: driver.slug });
    const controller = new AbortController();
    const stream = await fetch(`${base}/v1/stream`, {
      headers: { authorization: `Bearer ${claire.token}`, 'x-forwarded-for': '10.1.1.1' },
      signal: controller.signal,
    });
    assert.equal(stream.headers.get('content-type'), 'text/event-stream; charset=utf-8');
    const heard: string[] = [];
    const reading = (async () => {
      const reader = (stream.body as ReadableStream<Uint8Array>)
        .pipeThrough(new TextDecoderStream() as never)
        .getReader() as ReadableStreamDefaultReader<string>;
      for (;;) {
        const { value, done } = await reader.read();
        if (done) return;
        heard.push(value);
      }
    })().catch(() => undefined);

    const quote = await http('POST', '/v1/quotes', {
      token: claire.token,
      body: { from: PLACES.gare, to: PLACES.defense, pickupAt: tomorrow(15), driverId: karim.accountId },
    });
    assert.equal(quote.status, 200, quote.text);
    const ride = await http('POST', '/v1/rides', {
      token: claire.token,
      body: {
        quoteId: quote.json.id,
        options: { passengers: 1, bags: 0, electric: false },
        payMethod: 'onboard',
        relayAllowed: true,
      },
    });
    assert.equal(ride.status, 200, ride.text);
    const demands = (await http('GET', '/v1/driver/proposals', as)).json;
    assert.equal(demands.length, 1);
    const accepted = await http('POST', `/v1/proposals/${demands[0].id}/accept`, { ...as, body: {} });
    assert.equal(accepted.json.status, 'confirmed');
    await new Promise((r) => setTimeout(r, 120));
    controller.abort();
    await reading;
    assert.match(heard.join(''), /"kind":"confirmed"/);

    // Suivi par lien secret, sans compte.
    const token = (await http('GET', `/v1/rides/${ride.json.id}`, { token: claire.token })).json.token;
    assert.equal((await http('GET', `/v1/public/rides/${token}`)).json.status, 'confirmed');
    assert.equal((await http('GET', `/v1/public/rides/${'x'.repeat(26)}`)).status, 404);
  });

  test('documentation : l’exemple de docs/API.md fonctionne tel quel', async () => {
    const text = readFileSync(new URL('../../docs/API.md', import.meta.url), 'utf8');
    const examples = [...text.matchAll(/```http\n(\w+) (\S+)\n\n?([\s\S]*?)```/g)].map((m) => ({
      method: m[1],
      path: m[2],
      body: m[3].trim() ? JSON.parse(m[3]) : undefined,
    }));
    assert.equal(examples.length, 3);
    const [page, quote, booking] = examples;
    // Le chauffeur de l'exemple est celui du premier essai, et la date passe au lendemain.
    const { slug } = (await app.pool.query('SELECT "slug" FROM "driver" WHERE "status" = \'verified\' LIMIT 1')).rows[0];
    const seen = await http(page.method, page.path.replace('karim-e-1a2b', slug));
    assert.equal(seen.status, 200, seen.text);
    const priced = await http(quote.method, quote.path, { body: { ...quote.body, driverSlug: slug, pickupAt: tomorrow(20) } });
    assert.equal(priced.status, 200, priced.text);
    const booked = await http(booking.method, booking.path, { body: { ...booking.body, quoteId: priced.json.id } });
    assert.equal(booked.status, 200, booked.text);
    assert.equal((await http('GET', `/v1/public/rides/${booked.json.token}`)).json.status, 'requested');
  });

  test('accès refusés : sans jeton, faux jeton, mauvais rôle', async () => {
    assert.equal((await http('GET', '/v1/me')).status, 401);
    assert.equal((await http('GET', '/v1/me', { token: 'a'.repeat(52) })).json.error.code, 'auth_required');
    const paul = await signup('Paul');
    assert.equal((await http('GET', '/v1/driver/proposals', { token: paul.token })).status, 403);
    assert.equal((await http('GET', '/v1/ops/overview', { token: paul.token })).status, 403);
    assert.equal(
      (await http('POST', '/v1/system/tick', { token: paul.token, body: {} })).status,
      404,
      'le travail périodique n’est pas joignable de l’extérieur',
    );
  });

  test('erreurs : code stable, champ en cause et référence, sans détail interne', async () => {
    const r = await http('POST', '/v1/accounts', {
      body: { firstName: '', lastName: 'X', phone: '0612345678', kind: 'person', email: 'a@b.fr', password: 'un-long-secret' },
    });
    assert.equal(r.status, 400);
    assert.equal(r.json.error.field, 'firstName');
    assert.match(r.json.error.requestId, /^[a-f0-9]{12}$/);
    assert.equal((await http('GET', '/v1/inconnue')).status, 404);
    assert.equal((await http('POST', '/v1/accounts', { body: { password: 'x'.repeat(70_000) } })).status, 413);
    const broken = await fetch(`${base}/v1/sessions`, { method: 'POST', body: '{', headers: { 'x-forwarded-for': '10.2.2.2' } });
    assert.equal(broken.status, 400);
  });

  test('mots de passe : dix essais au plus par quart d’heure et par adresse', async () => {
    const body = { email: 'personne@exemple.fr', password: 'mauvais-secret' };
    const codes = [];
    for (let i = 0; i < 12; i++) codes.push((await http('POST', '/v1/sessions', { body, ip: '10.9.9.9' })).status);
    assert.deepEqual([...new Set(codes.slice(0, 10))], [401]);
    assert.deepEqual(codes.slice(10), [429, 429]);
    assert.equal(
      (await http('POST', '/v1/sessions', { body, ip: '10.9.9.10' })).status,
      401,
      'une autre adresse n’est pas bloquée',
    );
  });

  test('origines : seules celles de la configuration sont acceptées', async () => {
    const good = await http('OPTIONS', '/v1/me', { headers: { origin: 'https://mobennaceur.github.io' } });
    assert.equal(good.status, 204);
    assert.equal(good.headers.get('access-control-allow-origin'), 'https://mobennaceur.github.io');
    const bad = await http('GET', '/v1/health', { headers: { origin: 'https://ailleurs.example' } });
    assert.equal(bad.headers.get('access-control-allow-origin'), null);
  });

  test('site : page protégée, types corrects, aucun fichier hors du dossier', async () => {
    const page = await http('GET', '/');
    assert.match(page.headers.get('content-security-policy') ?? '', /frame-ancestors 'none'/);
    assert.equal(page.headers.get('x-content-type-options'), 'nosniff');
    assert.match(page.text, /<meta name="robert-api" content="self">/, 'la page s’ouvre en mode connecté');
    assert.equal((await http('GET', '/app.js')).headers.get('content-type'), 'text/javascript; charset=utf-8');
    for (const path of ['/../package.json', '/%2e%2e/package.json', '/..%2f..%2fetc/passwd', '/.env'])
      assert.equal((await http('GET', path)).status, 404, path);
  });

  test('santé et contrat publiés', async () => {
    const health = (await http('GET', '/v1/health')).json;
    assert.equal(health.app, 'robert');
    assert.equal(health.ok, true);
    const doc = (await http('GET', '/v1/openapi.json')).json;
    assert.equal(doc.openapi, '3.1.0');
    assert.ok(Object.keys(doc.paths).length > 50);
    assert.ok(!doc.paths['/v1/system/tick']);
  });

  test('journaux : aucune donnée personnelle', () => {
    const all = lines.join('\n');
    assert.ok(lines.length > 20);
    for (const secret of ['exemple.fr', 'un-long-secret', 'Claire', 'Bercy', 'Bearer', '+336'])
      assert.ok(!all.includes(secret), secret);
    assert.ok(lines.some((l) => JSON.parse(l).route === 'rides.create'));
  });

  test('notifications : remise à l’appareil inscrit, oubli d’un appareil disparu', async () => {
    const lea = await signup('Lea');
    await http('POST', '/v1/push', {
      token: lea.token,
      body: { endpoint: 'https://web.push.apple.com/1', p256dh: 'cle', auth: 'secret' },
    });
    await http('POST', '/v1/push', {
      token: lea.token,
      body: { endpoint: 'https://web.push.apple.com/2', p256dh: 'cle', auth: 'secret' },
    });
    const forbidden = await http('POST', '/v1/push', {
      token: lea.token,
      body: { endpoint: 'https://169.254.169.254/latest', p256dh: 'cle', auth: 'secret' },
    });
    assert.equal(forbidden.status, 400, 'une adresse qui n’est pas un service de notification est refusée');
    const keys = {
      publicKey: 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM',
      privateKey: 'tUxbf-Ls4JMl4Y5LdFJQ0cNhVdmVuUy6nUvXGHkUoa0',
      contact: 'contact@exemple.fr',
    };
    const seen: string[] = [];
    const push = makePush(
      app.store,
      { ...readConfig({ DATABASE_URL: 'x', ROBERT_URL: 'http://localhost' }), push: keys },
      () => undefined,
      (async (sub: { endpoint: string }, body: string) => {
        if (sub.endpoint.endsWith('/2')) throw Object.assign(new Error('disparu'), { statusCode: 410 });
        seen.push(body);
      }) as never,
    );
    assert.equal(
      await push.deliver({
        accountId: lea.accountId,
        kind: 'confirmed',
        rideId: 'r1',
        notice: { title: 'Course confirmée', body: 'Karim' },
      }),
      1,
    );
    assert.deepEqual(JSON.parse(seen[0]), { title: 'Course confirmée', body: 'Karim', hash: '#/ouvrir/r1' });
    const devices = (id: string) => app.store.tx((tx) => tx.find('push', { accountId: id }));
    assert.equal((await devices(lea.accountId)).length, 1);

    // Le même téléphone ouvre un autre compte : le premier n'y affiche plus rien. À la déconnexion, le second non plus.
    const max = await signup('Max');
    const endpoint = 'https://web.push.apple.com/1';
    await http('POST', '/v1/push', { token: max.token, body: { endpoint, p256dh: 'cle', auth: 'secret' } });
    assert.deepEqual([(await devices(lea.accountId)).length, (await devices(max.accountId)).length], [0, 1]);
    assert.equal((await http('POST', '/v1/sessions/close', { token: max.token, body: { endpoint } })).status, 200);
    assert.equal((await devices(max.accountId)).length, 0);
    assert.equal((await http('GET', '/v1/me', { token: max.token })).status, 401);
  });
});

test('mots de passe : empreinte salée, vérification et refus', async () => {
  const a = await hash('un-long-secret');
  assert.notEqual(a, await hash('un-long-secret'));
  assert.match(a, /^scrypt\$32768\$8\$1\$/);
  assert.equal(await verify('un-long-secret', a), true);
  assert.equal(await verify('Un-long-secret', a), false);
  assert.equal(await verify('un-long-secret', ''), false);
});

test('configuration : les oublis sont tous signalés d’un coup', () => {
  assert.throws(() => readConfig({}), /DATABASE_URL est obligatoire[\s\S]*ROBERT_URL est obligatoire/);
  assert.throws(() => readConfig({ DATABASE_URL: 'x', ROBERT_URL: 'http://robert.fr' }), /https/);
  assert.throws(
    () => readConfig({ DATABASE_URL: 'x', ROBERT_URL: 'https://robert.fr', ROBERT_PUSH_PUBLIC_KEY: 'a' }),
    /vont ensemble/,
  );
  assert.deepEqual(readConfig({ DATABASE_URL: 'x', ROBERT_URL: 'https://robert.fr/' }).origins, ['https://robert.fr']);
});

test('limites : le seau se remplit en continu et la mémoire est rendue', () => {
  let t = 0;
  const l = new Limits(() => t);
  for (let i = 0; i < 10; i++) assert.ok(l.take('session.open', 'a'));
  assert.ok(!l.take('session.open', 'a'));
  t += 90_000;
  assert.ok(l.take('session.open', 'a'));
  assert.ok(!l.take('session.open', 'a'));
  t += 3_600_000;
  l.sweep();
  assert.equal(l.size, 0);
});

test('journaux : les champs personnels sont masqués', () => {
  const out: string[] = [];
  makeLog('info', (x) => out.push(x))('info', 'essai', {
    phone: '+33612345678',
    firstName: 'Karim',
    lat: 48.8,
    latency: 12,
    error: new Error('panne'),
  });
  const line = JSON.parse(out[0]);
  assert.deepEqual(
    [line.phone, line.firstName, line.lat, line.latency, line.error.message],
    ['[masqué]', '[masqué]', '[masqué]', 12, 'panne'],
  );
});
