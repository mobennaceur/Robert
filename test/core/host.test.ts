import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cadenceOf, worthSending } from '../../core/live/cadence.ts';
import { readMessage } from '../../core/live/check.ts';
import { tileOf } from '../../core/live/grid.ts';
import { Host, type HostOptions } from '../../core/live/host.ts';
import { type Me, type Order, PROTOCOL, type Profile, type ToPhone } from '../../core/live/protocol.ts';
import { World } from '../../core/live/world.ts';

const NORD = { label: 'Gare du Nord', lat: 48.8809, lon: 2.3553 };
const ITALIE = { label: 'Place d’Italie', lat: 48.8313, lon: 2.3556 };
const car = { model: 'Mégane', color: 'bleue', plate: 'GK-482-RB', electric: true, seats: 4 };
const nadia: Profile = { role: 'driver', name: 'Nadia', car };
const camille: Profile = { role: 'client', name: 'Camille' };

function phone(host: Host, session: string, profile: Profile) {
  const got: ToPhone[] = [];
  const wire = host.connect({ send: (m) => got.push(m) });
  let n = 0;
  return {
    got,
    wire,
    hello: () =>
      wire.receive({ t: 'hello', v: PROTOCOL, session: `session-${session}-0123456789`, profile, at: [NORD.lon, NORD.lat] }),
    order: async (order: Order, name = `n${++n}`) => {
      await wire.receive({ t: 'order', n: name, order });
      return (got.filter((m) => m.t === 'reply').at(-1) as Extract<ToPhone, { t: 'reply' }>).reply;
    },
    get me() {
      return (got.filter((m) => m.t === 'me').at(-1) as Extract<ToPhone, { t: 'me' }>)?.me as Me;
    },
  };
}
const open = (options: HostOptions = {}) => {
  let now = Date.parse('2026-12-23T18:00:00Z');
  const host = new Host(new World({ realm: 'real', display: 'network' }), { now: () => now, ...options });
  return {
    host,
    pass: async (s: number) => {
      for (let i = 0; i < s; i++) {
        now += 1000;
        await host.beat();
      }
    },
  };
};

test('deux téléphones se trouvent, avec des états identiques de chaque côté', async () => {
  const { host } = open();
  const a = phone(host, 'camille', camille);
  const b = phone(host, 'nadia', nadia);
  await a.hello();
  await b.hello();
  assert.deepEqual(await b.order({ kind: 'online' }), { ok: true });
  await a.order({ kind: 'search', from: NORD, to: ITALIE });
  assert.equal(a.me.role === 'client' && a.me.search?.proposals[0].name, 'Nadia');
  const driverId = a.me.role === 'client' ? a.me.search?.proposals[0].driverId : '';
  await a.order({ kind: 'request', driverId });
  const requestId = b.me.role === 'driver' ? b.me.requests[0].id : '';
  await b.order({ kind: 'take', requestId });
  assert.equal(a.me.role === 'client' && a.me.ride?.id, b.me.role === 'driver' && b.me.ride?.id);
});

test('un ordre répété après une coupure n’est exécuté qu’une fois', async () => {
  const { host } = open();
  const a = phone(host, 'camille', camille);
  await a.hello();
  await a.order({ kind: 'search', from: NORD, to: ITALIE });
  assert.deepEqual(await a.order({ kind: 'request' }, 'meme'), { ok: true });
  assert.deepEqual(await a.order({ kind: 'request' }, 'meme'), { ok: true });
  assert.equal((await a.order({ kind: 'request' }, 'autre')).ok, false);
});

test('une reconnexion retrouve la même personne et sa course', async () => {
  const { host, pass } = open();
  const a = phone(host, 'camille', camille);
  const b = phone(host, 'nadia', nadia);
  await a.hello();
  await b.hello();
  await b.order({ kind: 'online' });
  await a.order({ kind: 'search', from: NORD, to: ITALIE });
  await a.order({ kind: 'request' });
  await b.order({ kind: 'take', requestId: (b.me as Extract<Me, { role: 'driver' }>).requests[0].id });
  a.wire.close();
  await pass(150);
  const again = phone(host, 'camille', camille);
  await again.hello();
  assert.equal((again.me as Extract<Me, { role: 'client' }>).ride?.other.name, 'Nadia');
});

test('les étapes d’une course sont enregistrées avant d’être annoncées', async () => {
  const log: string[] = [];
  const { host } = open({
    save: async (steps) => {
      await new Promise((ok) => setTimeout(ok, 15));
      log.push(...steps.map((s) => `enregistré ${s.state}`));
    },
  });
  const a = phone(host, 'camille', camille);
  const b = phone(host, 'nadia', nadia);
  await a.hello();
  await b.hello();
  await b.order({ kind: 'online' });
  await a.order({ kind: 'search', from: NORD, to: ITALIE });
  await a.order({ kind: 'request' });
  const before = a.got.length;
  const wait = b.order({ kind: 'take', requestId: (b.me as Extract<Me, { role: 'driver' }>).requests[0].id });
  await new Promise((ok) => setTimeout(ok, 3));
  assert.equal(a.got.length, before, 'rien n’est annoncé avant l’enregistrement');
  await wait;
  assert.deepEqual(log, ['enregistré approach']);
  assert.ok(a.got.length > before);
});

test('la ville est envoyée une fois, puis seulement quand elle change', async () => {
  const { host, pass } = open();
  const b = phone(host, 'nadia', nadia);
  await b.hello();
  await b.wire.receive({ t: 'frame', tiles: [tileOf(NORD)] });
  const cities = () => b.got.filter((m) => m.t === 'city').length;
  assert.equal(cities(), 1);
  await pass(5);
  assert.equal(cities(), 1);
  const a = phone(host, 'camille', camille);
  await a.hello();
  await pass(1);
  assert.equal(cities(), 2);
});

test('un message mal formé est refusé à l’entrée', () => {
  const good = { t: 'hello', v: PROTOCOL, session: 'a'.repeat(20), profile: camille };
  assert.ok(readMessage(JSON.stringify(good)));
  for (const bad of [
    'pas du json',
    '[]',
    '{}',
    JSON.stringify({ ...good, session: 'court' }),
    JSON.stringify({ ...good, profile: { role: 'client', name: 'x'.repeat(90) } }),
    JSON.stringify({ ...good, profile: { role: 'driver', name: 'Nadia' } }),
    JSON.stringify({ t: 'position', at: [120, 48] }),
    JSON.stringify({ t: 'position', at: ['2.3', 48] }),
    JSON.stringify({ t: 'frame', tiles: Array(13).fill('1/1') }),
    JSON.stringify({ t: 'order', n: 'x', order: { kind: 'supprimer' } }),
    JSON.stringify({ t: 'order', n: 'x', order: { kind: 'take', requestId: '../../' } }),
    JSON.stringify({ t: 'order', n: 'x', order: { kind: 'openReturn', to: ITALIE, discount: 4, maxDetourMin: 5 } }),
  ])
    assert.equal(readMessage(bad), null, bad.slice(0, 60));
  const taxi = readMessage(JSON.stringify({ ...good, profile: { ...nadia, taxi: true } }));
  assert.equal(taxi?.t === 'hello' && 'taxi' in taxi.profile, false, 'un téléphone ne se déclare pas taxi');
  const odd = readMessage(JSON.stringify({ ...good, profile: { role: 'client', name: 'Cam\u202eille\n' } }));
  assert.equal(odd?.t === 'hello' && odd.profile.name, 'Camille');
});

test('la localisation suit la situation, et se tait hors service', () => {
  const driver = (state: string) => cadenceOf({ role: 'driver', state } as unknown as Me);
  assert.equal(driver('off').everyS, 0);
  assert.ok(driver('approach').precise && driver('approach').everyS < driver('free').everyS);
  assert.equal(worthSending(driver('approach'), 2, 12), true);
  assert.equal(worthSending(driver('approach'), 2, 1), false);
  assert.equal(worthSending(driver('approach'), 20, 0), true);
  assert.equal(worthSending(driver('free'), 5, 500), false);
  assert.equal(worthSending(driver('off'), 500, 5000), false);
  // À bord, le téléphone du passager économise sa batterie tant que celui du chauffeur parle, puis le remplace.
  const aboard = (car: object | null) =>
    cadenceOf({ role: 'client', state: 'ride', ride: { state: 'onboard', car } } as unknown as Me);
  assert.equal(aboard({ by: 'driver', ageS: 3 }).precise, false);
  assert.ok(aboard({ by: 'driver', ageS: 14 }).precise && aboard({ by: 'client', ageS: 1 }).everyS <= 4 && aboard(null).precise);
});
