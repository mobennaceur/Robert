import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import type { AppError } from '../../core/api/errors.ts';
import { PARAMS } from '../../core/domain/params.ts';
import { addDays, fromLocal, nextSameHour } from '../../core/domain/time.ts';
import {
  acceptFile,
  advanceAsPeer,
  answerAsPeers,
  demo,
  fictionalDriver,
  nextSlot,
  simulatePosition,
} from '../../core/local/bench.ts';
import { type Clock, operator } from '../../core/local/device.ts';
import { answerLink, cardLink, finishRemote, openAnswer, openCard, openRequest, requestLink } from '../../core/local/links.ts';
import { MemoryStore } from '../../core/store/memory.ts';
import { World } from './world.ts';

const refuses = (code: string) => (e: unknown) => {
  assert.equal((e as AppError).code, code, (e as Error).stack);
  return true;
};
const WED = '2027-04-07';
const clockOf = (w: World): Clock => {
  const real = w.at;
  return { now: () => w.at, set: (at) => (w.at = at ?? real) };
};

describe('deux téléphones reliés par des liens', () => {
  const pair = async () => {
    const phoneA = new World(new MemoryStore());
    const phoneB = new World(new MemoryStore());
    const karim = await phoneB.driver('Karim');
    const claire = await phoneA.client('Claire');
    const card = await cardLink(phoneB.platform, karim.id);
    const opened = await openCard(phoneA.platform, card);
    const ride = await phoneA.book(claire, { date: WED, hour: 10, driverId: opened.driverId });
    return { phoneA, phoneB, karim, claire, card, ride };
  };

  test('carte, demande, acceptation, course faite : chaque téléphone tient ses comptes', async () => {
    const { phoneA, phoneB, karim, claire, card, ride } = await pair();
    assert.ok(card.length < 1_200, `carte de ${card.length} caractères`);
    assert.equal(ride.status, 'requested');
    const request = await requestLink(phoneA.platform, claire, ride.id);
    assert.ok(request.link.length < 1_400, `demande de ${request.link.length} caractères`);
    assert.match(request.phone ?? '', /^\+33/);

    await openRequest(phoneB.platform, karim.id, request.link);
    await openRequest(phoneB.platform, karim.id, request.link);
    const demands = await phoneB.call(karim.id, 'driver.proposals');
    assert.equal(demands.length, 1, 'ouvrir deux fois le même lien ne crée qu’une demande');
    assert.equal(demands[0].origin, 'own');
    assert.equal(demands[0].ride.price, ride.price);
    await phoneB.call(karim.id, 'proposals.accept', { id: demands[0].id });

    const answer = await answerLink(phoneB.platform, karim.id, ride.id);
    assert.ok(answer.accepted);
    assert.deepEqual(await openAnswer(phoneA.platform, answer.link), { rideId: ride.id, accepted: true });
    const seen = await phoneA.call(claire, 'rides.get', { id: ride.id });
    assert.equal(seen.status, 'confirmed');
    assert.equal(seen.driver?.plate, 'GH-123-JK');

    const done = await phoneB.drive(karim.id, ride.id);
    assert.equal(done.status, 'completed');
    assert.equal((await phoneB.call(karim.id, 'driver.clients')).length, 1);
    assert.equal((await phoneB.call(phoneB.operator, 'ops.overview')).checks.find((c) => c.id === 'rides')?.value, 1);

    await assert.rejects(finishRemote(phoneA.platform, claire, ride.id), refuses('wrong_state'));
    phoneA.goto(WED, 11);
    await finishRemote(phoneA.platform, claire, ride.id);
    assert.ok((await phoneA.call(claire, 'points.wallet', { side: 'client' })).points > 0);
  });

  test('refus : le client peut chercher un autre chauffeur', async () => {
    const { phoneA, phoneB, karim, claire, ride } = await pair();
    await openRequest(phoneB.platform, karim.id, (await requestLink(phoneA.platform, claire, ride.id)).link);
    await assert.rejects(answerLink(phoneB.platform, karim.id, ride.id), refuses('wrong_state'));
    const [p] = await phoneB.call(karim.id, 'driver.proposals');
    await phoneB.call(karim.id, 'proposals.decline', { id: p.id });
    // Le chauffeur garde la demande sous les yeux pour renvoyer sa réponse.
    assert.equal((await phoneB.call(karim.id, 'rides.get', { id: ride.id })).status, 'cancelled');
    const answer = await answerLink(phoneB.platform, karim.id, ride.id);
    assert.equal(answer.accepted, false);
    await openAnswer(phoneA.platform, answer.link);
    assert.equal((await phoneA.call(claire, 'rides.get', { id: ride.id })).status, 'unassigned');
  });

  test('une réponse forgée, une demande destinée à un autre et un lien coupé sont refusés', async () => {
    const { phoneA, phoneB, karim, claire, ride } = await pair();
    const { link } = await requestLink(phoneA.platform, claire, ride.id);
    const sonia = await phoneB.driver('Sonia');
    await assert.rejects(openRequest(phoneB.platform, sonia.id, link), refuses('forbidden'));
    await assert.rejects(openRequest(phoneB.platform, karim.id, link.slice(0, -9)), refuses('link_unreadable'));
    const { pack } = await import('../../core/domain/links.ts');
    const forged = await pack('answer', {
      v: 1,
      id: ride.id,
      token: 'devinedevinedevine',
      accepted: true,
      card: null,
      reason: null,
    });
    await assert.rejects(openAnswer(phoneA.platform, forged), refuses('not_found'));
    assert.equal((await phoneA.call(claire, 'rides.get', { id: ride.id })).status, 'requested');
  });

  test('le contenu d’un lien est contrôlé comme une requête extérieure', async () => {
    const { phoneA, phoneB, karim, claire, card, ride } = await pair();
    const { pack, unpack } = await import('../../core/domain/links.ts');
    const good = (await unpack(card))?.content as any[];
    for (const change of [
      (c: any[]) => (c[7] = 'javascript:alert(1)'),
      (c: any[]) => (c[6][0] = -500),
      (c: any[]) => (c[2] = '../../autre'),
      (c: any[]) => c.push('en trop'),
    ]) {
      const bad = structuredClone(good);
      change(bad);
      await assert.rejects(openCard(phoneA.platform, await pack('card', bad)), refuses('link_unreadable'));
    }
    const request = (await unpack((await requestLink(phoneA.platform, claire, ride.id)).link))?.content;
    for (const patch of [{ price: -1 }, { price: 1.5 }, { status: 'completed' }, { pickupAt: 'demain' }])
      await assert.rejects(
        openRequest(phoneB.platform, karim.id, await pack('request', { ...request, ride: { ...request.ride, ...patch } })),
        refuses('link_unreadable'),
      );
  });
});

describe('banc d’essai', () => {
  test('le parcours fictif passe par les opérations normales et reste hors des mesures', async () => {
    // Joué à plusieurs heures et plusieurs jours : l'essai doit fonctionner quel que soit le moment.
    for (const [date, hour] of [
      ['2027-04-06', 9],
      ['2027-04-11', 14],
      ['2027-10-31', 23],
      ['2027-12-24', 3],
    ] as const) {
      const w = new World(new MemoryStore(), fromLocal(date, hour * 60 + 7));
      const seen: number[] = [];
      const roles = await demo(w.platform, clockOf(w), (n) => seen.push(n));
      assert.equal(seen.length, 15);
      const [claire, karim, hotel] = roles;
      const trips = await w.call(claire.id, 'rides.list');
      assert.equal(trips.filter((r) => r.status === 'completed').length, 5);
      assert.equal(trips.filter((r) => r.status === 'confirmed').length, 1, `${date} ${hour} h`);
      assert.equal((await w.call(karim.id, 'driver.proposals')).length, 1);
      assert.ok((await w.call(claire.id, 'points.wallet', { side: 'client' })).points > 80);
      assert.equal((await w.call(hotel.id, 'rides.list')).length, 3);
      // Le bilan de l'entreprise a de quoi parler : des trajets électriques et un trajet hybride, qui pèse le plus.
      const book = await w.call(hotel.id, 'green.report', { from: addDays(date, -40), to: date });
      assert.deepEqual([book.total.rides, book.electric.rides, book.byEnergy[0].key], [3, 1, 'hybrid']);
      const home = await w.call('operator', 'ops.overview');
      assert.ok(home.pilot.excluded >= 12);
      for (const c of home.checks) assert.equal(c.value, 0, `${c.id} doit ignorer les données fictives`);
    }
  });

  test('à toute heure du jour, le trajet habituel de Claire arrive bien chez Karim', async () => {
    for (let hour = 0; hour < 24; hour++) {
      const w = new World(new MemoryStore(), fromLocal('2027-04-06', hour * 60 + 12));
      const [claire, karim] = await demo(w.platform, clockOf(w));
      const [usual] = await w.call(claire.id, 'suggestions.list');
      const pickupAt = nextSameHour(w.at, usual.hour, PARAMS.booking.minNoticeMin + 5);
      const quote = await w.call(claire.id, 'quotes.create', { from: usual.from, to: usual.to, pickupAt, driverId: karim.id });
      const ride = await w.call(claire.id, 'rides.create', {
        quoteId: quote.id,
        options: { passengers: 1, bags: 0, electric: false },
        payMethod: 'onboard',
        relayAllowed: true,
      });
      const demands = await w.call(karim.id, 'driver.proposals');
      assert.ok(
        demands.some((d) => d.ride.id === ride.id),
        `${hour} h : la demande n’arrive pas chez Karim`,
      );
    }
  });

  test('les confrères fictifs répondent, avancent et se déplacent', async () => {
    const w = new World(new MemoryStore());
    await operator(w.platform);
    await fictionalDriver(w.platform);
    const claire = await w.client();
    const ride = await w.book(claire, { date: WED, hour: 10 });
    assert.equal(await answerAsPeers(w.platform, true), 1);
    w.goto(WED, 9, 40);
    assert.equal(await advanceAsPeer(w.platform, ride.id), 'approaching');
    await simulatePosition(w.platform, ride.id, 0.5);
    const half = await w.call(claire, 'rides.get', { id: ride.id });
    assert.ok(half.position && half.position.lat > 48.83 && half.position.lat < 48.85);
    w.goto(WED, 10);
    assert.equal(await advanceAsPeer(w.platform, ride.id), 'arrived');
    assert.equal(await advanceAsPeer(w.platform, ride.id), 'onboard');
    assert.equal(await advanceAsPeer(w.platform, ride.id), 'completed');
    await assert.rejects(advanceAsPeer(w.platform, ride.id), refuses('wrong_state'));
  });

  test('un dossier réel peut être accepté pour l’essai, sans effacer ce qui est saisi', async () => {
    const w = new World(new MemoryStore());
    const karim = await w.driver('Karim', { verified: false });
    await acceptFile(w.platform, karim.id);
    const { driver, vehicle } = await w.call(karim.id, 'driver.get');
    assert.equal(driver.status, 'verified');
    assert.equal(driver.legalName, 'Karim Transport');
    assert.equal(vehicle?.plate, 'GH-123-JK');
  });

  test('le prochain départ proposé reste dans la journée et respecte le préavis', () => {
    for (let h = 0; h < 24; h++) {
      const now = fromLocal('2027-04-06', h * 60 + 13);
      const at = nextSlot(now, 180);
      assert.ok(Date.parse(at) - Date.parse(now) >= 120 * 60_000, `${h} h`);
    }
  });
});
