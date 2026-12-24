import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { after, before, describe, test } from 'node:test';
import { DOCUMENTS } from '../../core/domain/compliance.ts';
import { roughRoute } from '../../core/domain/geo.ts';
import { tileOf } from '../../core/live/grid.ts';
import type { Profile } from '../../core/live/protocol.ts';
import { Track } from '../../core/live/track.ts';
import { openApp } from '../../server/app.ts';
import { readConfig } from '../../server/config.ts';
import { makeLog } from '../../server/log.ts';
import { freshUrl, skip } from './database.ts';
import { TestPhone } from './phone.ts';

const NORD = { label: 'Gare du Nord, 75010 Paris', lat: 48.8809, lon: 2.3553 };
const EST = { label: 'Gare de l’Est, 75010 Paris', lat: 48.8765, lon: 2.3585 };
const ITALIE = { label: 'Place d’Italie, 75013 Paris', lat: 48.8313, lon: 2.3556 };
const IVRY = { label: 'Ivry-sur-Seine', lat: 48.8157, lon: 2.3846 };
const client: Profile = { role: 'client', name: 'Un autre nom', doorCheck: true };
const driver: Profile = {
  role: 'driver',
  name: 'Faux nom',
  car: { model: 'Fausse', color: 'x', plate: 'x', electric: false, seats: 4 },
};

describe('Monde réel par WebSocket', { skip }, () => {
  let app: Awaited<ReturnType<typeof openApp>>;
  let base = '';
  let database = '';
  const logs: string[] = [];
  const phones: TestPhone[] = [];
  const start = async () => {
    const config = readConfig({ DATABASE_URL: database, ROBERT_URL: 'http://localhost:9', PORT: '0' });
    app = await openApp(
      config,
      makeLog('info', (l) => logs.push(l)),
      {
        geo: {
          search: async () => [NORD],
          reverse: async () => NORD,
          route: async (a, b) => ({ ...roughRoute(a, b), estimated: false }),
        },
        sights: { around: async () => [] },
      },
    );
    await new Promise<void>((ok) => app.server.listen(0, '127.0.0.1', ok));
    base = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
  };
  before(async () => {
    database = await freshUrl();
    await start();
  });
  after(async () => {
    for (const p of phones) p.ws.terminate();
    await app?.close();
  });
  const phone = (headers?: Record<string, string>) => {
    const p = new TestPhone(base, headers);
    phones.push(p);
    return p;
  };

  const http = async (method: string, path: string, token?: string, body?: unknown) => {
    const r = await fetch(base + path, {
      method,
      headers: {
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(body ? { 'content-type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = await r.json();
    assert.equal(r.status, 200, JSON.stringify(json));
    return json as any;
  };
  let count = 0;
  const signup = async (firstName: string, kind = 'person') => {
    const n = ++count;
    return (await http('POST', '/v1/accounts', undefined, {
      kind,
      firstName,
      lastName: 'Essai',
      email: `p${n}@exemple.fr`,
      phone: `06000000${String(n).padStart(2, '0')}`,
      password: 'un mot de passe long',
      device: 'essai',
    })) as { accountId: string; token: string };
  };
  /** Chauffeur au dossier complet, vérifié comme le ferait le pilotage. */
  const newDriver = async (firstName: string, verified = true) => {
    const d = await signup(firstName, 'driver');
    await http('GET', '/v1/driver', d.token);
    await http('PUT', '/v1/driver', d.token, {
      legalName: `${firstName} Transport`,
      siren: '732829320',
      vtcCard: '1',
      registryNumber: 'EVTC1',
      address: '10 rue de Bercy',
      base: IVRY,
    });
    await http('PUT', '/v1/driver/vehicle', d.token, {
      make: 'Renault',
      model: 'Mégane',
      color: 'Bleue',
      plate: 'AB123CD',
      energy: 'electric',
      seats: 4,
      bags: 3,
    });
    for (const x of DOCUMENTS)
      await http('PUT', `/v1/driver/documents/${x.kind}`, d.token, { number: 'A1', expiresOn: '2099-01-01' });
    if (verified) {
      await app.pool.query(`UPDATE "document" SET "status" = 'accepted' WHERE "driver_id" = $1`, [d.accountId]);
      await app.pool.query(`UPDATE "driver" SET "status" = 'verified' WHERE "id" = $1`, [d.accountId]);
    }
    return d;
  };
  const at = (p: { lon: number; lat: number }): [number, number] => [p.lon, p.lat];
  const good = async (reply: Promise<unknown>) => assert.deepEqual(await reply, { ok: true });
  /** Fait rouler un chauffeur sur le tracé annoncé, comme le ferait son GPS. */
  const drive = async (p: TestPhone, line: [number, number][], to: string) => {
    const t = new Track(line);
    for (let k = 0; k <= 8; k++) {
      // L'horloge de contrôle de vitesse est réelle : l'essai recule la mesure précédente au lieu d'attendre.
      const person = [...app.live.world.people.values()].find((x) => x.role === 'driver' && x.rideId);
      if (person) person.fixT = 1;
      p.send({ t: 'position', at: t.at((t.meters * k) / 8) });
      await new Promise((ok) => setTimeout(ok, 15));
    }
    await p.until(() => p.driver.ride?.state === to, `l’étape ${to}`);
  };

  /** Client et chauffeur des premiers essais : le serveur limite les inscriptions venues d'une même adresse. */
  let regulars: { accountId: string; token: string }[] = [];
  test('une course prise sur la carte va jusqu’à la facture', async () => {
    regulars = [await signup('Camille'), await newDriver('Nadia')];
    const [camille, nadia] = regulars;
    const c = await phone().hello(camille.token, client, at(EST));
    const d = await phone().hello(nadia.token, driver, at(NORD));
    await good(d.order({ kind: 'openReturn', to: IVRY, discount: 0.3, maxDetourMin: 15 }));
    await good(c.order({ kind: 'search', from: EST, to: ITALIE }));
    const [offer] = c.client.search?.proposals ?? [];
    assert.equal(offer.name, 'Nadia', 'le nom vient de la base, pas du téléphone');
    assert.equal(offer.kind, 'return');
    assert.equal(offer.car.model, 'Renault Mégane');
    await good(c.order({ kind: 'request', driverId: offer.driverId, price: offer.price }));
    await d.until(() => d.driver.requests.length, 'la demande');
    const [request] = d.driver.requests;
    assert.equal(request.name, 'Camille');
    await good(d.order({ kind: 'take', requestId: request.id }));
    await c.until(() => c.client.ride?.state === 'approach', 'l’approche');
    assert.equal(c.client.ride?.other.car?.plate, 'AB-123-CD');
    const mid = (await app.pool.query('SELECT "status", "price" FROM "ride"')).rows;
    assert.deepEqual(mid, [{ status: 'approaching', price: offer.price }]);
    const notices = async (id: string) =>
      (await app.pool.query('SELECT "kind" FROM "notice" WHERE "account_id" = $1 ORDER BY "at"', [id])).rows.map((r) => r.kind);
    assert.deepEqual(await notices(camille.accountId), ['live_approach']);
    // La même course ne se commande pas depuis deux endroits à la fois.
    const other = await fetch(`${base}/v1/rides/${c.client.ride?.id}/cancel`, {
      method: 'POST',
      headers: { authorization: `Bearer ${camille.token}`, 'content-type': 'application/json' },
      body: '{}',
    });
    assert.match(((await other.json()) as any).error.message, /en cours sur la carte/);
    await drive(d, d.driver.ride?.approach?.line as [number, number][], 'arrived');
    await good(c.order({ kind: 'aboard' }));
    await d.until(() => d.driver.ride?.state === 'onboard', 'la montée à bord');
    await drive(d, d.driver.ride?.route.line as [number, number][], 'door');
    await good(c.order({ kind: 'home' }));
    await d.until(() => d.driver.last?.state === 'done', 'la fin');

    const [ride] = await http('GET', '/v1/rides', camille.token);
    assert.equal(ride.status, 'completed');
    const invoice = await http('GET', `/v1/rides/${ride.id}/invoice`, camille.token);
    assert.equal(invoice.totals.ttc, offer.price);
    const net = (await app.pool.query('SELECT sum("amount")::int AS net FROM "ledger" WHERE "driver_id" = $1', [nadia.accountId]))
      .rows[0].net;
    assert.equal(net, request.net, 'le gain annoncé est celui qui est inscrit');
    // Aucune position n'a été écrite pendant la course.
    assert.equal(
      (await app.pool.query('SELECT "position" FROM "driver" WHERE "id" = $1', [nadia.accountId])).rows[0].position,
      null,
    );
    assert.equal(logs.join('').includes('48.8'), false, 'aucune position dans les journaux');
    c.close();
    d.close();
  });

  test('partage, alerte, points et bilan passent par le lien de la carte et sa base', async () => {
    const [camille, nadia] = regulars;
    // Le temps d'un retour à la gare : l'horloge de contrôle de vitesse est remise à zéro.
    for (const p of app.live.world.people.values()) p.fixT = 0;
    const c = await phone().hello(camille.token, client, at(EST));
    const d = await phone().hello(nadia.token, driver, at(NORD));
    await good(d.order({ kind: 'offline' }));
    await good(d.order({ kind: 'online' }));
    await good(c.order({ kind: 'search', from: EST, to: ITALIE }));
    await good(c.order({ kind: 'request' }));
    await d.until(() => d.driver.requests.length, 'la demande');
    await good(d.order({ kind: 'take', requestId: d.driver.requests[0].id }));
    await c.until(() => c.client.ride?.state === 'approach', 'l’approche');
    const id = c.client.ride?.id as string;

    // Partage : le proche lit la course sans compte, avec ce qu'il doit savoir et rien de plus.
    const share = await c.call('safe.share', { id, name: 'Lina' });
    const page = `/v1/public/shares/${share.id}`;
    const seen = await http('GET', page);
    assert.equal(seen.who, 'Camille');
    assert.equal(seen.now.plate, 'AB-123-CD');
    assert.equal(JSON.stringify(seen).includes('06000000'), false, 'aucun numéro de téléphone');
    assert.equal(/price|clientPays|net"/.test(JSON.stringify(seen)), false, 'aucun prix');
    assert.equal((await c.call('safe.overview', {})).shares[0].seenAt, null);
    await http('POST', `${page}/seen`);
    assert.ok((await c.call('safe.overview', {})).shares[0].seenAt);
    // Un inconnu ne partage pas la course d'un autre.
    await assert.rejects(d.call('safe.unshare', { id: share.id }), { code: 'not_found' });

    // Alerte : enregistrée avec sa position, vue par le proche, absente de l'écran du chauffeur.
    await good(c.order({ kind: 'alarm', level: 'danger' }));
    const row = async () => (await app.pool.query('SELECT * FROM "alarm" WHERE "account_id" = $1', [camille.accountId])).rows[0];
    assert.equal((await row()).level, 'danger');
    assert.ok((await row()).place, 'la position accompagne l’alerte');
    assert.equal((await http('GET', page)).now.alarm.level, 'danger');
    await http('POST', `${page}/seen`);
    await c.until(() => c.client.alarm?.seen.length, 'la réponse du proche');
    assert.equal(c.client.alarm?.seen[0].name, 'Lina');
    assert.equal(d.raw.join('').includes('"danger"'), false, 'le chauffeur n’en sait rien');
    await good(c.order({ kind: 'calm', how: 'safe' }));
    assert.equal((await row()).closing, 'safe');

    // Coupé, le lien ne montre plus rien.
    await c.call('safe.unshare', { id: share.id });
    assert.equal((await fetch(base + page)).status, 404);

    await drive(d, d.driver.ride?.approach?.line as [number, number][], 'arrived');
    await good(c.order({ kind: 'aboard' }));
    await d.until(() => d.driver.ride?.state === 'onboard', 'la montée à bord');
    await drive(d, d.driver.ride?.route.line as [number, number][], 'door');
    await good(c.order({ kind: 'home' }));
    await d.until(() => d.driver.last?.state === 'done', 'la fin');

    // Le bilan annoncé sur l'écran est celui de la base, et ses points aussi.
    const print = await c.call('green.ride', { id });
    assert.equal(print.direct, 0);
    assert.equal(Math.round(print.direct + print.upstream), Math.round(c.client.last?.carbon?.total ?? -1));
    const wallet = await c.call('points.wallet', { side: 'client' });
    const told = c.client.last?.points.reduce((t, p) => t + p.points, 0) as number;
    assert.equal(
      wallet.history.filter((h) => h.rideId === id && h.kind !== 'mission').reduce((t, h) => t + h.points, 0),
      told,
    );
    await assert.rejects(c.call('points.wallet', { side: 'driver' }), { code: 'forbidden' });
    // Le pilotage et les mots de passe restent hors de ce lien, avec leurs propres limites.
    await assert.rejects(c.call('ops.incidents', {}), { code: 'not_found' });
    await assert.rejects(c.call('session.open', { email: 'a@b.fr', password: 'x', device: 'essai' }), { code: 'not_found' });
    // Une session fermée n'a plus accès à rien, même si la connexion est encore ouverte.
    await http('POST', '/v1/sessions/close', camille.token, {});
    await assert.rejects(c.call('points.wallet', { side: 'client' }), { code: 'auth_required' });
    c.close();
    d.close();
  });

  test('un dossier non vérifié ne prend pas la route', async () => {
    const paul = await newDriver('Paul', false);
    const d = await phone().hello(paul.token, driver, at(NORD));
    const reply = await d.order({ kind: 'online' });
    assert.equal(reply.ok, false);
    assert.match((reply as { reason: string }).reason, /dossier doit être vérifié/);
    d.close();
  });

  test('une session inconnue est refusée avec une phrase', async () => {
    const p = await phone().hello('x'.repeat(30), client);
    const bye = p.heard.find((m) => m.t === 'bye');
    assert.match(bye?.t === 'bye' ? bye.reason : '', /Reconnectez-vous/);
    await p.until(() => p.closed !== null, 'la fermeture');
  });

  test('une autre page ne peut pas ouvrir une connexion au nom de la personne', async () => {
    await assert.rejects(phone({ origin: 'https://ailleurs.example' }).open(), /refus 403/);
    await phone({ origin: 'http://localhost:9' }).open();
  });

  test('un message énorme, un flot de messages ou du bruit ferment la connexion', async () => {
    const big = phone();
    await big.open();
    big.ws.send('x'.repeat(10_000));
    await big.until(() => big.closed === 1009, 'la fermeture pour excès de taille');
    const noise = await phone().hello((await signup('Yann')).token, client, at(EST));
    for (let i = 0; i < 6; i++) noise.ws.send('pas un message');
    await noise.until(() => noise.closed === 1008, 'la fermeture pour bruit');
    const flood = await phone().hello((await signup('Zoé')).token, client, at(EST));
    for (let i = 0; i < 60; i++) flood.send({ t: 'position', at: at(EST) });
    await flood.until(() => flood.closed === 1008, 'la fermeture pour excès');
  });

  test('avant l’accord du chauffeur, le lieu exact du client ne circule pas', async () => {
    const [lea, omar] = [await signup('Léa'), await newDriver('Omar')];
    const d = await phone().hello(omar.token, driver, at(NORD));
    await good(d.order({ kind: 'online' }));
    d.send({ t: 'frame', tiles: [tileOf(EST)] });
    const c = await phone().hello(lea.token, client, at(EST));
    const exact = { label: 'Rue très précise', lat: 48.876_512, lon: 2.358_587 };
    await good(c.order({ kind: 'search', from: exact, to: ITALIE }));
    await good(c.order({ kind: 'request' }));
    await d.until(() => d.driver.requests.length, 'la demande');
    const counted = () => [...d.tiles.values()].some((t) => t.role === 'driver' && t.totals[2] === 1);
    await d.until(counted, 'la demande comptée dans son secteur');
    const seen = d.raw.join('');
    assert.equal(seen.includes('Rue très précise') || seen.includes('48.876512') || seen.includes('2.358587'), false);
    await good(c.order({ kind: 'cancel' }));
    c.close();
    d.close();
  });

  test('une course en cours survit au redémarrage du serveur', async () => {
    const [ines, karim] = [await signup('Inès'), await newDriver('Karim')];
    const d = await phone().hello(karim.token, driver, at(NORD));
    await good(d.order({ kind: 'online' }));
    const c = await phone().hello(ines.token, client, at(EST));
    await good(c.order({ kind: 'search', from: EST, to: ITALIE }));
    await good(c.order({ kind: 'request' }));
    await d.until(() => d.driver.requests.length, 'la demande');
    await good(d.order({ kind: 'take', requestId: d.driver.requests[0].id }));
    const id = d.driver.ride?.id;
    await app.close();
    await start();
    assert.equal(app.live.world.rides.size, 1);
    const [c2, d2] = [await phone().hello(ines.token, client, at(EST)), await phone().hello(karim.token, driver, at(NORD))];
    assert.equal(c2.client.ride?.id, id);
    await good(d2.order({ kind: 'here' }));
    await good(d2.order({ kind: 'start' }));
    await good(d2.order({ kind: 'finish' }));
    await good(c2.order({ kind: 'home' }));
    const { status } = (await app.pool.query('SELECT "status" FROM "ride" WHERE "id" = $1', [id])).rows[0];
    assert.equal(status, 'completed');
  });
});
