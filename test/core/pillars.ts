import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AppError } from '../../core/api/errors.ts';
import { recordShift } from '../../core/api/operations/life.ts';
import { iso, ms } from '../../core/domain/time.ts';
import type { DriveEvent } from '../../core/drive/events.ts';
import { FACTORS, REFERENCE } from '../../core/green/factors.ts';
import { programme } from '../../core/rewards/cost.ts';
import { EARN, earn, total } from '../../core/rewards/rules.ts';
import type { Store } from '../../core/store/store.ts';
import { World } from './world.ts';

const refuses = (code: string) => (e: unknown) => {
  assert.equal((e as AppError).code, code, (e as Error).stack);
  return true;
};
const WED = '2027-04-07';

/** Conduite reçue d'un téléphone : une distance, et des freinages marqués. */
const drive = (w: World, km: number, brakes = 0, rideId?: string) => {
  const end = ms(w.at);
  const seconds = Math.round((km / 24) * 3600);
  const events: (Omit<DriveEvent, 'status'> & { status: 'counted' })[] = Array.from({ length: brakes }, (_, i) => ({
    kind: 'brake',
    t: end - seconds * 1000 + i * 200_000,
    lon: 2.35123456,
    lat: 48.85123456,
    peak: 3.6,
    seconds: 2,
    weight: 1,
    from: 42,
    limit: 50,
    sure: true,
    status: 'counted',
  }));
  return {
    rideId,
    startedAt: iso(end - seconds * 1000 - 60_000),
    endedAt: iso(end),
    exposure: { meters: km * 1000, movingS: seconds, knownS: seconds, surge: km * 1000 * 0.14, touches: 1, trips: 1 },
    events,
  };
};

/** Parcours des cinq piliers. Joués à l'identique en mémoire et sur PostgreSQL. */
export function pillars(makeStore: () => Promise<Store>) {
  const world = async () => new World(await makeStore());

  test('écologie : chaque course fige son bilan, et le tableau de bord additionne ces bilans', async () => {
    const w = await world();
    const karim = await w.driver('Karim');
    const claire = await w.client('Claire', { invitedBy: karim.slug });
    await w.call(karim.id, 'green.vehicle', { fuel: 'electricity', per100: 15 });
    const ride = await w.book(claire, { date: WED, hour: 10, driverId: karim.id });
    await w.accept(karim.id);
    const done = await w.drive(karim.id, ride.id);
    const c = await w.call(claire, 'green.ride', { id: ride.id });
    // Consommation homologuée de 15 kWh, majorée de 20 %, à 48 g par kWh produit : 8,64 g par kilomètre roulé.
    const km = (c.paidM + c.emptyM) / 1000;
    assert.equal(c.basis, 'homologated');
    assert.equal(c.direct, 0);
    assert.ok(Math.abs(c.total - 0.15 * 1.2 * FACTORS.electricity.upstream * 1000 * km) < 2, `${c.total} g`);
    assert.ok(Math.abs(c.reference - (REFERENCE.per100 / 100) * 2.79 * 1000 * km) < 2, `${c.reference} g`);
    assert.equal(c.avoided, c.reference - c.total);
    assert.deepEqual(done.carbon?.total, c.total);

    const board = await w.call(karim.id, 'green.driver', {});
    assert.equal(board.month.total, c.total);
    assert.equal(board.total.avoided, c.avoided);
    assert.equal(board.standing.level, 'starter', 'quelques kilomètres ne donnent pas un niveau');
    assert.equal(board.checked, false);
    // Changer la consommation ne réécrit pas le passé.
    await w.call(karim.id, 'green.vehicle', { fuel: 'electricity', per100: 30 });
    assert.equal((await w.call(claire, 'green.ride', { id: ride.id })).total, c.total);
    await assert.rejects(w.call(karim.id, 'green.vehicle', { fuel: 'diesel', per100: 5 }), refuses('invalid'));
    await assert.rejects(w.call(await w.client('Paul'), 'green.ride', { id: ride.id }), refuses('not_found'));
  });

  test('écologie : un niveau demande assez de kilomètres et un contrôle de la carte grise', async () => {
    const w = await world();
    const karim = await w.driver('Karim');
    const claire = await w.client('Claire', { invitedBy: karim.slug });
    for (let i = 0; i < 2; i++) {
      const ride = await w.book(claire, { date: WED, hour: 9 + 4 * i, driverId: karim.id });
      await w.accept(karim.id);
      await w.drive(karim.id, ride.id);
    }
    // Deux courses ne font pas trois cents kilomètres : elles sont allongées en base pour atteindre le seuil.
    await w.store.tx(async (tx) => {
      for (const r of await tx.find('ride', { driverId: karim.id }))
        await tx.update('ride', r.id, { carbon: { ...r.carbon, paidM: 600_000, emptyM: 100_000, total: 6_000, direct: 0 } });
    });
    assert.equal((await w.call(karim.id, 'green.driver', {})).standing.level, 'starter');
    const { standing } = await w.call(w.operator, 'ops.vehicle', { id: karim.id });
    assert.equal(standing.green, 'elite');
    await w.call(karim.id, 'driver.vehicle', {
      make: 'Skoda',
      model: 'Superb',
      color: 'Noire',
      plate: 'AB-123-CD',
      energy: 'thermal',
      seats: 4,
      bags: 3,
    });
    assert.equal((await w.call(karim.id, 'green.driver', {})).checked, false, 'une autre voiture se contrôle à nouveau');
  });

  test('écologie : une entreprise suit ses voyageurs et exporte son bilan', async () => {
    const w = await world();
    const karim = await w.driver('Karim', { energy: 'thermal' });
    const hotel = await w.client('Accueil', { kind: 'company', company: 'Hôtel des Rives', siren: '732829320' });
    await w.call(w.operator, 'ops.company', { id: hotel, accept: true });
    const ride = await w.book(hotel, { date: WED, hour: 10 }, { passengerName: 'M. Tanaka', passengerPhone: '+81312345678' });
    await w.accept(karim.id);
    await w.drive(karim.id, ride.id, { paid: false });
    const r = await w.call(hotel, 'green.report', { from: '2027-04-01', to: '2027-04-30' });
    assert.equal(r.total.rides, 1);
    assert.equal(r.byTraveller[0].key, 'M. Tanaka');
    // Le levier de l'entreprise : la même course en voiture électrique, avec les mêmes kilomètres à vide.
    assert.equal(r.electric.rides, 1);
    assert.ok(r.electric.saved > 0.8 * r.total.total && r.electric.saved < r.total.total);
    assert.ok(r.total.direct > 0);
    assert.match(r.csv, /M\. Tanaka/);
    assert.match(r.csv, /Arrêté du 10 avril 2012/);
    assert.equal((await w.call(hotel, 'green.report', { from: '2027-05-01', to: '2027-05-31' })).total.rides, 0);
    const all = await w.call(w.operator, 'ops.green', { from: '2027-04-01', to: '2027-04-30' });
    assert.equal(all.byDriver[0].key, karim.id);
    assert.equal(all.byEnergy[0].key, 'thermal');
  });

  test('conduite : le score arrive sans tracé, se conteste, et la réponse d’une personne tranche', async () => {
    const w = await world();
    const karim = await w.driver('Karim');
    await w.call(karim.id, 'drive.record', drive(w, 60, 6));
    const first = await w.call(karim.id, 'drive.score');
    assert.ok(first.score.provisional, 'soixante kilomètres ne suffisent pas');
    w.wait(600);
    await w.call(karim.id, 'drive.record', drive(w, 100, 10));
    const before = await w.call(karim.id, 'drive.score');
    assert.equal(before.score.provisional, false);
    assert.equal(before.events.length, 16);
    assert.equal(before.events[0].lat, 48.8512, 'la position est arrondie à la rue');

    const [e] = before.events;
    await w.call(karim.id, 'drive.contest', { id: e.id, reason: 'danger', text: 'Un enfant a traversé.' });
    const after = await w.call(karim.id, 'drive.score');
    assert.ok(after.score.parts[1].points > before.score.parts[1].points, 'contesté, il ne compte plus');
    await assert.rejects(w.call(karim.id, 'drive.contest', { id: e.id, reason: 'gps' }), refuses('wrong_state'));
    const [asked] = await w.call(w.operator, 'ops.contests');
    assert.equal(asked.id, e.id);
    await w.call(w.operator, 'ops.contest', { id: e.id, keep: true, answer: 'La vitesse était trop élevée avant le freinage.' });
    const last = await w.call(karim.id, 'drive.score');
    assert.equal(last.score.value, before.score.value);
    assert.equal(last.events.find((x) => x.id === e.id)?.status, 'kept');

    // Une conduite impossible est refusée : cent kilomètres en dix minutes.
    const wrong = drive(w, 100);
    await assert.rejects(
      w.call(karim.id, 'drive.record', {
        ...wrong,
        startedAt: iso(ms(w.at) - 600_000),
        exposure: { ...wrong.exposure, movingS: 600 },
      }),
      refuses('invalid'),
    );
    const sonia = await w.driver('Sonia');
    await assert.rejects(w.call(sonia.id, 'drive.contest', { id: e.id, reason: 'gps' }), refuses('not_found'));
  });

  test('protection : partage d’une course, retour du proche, puis fin du lien', async () => {
    const w = await world();
    const karim = await w.driver('Karim');
    const claire = await w.client('Claire', { invitedBy: karim.slug });
    const ride = await w.book(claire, { date: WED, hour: 10, driverId: karim.id });
    await assert.rejects(w.call(claire, 'safe.share', { id: ride.id, name: 'Sofia' }), refuses('wrong_state'));
    await w.accept(karim.id);
    const share = await w.call(claire, 'safe.share', { id: ride.id, name: 'Sofia' });
    assert.ok(share.id.length >= 40);
    const seen = await w.call(null, 'safe.seen', { id: share.id });
    assert.equal(seen.name, 'Sofia');
    assert.ok((await w.call(claire, 'safe.overview')).shares[0].seenAt);
    await assert.rejects(w.call(await w.client('Paul'), 'safe.unshare', { id: share.id }), refuses('not_found'));
    await w.call(claire, 'safe.unshare', { id: share.id });
    await assert.rejects(w.call(null, 'safe.seen', { id: share.id }), refuses('not_found'));
    const again = await w.call(claire, 'safe.share', { id: ride.id, name: 'Paul' });
    await w.drive(karim.id, ride.id);
    w.wait(31);
    await assert.rejects(
      w.call(null, 'safe.seen', { id: again.id }),
      refuses('not_found'),
      'éteint trente minutes après l’arrivée',
    );
  });

  test('protection : un incident joint la course, sépare les personnes et garde chaque étape', async () => {
    const w = await world();
    const karim = await w.driver('Karim');
    const claire = await w.client('Claire', { invitedBy: karim.slug });
    const ride = await w.book(claire, { date: WED, hour: 10, driverId: karim.id });
    await w.accept(karim.id);
    await w.drive(karim.id, ride.id);
    await assert.rejects(
      w.call(claire, 'incidents.create', { category: 'aggressive', rideId: ride.id, text: 'Essai' }),
      refuses('invalid'),
      'une catégorie de chauffeur',
    );
    const file = await w.call(claire, 'incidents.create', {
      category: 'behaviour',
      rideId: ride.id,
      text: 'Propos déplacés pendant le trajet.',
    });
    assert.equal(file.status, 'received');
    assert.equal((file.context as { car: { plate: string } }).car.plate, 'GH-123-JK');
    assert.ok(file.steps.length > 1);
    const pairs = await w.store.tx((tx) => tx.find('apart', { clientId: claire }), 'read');
    assert.deepEqual(
      pairs.map((p) => p.id),
      [`${claire}|${karim.id}`],
    );

    await w.call(claire, 'incidents.add', {
      id: file.id,
      text: 'Voici une capture.',
      proof: { name: 'capture.png', content: 'data:image/png;base64,AAAA' },
    });
    await assert.rejects(
      w.call(karim.id, 'incidents.add', { id: file.id, text: 'Je lis ?' }),
      refuses('not_found'),
      'l’autre personne ne voit rien',
    );
    w.wait(5);
    const [first] = await w.call(w.operator, 'ops.incidents');
    assert.equal(first.proofs.length, 1);
    await assert.rejects(
      w.call(w.operator, 'ops.incident', { id: file.id, status: 'waiting', text: '…' }),
      refuses('wrong_state'),
    );
    await w.call(w.operator, 'ops.incident', { id: file.id, status: 'review', text: 'Nous appelons le chauffeur.' });
    w.wait(5);
    await w.call(w.operator, 'ops.incident', { id: file.id, status: 'closed', text: 'Rappel des règles fait au chauffeur.' });
    const [mine] = (await w.call(claire, 'safe.overview')).incidents;
    assert.equal(mine.outcome, 'Rappel des règles fait au chauffeur.');
    assert.deepEqual(
      mine.notes.map((n) => n.kind),
      ['message', 'review', 'closed'],
    );
    // Un an après, les pièces partent ; le dossier reste, puis disparaît à son tour.
    w.goto('2028-05-01', 10);
    await w.tick();
    assert.equal((await w.call(claire, 'safe.overview')).incidents[0].proofs.length, 0);
    w.goto('2030-05-02', 10);
    await w.tick();
    assert.equal((await w.call(claire, 'safe.overview')).incidents.length, 0);
  });

  test('quotidien : la rentabilité vient des dépenses du chauffeur, et dit ce qui manque', async () => {
    const w = await world();
    const karim = await w.driver('Karim');
    const claire = await w.client('Claire', { invitedBy: karim.slug });
    const ride = await w.book(claire, { date: WED, hour: 10, driverId: karim.id });
    await w.accept(karim.id);
    const done = await w.drive(karim.id, ride.id);
    const period = { from: WED, to: WED };
    const bare = await w.call(karim.id, 'life.overview', period);
    assert.deepEqual(bare.costs.missing, ['energy', 'care', 'insurance', 'car', 'social']);
    assert.equal(bare.profit.net, done.split.driverNet + done.waitingFee, 'sans dépense notée, seul le net est connu');

    await w.call(karim.id, 'life.expense', { kind: 'energy', amount: 1_000, on: '2027-04-06', quantity: 50, odometer: 40_000 });
    await w.call(karim.id, 'life.expense', { kind: 'insurance', amount: 30_400, on: '2027-04-01', every: true });
    await w.call(karim.id, 'life.settings', { socialRate: 0.2 });
    await w.store.tx((tx) =>
      tx.insert('shift', {
        id: 'x1',
        driverId: karim.id,
        startedAt: iso(ms(w.at) - 4 * 3_600_000),
        endedAt: w.at,
        onlineS: 14_400,
        paidM: 60_000,
        emptyM: 40_000,
        rides: 1,
        longestS: 5_400,
      }),
    );
    const full = await w.call(karim.id, 'life.overview', period);
    // Vingt centimes le kWh, consommation par catégorie, sur cent kilomètres.
    assert.equal(full.profit.energy, Math.round((100 * 20 * full.costs.per100) / 100));
    assert.equal(full.profit.fixed, 1_000, 'un jour d’assurance');
    assert.equal(full.profit.social, Math.round(full.profit.income * 0.2));
    assert.equal(
      full.profit.net,
      full.profit.income - full.profit.fees - full.profit.energy - full.profit.fixed - full.profit.social,
    );
    assert.equal(full.profit.perHour, Math.round(full.profit.net / 4));
    assert.ok((full.profit.emptyCost ?? 0) > 0 && (full.profit.floorKm ?? 0) > 0);
    await assert.rejects(
      w.call(karim.id, 'life.expense', { kind: 'cleaning', amount: 900, on: '2027-05-01' }),
      refuses('invalid'),
    );
    const { list } = await w.call(karim.id, 'life.expenses');
    await w.call(karim.id, 'life.expenseRemove', { id: list[0].id });
    assert.equal((await w.call(karim.id, 'life.expenses')).list.length, 1);
  });

  test('quotidien : les relevés d’autres plateformes entrent dans le résultat, et chacune se compare à coûts égaux', async () => {
    const w = await world();
    const karim = await w.driver('Karim');
    const claire = await w.client('Claire', { invitedBy: karim.slug });
    const ride = await w.book(claire, { date: WED, hour: 10, driverId: karim.id });
    await w.accept(karim.id);
    const done = await w.drive(karim.id, ride.id);
    await w.store.tx((tx) =>
      tx.insert('shift', {
        id: 'x1',
        driverId: karim.id,
        startedAt: iso(ms(w.at) - 4 * 3_600_000),
        endedAt: w.at,
        onlineS: 14_400,
        paidM: 30_000,
        emptyM: 10_000,
        rides: 1,
        longestS: 5_400,
      }),
    );
    await w.call(karim.id, 'life.settings', { socialRate: 0.2 });
    await w.call(karim.id, 'life.expense', { kind: 'energy', amount: 1_000, on: WED, quantity: 50 });
    const period = { from: WED, to: WED };
    const alone = await w.call(karim.id, 'life.overview', period);
    assert.equal(alone.platforms.length, 1);
    assert.deepEqual(alone.cap, { used: 0, max: 24_900 });
    // Un relevé de deux jours : la moitié tombe dans la période regardée.
    const week = {
      from: '2027-04-06',
      to: WED,
      fares: 40_000,
      fees: 10_000,
      onlineS: 57_600,
      meters: 400_000,
      rides: 20,
    };
    const added = await w.call(karim.id, 'life.elsewhereAdd', { platform: ' Plateforme A ', ...week });
    const all = await w.call(karim.id, 'life.overview', period);
    assert.equal(all.activity.fares, alone.activity.fares + 20_000);
    assert.equal(all.activity.onlineS, alone.activity.onlineS + 28_800);
    const km = (m: number) => (m / 1000) * all.costs.perKm;
    const there = all.platforms.find((p) => !p.mine);
    assert.equal(there?.name, 'Plateforme A');
    assert.equal(there?.taken, 0.25);
    // Vingt mille encaissés, un quart prélevé, deux cents kilomètres, un cinquième de cotisations, en huit heures.
    assert.ok(Math.abs((there?.perHour ?? 0) - (20_000 - 5_000 - km(200_000) - 4_000) / 8) < 3);
    const here = all.platforms.find((p) => p.mine);
    const gained = done.split.driverNet + done.waitingFee;
    assert.ok(Math.abs((here?.perHour ?? 0) - (gained - km(40_000) - (ride.price + done.waitingFee) * 0.2) / 4) < 3);
    assert.equal(all.profit.floorKm, alone.profit.floorKm, 'le prix plancher d’ici ne paie pas les kilomètres d’ailleurs');
    assert.deepEqual(all.turnover, { since: '2027-04-01', amount: ride.price + done.waitingFee + 40_000 });
    // Un relevé impossible n'entre pas, et chacun ne voit que les siens.
    for (const wrong of [{ fees: 50_000 }, { to: '2027-04-30' }, { from: '2027-02-01' }, { onlineS: 200_000 }])
      await assert.rejects(w.call(karim.id, 'life.elsewhereAdd', { platform: 'B', ...week, ...wrong }), refuses('invalid'));
    const sonia = await w.driver('Sonia');
    assert.equal((await w.call(sonia.id, 'life.elsewhere')).length, 0);
    await assert.rejects(w.call(sonia.id, 'life.elsewhereRemove', { id: added.id }), refuses('not_found'));
    await w.call(karim.id, 'life.elsewhereRemove', { id: added.id });
    assert.equal((await w.call(karim.id, 'life.elsewhere')).length, 0);
  });

  test('quotidien : un entretien et une déclaration sont rappelés une fois, deux semaines avant', async () => {
    const w = await world();
    const karim = await w.driver('Karim');
    const due = async () =>
      (await w.store.tx((tx) => tx.find('notice', { accountId: karim.id, kind: 'due' })))
        .map((n) => `${n.data.label}, ${n.data.inDays} jours`)
        .sort();
    await w.store.tx((tx) => tx.update('driver', karim.id, { legalForm: 'micro' }));
    const { upkeep } = await w.call(karim.id, 'life.upkeep', {});
    const brakes = upkeep.find((u) => u.label === 'Liquide de frein');
    // Deux ans après le 17 avril 2025 : dans onze jours.
    await w.call(karim.id, 'life.upkeep', { id: brakes?.id, lastOn: '2025-04-17' });
    await w.tick();
    await w.tick();
    assert.deepEqual(await due(), ['Liquide de frein, 11 jours']);
    // Le lendemain, rien de nouveau. À deux semaines de la fin du mois, la déclaration du trimestre s'ajoute.
    w.at = '2027-04-08T08:00:00.000Z';
    await w.tick();
    assert.equal((await due()).length, 1);
    w.at = '2027-04-17T08:00:00.000Z';
    await w.tick();
    assert.deepEqual(await due(), ['Déclaration de chiffre d’affaires, Urssaf, 13 jours', 'Liquide de frein, 11 jours']);
  });

  test('quotidien : pleins et recharges mesurent la consommation réelle, donc les émissions', async () => {
    const w = await world();
    const sonia = await w.driver('Sonia', { energy: 'thermal' });
    const fill = (on: string, quantity: number, odometer: number) =>
      w.call(sonia.id, 'life.expense', { kind: 'energy', amount: quantity * 170, on, quantity, carrier: 'diesel', odometer });
    await fill('2027-04-01', 40, 10_000);
    await fill('2027-04-03', 30, 10_500);
    assert.notEqual((await w.call(sonia.id, 'green.driver', {})).card.basis, 'purchases', 'deux pleins ne suffisent pas');
    await fill('2027-04-05', 30, 11_000);
    const { card, measured } = await w.call(sonia.id, 'green.driver', {});
    assert.equal(card.basis, 'purchases');
    assert.equal(card.per100, 6);
    assert.equal(measured.measured.total, Math.round(100 * 3.17 * 1000), 'cent litres de gazole');
  });

  test('quotidien : échéances, entretien au compteur et carnet de bord', async () => {
    const w = await world();
    const karim = await w.driver('Karim');
    const { upkeep } = await w.call(karim.id, 'life.upkeep', {});
    assert.ok(upkeep.length >= 3);
    await w.call(karim.id, 'green.vehicle', { fuel: 'electricity', per100: 15, odometer: 34_000 });
    const { list } = await w.call(karim.id, 'life.upkeep', { id: upkeep.find((u) => u.label === 'Pneus')?.id, lastKm: 0 });
    const tyres = list.find((d) => d.label === 'Pneus');
    assert.equal(tyres?.inKm, 1_000);
    assert.equal(tyres?.level, 'soon');
    assert.ok(list.some((d) => d.kind === 'document' && d.inDays));
    const start = ms(w.at);
    await w.platform.work(null, async (ctx) => {
      await recordShift(ctx, karim.id, {
        startedAt: start,
        endedAt: start + 3_600_000,
        onlineS: 3_600,
        paidM: 12_000,
        emptyM: 8_000,
        rides: 2,
        longestS: 3_300,
      });
      // Une coupure de dix minutes ne coupe pas le service en deux.
      await recordShift(ctx, karim.id, {
        startedAt: start + 4_200_000,
        endedAt: start + 7_800_000,
        onlineS: 3_600,
        paidM: 10_000,
        emptyM: 5_000,
        rides: 1,
        longestS: 5_400,
      });
    });
    const log = await w.call(karim.id, 'life.days', { from: '2027-04-06', to: '2027-04-06' });
    assert.equal(log.shifts.length, 1);
    assert.equal(log.shifts[0].rides, 3);
    assert.match(log.csv, /"22,0";"13,0"/);
    await w.call(karim.id, 'life.interest', { category: 'tyres', detail: '215/45 R18', join: true });
    assert.equal((await w.call(karim.id, 'life.benefits')).groups.find((g) => g.category === 'tyres')?.drivers, 1);
  });

  test('points : le chauffeur gagne sur l’écologie et la conduite, et récupère une part de son prélèvement', async () => {
    const w = await world();
    const karim = await w.driver('Karim');
    const claire = await w.client('Claire');
    w.wait(600);
    await w.call(karim.id, 'drive.record', drive(w, 200));
    await w.call(karim.id, 'drive.record', { ...drive(w, 200), startedAt: iso(ms(w.at) - 40_000_000), endedAt: w.at });
    const { score } = await w.call(karim.id, 'drive.score');
    assert.ok(score.class, `classe ${score.class}, bas de fourchette ${score.low}`);
    const ride = await w.book(claire, { date: '2027-04-08', hour: 10 });
    await w.accept(karim.id);
    const done = await w.drive(karim.id, ride.id);
    const wallet = await w.call(karim.id, 'points.wallet', { side: 'driver' });
    const [line] = wallet.history.filter((h) => h.rideId === ride.id && h.kind === 'ride');
    const why = line.lines.map((l) => l.reason);
    // Réservée à l'avance, la course est arrivée à l'heure : l'horaire suffit à le prouver.
    assert.deepEqual(why, ['distance', 'zero', 'smooth', 'service'], why.join(' '));
    assert.equal(line.points, total(line.lines));
    await assert.rejects(w.call(karim.id, 'points.redeem', { side: 'driver', id: 'commission' }), refuses('not_enough_points'));
    await w.store.tx(async (tx) => {
      await tx.insert('point', {
        id: 'p1',
        accountId: karim.id,
        side: 'driver',
        kind: 'ride',
        lines: null,
        points: 900,
        rideId: null,
        at: w.at,
        expiresAt: '2028-04-06T10:00:00.000Z',
      });
    });
    await assert.rejects(w.call(karim.id, 'points.redeem', { side: 'driver', id: 'commission' }), refuses('fund_empty'));
    await w.store.tx((tx) => tx.insert('fund', { id: 'f1', rideId: null, voucherId: null, amount: 400, at: w.at }));
    const net = (await w.call(karim.id, 'driver.earnings', { month: '2027-04' })).net;
    await w.call(karim.id, 'points.redeem', { side: 'driver', id: 'commission' });
    assert.equal((await w.call(karim.id, 'driver.earnings', { month: '2027-04' })).net, net + 400);
    const after = await w.call(karim.id, 'points.wallet', { side: 'driver' });
    assert.equal(after.fund.total, done.split.fund);
    // Une fois par semaine : le prélèvement rendu ne pousse pas à enchaîner les courses.
    assert.equal(after.rewards.find((r) => r.id === 'commission')?.state, 'points');
    await w.store.tx((tx) =>
      tx.insert('point', {
        id: 'p2',
        accountId: karim.id,
        side: 'driver',
        kind: 'ride',
        lines: null,
        points: 900,
        rideId: null,
        at: w.at,
        expiresAt: '2028-04-06T10:00:00.000Z',
      }),
    );
    await w.store.tx((tx) => tx.insert('fund', { id: 'f2', rideId: null, voucherId: null, amount: 900, at: w.at }));
    const waiting = (await w.call(karim.id, 'points.wallet', { side: 'driver' })).rewards.find((r) => r.id === 'commission');
    assert.equal(waiting?.state, 'later');
    await assert.rejects(w.call(karim.id, 'points.redeem', { side: 'driver', id: 'commission' }), refuses('wrong_state'));
    w.wait(7 * 24 * 60);
    await w.call(karim.id, 'points.redeem', { side: 'driver', id: 'commission' });
    const { fund, points } = await w.call(w.operator, 'ops.overview', {});
    assert.equal(fund.spent, 800);
    assert.equal(points.driver, (await w.call(karim.id, 'points.wallet', { side: 'driver' })).points);
    assert.ok(points.expected > 0 && points.expected < points.worst);
    // Un avantage de partenaire n'existe pas tant qu'aucun partenaire n'a signé.
    assert.equal(wallet.rewards.find((r) => r.id === 'wash')?.state, 'partner');
    await assert.rejects(w.call(claire, 'points.wallet', { side: 'driver' }), refuses('forbidden'));
  });

  test('points : défi collectif, versé une seule fois à ceux qui y ont contribué', async () => {
    const w = await world();
    const karim = await w.driver('Karim');
    const claire = await w.client('Claire', { invitedBy: karim.slug });
    await w.tick();
    const ride = await w.book(claire, { date: WED, hour: 10, driverId: karim.id });
    await w.accept(karim.id);
    await w.drive(karim.id, ride.id);
    await w.store.tx((tx) =>
      tx.update('setting', 'challenge:2027-04', { value: { month: '2027-04', km: 0, goal: 10, reachedAt: null } }),
    );
    await w.tick();
    await w.tick();
    const wallet = await w.call(claire, 'points.wallet', { side: 'client' });
    assert.equal(wallet.history.filter((h) => h.kind === 'challenge').length, 1);
    assert.ok(wallet.challenge?.now?.reachedAt);
  });
}

test('points : la cagnotte paie le programme entier, clients personnels et plafond de commission compris', () => {
  for (const rides of [20, 60, 120, 180, 245, 300]) {
    const p = programme(rides);
    const cover = (x: number) => p.fund / x;
    assert.ok(cover(p.cost.central) >= 1, `${rides} courses, usage attendu : ${cover(p.cost.central).toFixed(2)}`);
    // Si presque tous les points étaient échangés, un avantage sur trois attendrait que la cagnotte se remplisse. Aucune perte.
    assert.ok(cover(p.cost.high) >= 0.66, `${rides} courses, usage maximal : ${cover(p.cost.high).toFixed(2)}`);
  }
});
test('points : l’heure tenue et la vigilance paient chacun pour ce qu’il a fait', () => {
  const facts = { paidM: 6_000, directPerKm: 150, totalPerKm: 190, shared: false, drive: null };
  const care = { onTime: true, ready: false, answered: { client: true, driver: false }, home: true };
  const of = (side: 'client' | 'driver') => Object.fromEntries(earn(side, { ...facts, care }).map((l) => [l.reason, l.points]));
  assert.deepEqual(of('driver'), { distance: 6, service: 2, safety: 1 });
  assert.deepEqual(of('client'), { distance: 6, safety: 3 });
});
test('points : une course plafonne à soixante points, et chaque ligne reste un entier', () => {
  const lines = earn('driver', { paidM: 48_000, directPerKm: 0, totalPerKm: 10, shared: true, drive: 'elite' });
  assert.equal(total(lines), EARN.maxPerRide);
  assert.ok(lines.every((l) => Number.isInteger(l.points) && l.points > 0));
});
