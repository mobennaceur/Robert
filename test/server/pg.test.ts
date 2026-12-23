import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { Duplicate } from '../../core/store/store.ts';
import { PgStore } from '../../server/pg-store.ts';
import { scenarios } from '../core/scenarios.ts';
import { World } from '../core/world.ts';
import { freshPool, skip } from './database.ts';

describe('parcours sur PostgreSQL', { skip }, () => scenarios(async () => new PgStore(await freshPool())));

test('une contrainte d’unicité remonte sous la même forme que dans le magasin en mémoire', { skip }, async () => {
  const store = new PgStore(await freshPool());
  await store.tx((tx) => tx.insert('setting', { id: 'a', value: { b: [1, null, 'é'] } }));
  assert.deepEqual(await store.tx((tx) => tx.get('setting', 'a')), { id: 'a', value: { b: [1, null, 'é'] } });
  await assert.rejects(
    store.tx((tx) => tx.insert('setting', { id: 'a', value: 1 })),
    Duplicate,
  );
  await assert.rejects(
    store.tx((tx) => tx.find('setting', { inconnue: 1 } as never)),
    /colonne inconnue/,
  );
});

test('douze clients demandent la même heure au même chauffeur : une seule course est confirmée', { skip }, async () => {
  const w = new World(new PgStore(await freshPool()));
  const karim = await w.driver('Karim');
  const clients = await Promise.all(Array.from({ length: 12 }, (_, i) => w.client(`Client${i}`, { invitedBy: karim.slug })));
  await Promise.all(clients.map((c) => w.book(c, { date: '2027-04-07', hour: 10, driverId: karim.id }, { relayAllowed: false })));
  const demands = await w.call(karim.id, 'driver.proposals');
  assert.equal(demands.length, 12);
  const results = await Promise.allSettled(demands.map((d) => w.call(karim.id, 'proposals.accept', { id: d.id })));
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  for (const r of results) if (r.status === 'rejected') assert.equal(r.reason.code, 'driver_unavailable', r.reason.stack);
});

test('deux clôtures simultanées reçoivent deux numéros de facture qui se suivent', { skip }, async () => {
  const w = new World(new PgStore(await freshPool()));
  const karim = await w.driver('Karim');
  const claire = await w.client('Claire', { invitedBy: karim.slug });
  const rides = [];
  for (const hour of [9, 14]) {
    const ride = await w.book(claire, { date: '2027-04-07', hour, driverId: karim.id });
    await w.accept(karim.id);
    rides.push(ride);
  }
  w.goto('2027-04-07', 14, 5);
  for (const r of rides)
    for (const to of ['approaching', 'arrived', 'onboard'] as const) await w.call(karim.id, 'driver.advance', { id: r.id, to });
  await Promise.all(
    rides.map((r) => w.call(karim.id, 'driver.complete', { id: r.id, method: 'card', paid: true, waiveWaiting: true })),
  );
  const invoices = await w.call(karim.id, 'driver.invoices', { year: 2027 });
  assert.deepEqual(invoices.map((i) => i.number).sort(), ['F2027-0001', 'F2027-0002']);
});
