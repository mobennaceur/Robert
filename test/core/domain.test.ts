import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { luhn, missing, phone, plate, validSiren } from '../../core/domain/compliance.ts';
import { answerBy, rank } from '../../core/domain/dispatch.ts';
import { distanceM, inFrance, lineLength, pointAt, simplify } from '../../core/domain/geo.ts';
import { invoiceNumber, totals } from '../../core/domain/invoice.ts';
import { pack, unpack } from '../../core/domain/links.ts';
import { PARAMS } from '../../core/domain/params.ts';
import { gateZero } from '../../core/domain/pilot.ts';
import { price, sectorFloor, split, takeRate, waitingFee } from '../../core/domain/pricing.ts';
import { canAdvance, cancelFee, STATUSES, waitedMin } from '../../core/domain/ride.ts';
import { defaultWeekly, fits } from '../../core/domain/schedule.ts';
import { addDays, addMonths, fromLocal, isNight, local } from '../../core/domain/time.ts';
import { covers } from '../../core/rewards/cost.ts';
import { balance, clientMissions, driverMissions, level, loyalty, priceIn } from '../../core/rewards/ledger.ts';

const tariff = { ...PARAMS.defaultTariff };
const noon = fromLocal('2027-04-06', 12 * 60);

describe('partage du prix', () => {
  // Exemple publié avec le modèle économique : une course à 43 € TTC.
  const at43 = (origin: 'own' | 'peer' | 'robert') =>
    split({ price: 4_300, origin, capUsed: 0, introducerActive: true, company: false });
  test('le chauffeur garde 96, 85 ou 80 % selon l’origine du client', () => {
    assert.equal(at43('own').driverNet, 4_128);
    assert.equal(at43('peer').driverNet, 3_655);
    assert.equal(at43('robert').driverNet, 3_440);
  });
  test('le revenu hors taxe de ROBERT correspond au modèle', () => {
    assert.equal(at43('own').robertNet, 143);
    // 6,45 € TTC prélevés, soit 5,38 € HT, dont 1,29 € reversés au chauffeur qui a amené le client.
    assert.equal(at43('peer').introducer, 129);
    assert.equal(at43('peer').robertNet, 538 - 129);
    assert.equal(at43('robert').robertNet, 717);
    const company = split({ price: 4_300, origin: 'robert', capUsed: 0, introducerActive: false, company: true });
    assert.equal(company.companyFee, 258);
    assert.equal(company.robertNet, 717 + 258);
  });
  test('la commission s’arrête au plafond mensuel, les frais techniques restent dus', () => {
    const last = split({
      price: 10_000,
      origin: 'robert',
      capUsed: PARAMS.fees.monthlyCap - 500,
      introducerActive: false,
      company: false,
    });
    assert.equal(last.commission, 500);
    assert.equal(last.waived, 1_100);
    assert.equal(last.driverNet, 10_000 - 400 - 500);
    const after = split({
      price: 10_000,
      origin: 'robert',
      capUsed: PARAMS.fees.monthlyCap,
      introducerActive: false,
      company: false,
    });
    assert.equal(after.commission, 0);
    assert.equal(after.technicalFee, 400);
  });
  test('rien ne se perd : prix égal au net du chauffeur plus les prélèvements', () => {
    for (let p = 2_000; p < 30_000; p += 137)
      for (const origin of ['own', 'peer', 'robert'] as const) {
        const s = split({ price: p, origin, capUsed: 20_000, introducerActive: true, company: false });
        assert.equal(s.driverNet + s.technicalFee + s.commission, p);
        assert.ok(s.introducer <= s.commission || s.commission < s.introducer + 1 || s.waived > 0);
        assert.ok(s.fund >= 0);
      }
  });
});

describe('prix d’une course', () => {
  test('additionne la prise en charge, la distance et la durée, puis arrondit aux 50 centimes', () => {
    const p = price({ tariff, distanceM: 15_000, durationS: 1_800, pickupAt: noon, takeRate: 0.2 });
    assert.deepEqual([p.base, p.distance, p.duration, p.night], [800, 2_400, 1_050, 0]);
    assert.equal(p.total, 4_250);
    assert.equal(p.base + p.distance + p.duration + p.night + p.floor, p.total);
  });
  test('la nuit majore de 15 %', () => {
    const night = price({
      tariff,
      distanceM: 15_000,
      durationS: 1_800,
      pickupAt: fromLocal('2027-04-06', 23 * 60),
      takeRate: 0.2,
    });
    assert.equal(night.night, Math.round(4_250 * 0.15));
  });
  test('un tarif trop bas remonte au minimum du secteur, net de prélèvement', () => {
    const low = { ...tariff, base: 0, perKm: 10, perMin: 0, minimum: 0 };
    const long = price({ tariff: low, distanceM: 40_000, durationS: 3_600, pickupAt: noon, takeRate: 0.2 });
    // 40 km à 1 € au moins l'emportent sur 1 heure à 30 €.
    assert.equal(long.total, 5_000);
    assert.ok(long.total * 0.8 >= 40 * PARAMS.floors.perKm);
    const slow = price({ tariff: low, distanceM: 5_000, durationS: 3_600, pickupAt: noon, takeRate: 0.2 });
    assert.ok(slow.total * 0.8 >= PARAMS.floors.perHour);
    const short = price({ tariff: low, distanceM: 800, durationS: 240, pickupAt: noon, takeRate: 0.2 });
    assert.ok(short.total * 0.8 >= PARAMS.floors.perRide);
    assert.equal(sectorFloor(0, 0, 0), 900);
  });
  test('l’attente incluse n’est jamais facturée', () => {
    assert.equal(waitingFee(tariff, 10), 0);
    assert.equal(waitingFee(tariff, 10.2), 60);
    assert.equal(waitingFee(tariff, 25), 900);
  });
  test('les taux publiés sont 4, 15 et 20 %', () => {
    assert.deepEqual(
      [takeRate('own'), takeRate('peer'), takeRate('robert')].map((x) => Math.round(x * 100)),
      [4, 15, 20],
    );
  });
});

describe('annulation et étapes', () => {
  const base = { price: 5_000, bookedAt: fromLocal('2027-04-05', 600), pickupAt: noon };
  test('gratuite à 4 heures du départ ou plus, 50 % ensuite', () => {
    assert.equal(cancelFee({ ...base, status: 'confirmed', now: fromLocal('2027-04-06', 8 * 60) }), 0);
    assert.equal(cancelFee({ ...base, status: 'confirmed', now: fromLocal('2027-04-06', 8 * 60 + 1) }), 2_500);
  });
  test('un délai de regret de 15 minutes suit la réservation', () => {
    const booked = fromLocal('2027-04-06', 9 * 60);
    assert.equal(cancelFee({ ...base, bookedAt: booked, status: 'confirmed', now: fromLocal('2027-04-06', 9 * 60 + 15) }), 0);
    assert.equal(cancelFee({ ...base, bookedAt: booked, status: 'confirmed', now: fromLocal('2027-04-06', 9 * 60 + 16) }), 2_500);
  });
  test('aucun frais tant qu’aucun chauffeur n’a accepté', () => {
    assert.equal(cancelFee({ ...base, status: 'requested', now: noon }), 0);
    assert.equal(cancelFee({ ...base, status: 'unassigned', now: noon }), 0);
  });
  test('les étapes se suivent dans un seul sens', () => {
    assert.ok(canAdvance('confirmed', 'approaching') && canAdvance('arrived', 'noshow') && canAdvance('onboard', 'completed'));
    for (const from of STATUSES) assert.ok(!canAdvance(from, from));
    assert.ok(
      !canAdvance('confirmed', 'onboard') && !canAdvance('completed', 'onboard') && !canAdvance('cancelled', 'approaching'),
    );
  });
  test('l’attente commence à l’heure prévue, même si le chauffeur est en avance', () => {
    assert.equal(waitedMin(noon, fromLocal('2027-04-06', 11 * 60 + 45), fromLocal('2027-04-06', 12 * 60 + 8)), 8);
    assert.equal(waitedMin(noon, fromLocal('2027-04-06', 12 * 60 + 5), fromLocal('2027-04-06', 12 * 60 + 8)), 3);
    assert.equal(waitedMin(noon, fromLocal('2027-04-06', 11 * 60), fromLocal('2027-04-06', 11 * 60 + 30)), 0);
  });
});

describe('attribution dans le réseau', () => {
  const at = (driverId: string, approachKm: number, lastServedAt: string | null = null) => ({
    driverId,
    approachKm,
    lastServedAt,
  });
  test('l’approche la plus courte passe devant, par tranche de 3 km', () => {
    assert.deepEqual(
      rank([at('loin', 9), at('moyen', 4), at('proche', 1)]).map((x) => x.driverId),
      ['proche', 'moyen', 'loin'],
    );
  });
  test('à approche comparable, la demande va au chauffeur servi il y a le plus longtemps', () => {
    const network = [
      at('hier', 2, '2027-04-06T08:00:00.000Z'),
      at('semaine', 2.5, '2027-04-01T08:00:00.000Z'),
      at('jamais', 2.9),
      at('tranche suivante', 4),
    ];
    assert.deepEqual(
      rank(network).map((x) => x.driverId),
      ['jamais', 'semaine', 'hier', 'tranche suivante'],
    );
  });
  test('le délai de réponse vaut un quart du temps restant, entre 10 et 60 minutes', () => {
    const now = fromLocal('2027-04-06', 600);
    assert.equal(answerBy(now, fromLocal('2027-04-06', 720)), fromLocal('2027-04-06', 630));
    assert.equal(answerBy(now, fromLocal('2027-04-08', 720)), fromLocal('2027-04-06', 660));
    assert.equal(answerBy(now, fromLocal('2027-04-06', 610)), fromLocal('2027-04-06', 610));
  });
});

describe('agenda', () => {
  const gare = { lat: 48.8443, lon: 2.3744 };
  const defense = { lat: 48.8919, lon: 2.2382 };
  const wanted = { pickupAt: fromLocal('2027-04-06', 600), durationS: 1_800, from: gare, to: defense };
  const day = { weekly: defaultWeekly(), exceptions: {}, rides: [] as any[] };
  test('refuse un horaire fermé et accepte un horaire ouvert', () => {
    assert.ok(fits({ ...day, wanted }).ok);
    assert.deepEqual(fits({ ...day, wanted: { ...wanted, pickupAt: fromLocal('2027-04-06', 180) } }), {
      ok: false,
      reason: 'schedule',
    });
    assert.deepEqual(fits({ ...day, exceptions: { '2027-04-06': [] }, wanted }), { ok: false, reason: 'schedule' });
  });
  test('garde le temps d’approche entre deux courses', () => {
    const at = (min: number) => ({ id: 'r', pickupAt: fromLocal('2027-04-06', min), durationS: 1_800, from: gare, to: defense });
    // Fin à 9 h 30 à La Défense, puis environ 42 minutes d'approche vers la gare de Lyon et 10 minutes de marge.
    assert.equal(fits({ ...day, rides: [at(540)], wanted }).ok, false);
    assert.equal(fits({ ...day, rides: [at(500)], wanted }).ok, true);
    assert.equal(fits({ ...day, rides: [at(640)], wanted }).ok, false);
    assert.equal(fits({ ...day, rides: [at(700)], wanted }).ok, true);
  });
  test('une course ne se gêne pas elle-même', () => {
    assert.ok(fits({ ...day, rides: [{ ...wanted, id: 'r' }], wanted: { ...wanted, id: 'r' } }).ok);
  });
});

describe('fidélité', () => {
  const at = (d: string) => `${d}T10:00:00.000Z`;
  test('les dépenses consomment d’abord ce qui expire le plus tôt', () => {
    const entries = [
      { id: '1', points: 100, at: at('2027-01-01'), expiresAt: at('2028-01-01') },
      { id: '2', points: 150, at: at('2027-03-01'), expiresAt: at('2028-03-01') },
      { id: '3', points: -120, at: at('2027-04-01'), expiresAt: at('2027-10-01') },
    ];
    assert.equal(balance(entries, at('2027-04-02')), 130);
    assert.equal(balance(entries, at('2028-02-01')), 130);
    assert.equal(balance(entries, at('2028-03-02')), 0);
  });
  test('un solde expiré ne paie rien', () => {
    const entries = [
      { id: '1', points: 100, at: at('2026-01-01'), expiresAt: at('2027-01-01') },
      { id: '2', points: 50, at: at('2027-02-01'), expiresAt: at('2028-02-01') },
    ];
    assert.equal(balance(entries, at('2027-03-01')), 50);
  });
  test('un bon n’est promis que si la cagnotte couvre aussi les bons déjà délivrés', () => {
    assert.ok(covers(1_000, 500, 500));
    assert.ok(!covers(1_000, 501, 500));
  });
  test('niveaux et missions', () => {
    assert.deepEqual(level('client', 299), { id: 'orange', done: 299, next: { id: 'magenta', missing: 1 } });
    assert.deepEqual(level('client', 1_200), { id: 'cyan', done: 1_200, next: null });
    assert.deepEqual([priceIn(400, 'client', 1_199), priceIn(400, 'client', 1_200)], [400, 300]);
    const ride = (day: string, hour: number, booked: string) => ({
      pickupAt: fromLocal(day, hour * 60),
      bookedAt: fromLocal(booked, 600),
      electric: true,
      zeroM: 7_600,
      shared: hour === 18,
    });
    const rides = [
      ride('2027-04-06', 11, '2027-04-01'),
      ride('2027-04-07', 18, '2027-04-07'),
      ride('2027-03-07', 11, '2027-03-01'),
    ];
    assert.deepEqual(clientMissions(rides, '2027-04'), { electric: 2, lowCarbon: 15, shared: 1, early: 1, offpeak: 1 });
  });
  test('un client monte avec ses points, un chauffeur avec ses mois d’activité et non avec le volume', () => {
    const rides = (month: string, n: number) =>
      Array.from({ length: n }, (_, i) => ({
        kind: 'ride',
        points: 20,
        at: fromLocal(`${month}-${String(1 + (i % 28)).padStart(2, '0')}`, 600),
      }));
    const now = fromLocal('2027-04-30', 600);
    const busy = rides('2027-04', 300);
    assert.equal(loyalty('client', busy, now), 6_000);
    assert.equal(loyalty('driver', busy, now), 1, 'trois cents courses en un mois font un mois');
    const steady = ['2027-02', '2027-03', '2027-04'].flatMap((m) => rides(m, 8));
    assert.equal(loyalty('driver', steady, now), 3);
    assert.deepEqual(level('driver', 3), { id: 'magenta', done: 3, next: { id: 'cyan', missing: 6 } });
    assert.equal(loyalty('driver', rides('2027-04', 7), now), 0, 'sept courses ne font pas un mois d’activité');
    assert.equal(loyalty('driver', rides('2026-03', 20), now), 0, 'un mois de plus d’un an ne compte plus');
  });
  test('un long service ne compte que s’il porte une vraie pause toutes les deux heures', () => {
    const shifts = [
      { onlineS: 5 * 3600, longestS: 110 * 60 },
      { onlineS: 5 * 3600, longestS: 150 * 60 },
      { onlineS: 2 * 3600, longestS: 60 * 60 },
    ];
    const month = { zeroM: 0, returns: 0, km: 0, score: null, shifts };
    assert.equal(driverMissions(month).rest, 1);
  });
});

describe('dates à l’heure de Paris', () => {
  test('les changements d’heure sont respectés', () => {
    assert.equal(fromLocal('2027-01-15', 600), '2027-01-15T09:00:00.000Z');
    assert.equal(fromLocal('2027-07-15', 600), '2027-07-15T08:00:00.000Z');
    for (const d of ['2027-03-28', '2027-10-31', '2027-12-31'])
      for (const m of [0, 200, 600, 1_439])
        assert.deepEqual([local(fromLocal(d, m)).date, local(fromLocal(d, m)).minuteOfDay], [d, m]);
  });
  test('le lundi est le jour 0 et la nuit va de 22 h à 6 h', () => {
    assert.equal(local(noon).weekday, 1);
    assert.ok(
      isNight(fromLocal('2027-04-06', 22 * 60)) &&
        isNight(fromLocal('2027-04-06', 5 * 60 + 59)) &&
        !isNight(fromLocal('2027-04-06', 6 * 60)),
    );
  });
  test('ajout de mois et de jours', () => {
    assert.equal(addMonths('2027-01-31T10:00:00.000Z', 1).slice(0, 10), '2027-02-28');
    assert.equal(addDays('2027-12-31', 1), '2028-01-01');
  });
});

describe('contrôles de saisie', () => {
  test('SIREN, téléphone et plaque', () => {
    assert.ok(luhn('732829320') && validSiren('732829320') && !validSiren('732829321') && !validSiren('73282932'));
    assert.equal(phone('06 12 34 56 78'), '+33612345678');
    assert.equal(phone('0033 6 12 34 56 78'), '+33612345678');
    assert.equal(phone('+44 7911 123456'), '+447911123456');
    assert.equal(phone('12345'), null);
    assert.equal(plate('gh 123-jk'), 'GH-123-JK');
  });
  test('une pièce périmée ou refusée bloque la mise en relation', () => {
    const all = ['card', 'registry', 'license', 'liability', 'insurance', 'company', 'inspection'].map((kind) => ({
      kind,
      status: 'accepted',
      expiresOn: kind === 'company' ? null : '2027-06-30',
    }));
    assert.deepEqual(missing(all, '2027-06-30'), []);
    assert.equal(missing(all, '2027-07-01').length, 6);
    assert.deepEqual(missing([{ ...all[0], status: 'rejected' }, ...all.slice(1)], '2027-04-01'), [
      { kind: 'card', why: 'rejected' },
    ]);
  });
});

describe('géométrie', () => {
  const line: [number, number][] = [
    [2.3744, 48.8443],
    [2.32, 48.86],
    [2.2382, 48.8919],
  ];
  test('la position suit le tracé', () => {
    assert.deepEqual(pointAt(line, 0), { lon: 2.3744, lat: 48.8443 });
    assert.deepEqual(pointAt(line, 1), { lon: 2.2382, lat: 48.8919 });
    const half = pointAt(line, 0.5);
    assert.ok(Math.abs(distanceM(half, { lon: 2.3744, lat: 48.8443 }) - lineLength(line) / 2) < lineLength(line) * 0.02);
  });
  test('la simplification garde les extrémités et réduit les points alignés', () => {
    const many = Array.from({ length: 200 }, (_, i) => [2.3 + i / 10_000, 48.8 + i / 20_000] as [number, number]);
    const s = simplify(many);
    assert.equal(s.length, 2);
    assert.deepEqual([s[0], s[1]], [many[0], many[199]]);
  });
  test('la zone couverte s’arrête à la métropole', () => {
    assert.ok(inFrance({ lat: 48.85, lon: 2.35 }) && !inFrance({ lat: 33.8, lon: 10.8 }));
  });
});

describe('factures', () => {
  test('la TVA à 10 % est comprise dans le prix', () => {
    assert.deepEqual(totals([{ label: 'x', amount: 4_300 }], 'normal'), {
      ht: 3_909,
      vat: 391,
      ttc: 4_300,
      vatRate: 0.1,
      mention: null,
    });
  });
  test('la franchise porte la mention légale', () => {
    const t = totals([{ label: 'x', amount: 4_300 }], 'exempt');
    assert.equal(t.vat, 0);
    assert.match(t.mention ?? '', /293 B/);
    assert.equal(invoiceNumber(2027, 7), 'F2027-0007');
  });
});

describe('liens sans serveur', () => {
  test('un contenu fait l’aller-retour et reste court', async () => {
    const content = { name: 'Élodie', to: 'Aéroport d’Orly', list: Array.from({ length: 40 }, (_, i) => i) };
    const link = await pack('request', content);
    assert.match(link, /^~d1[\w-]+$/);
    assert.deepEqual(await unpack(link), { kind: 'request', content });
  });
  test('un lien tronqué ou étranger est refusé sans erreur', async () => {
    const link = await pack('card', { a: 'b'.repeat(200) });
    assert.equal(await unpack(link.slice(0, -6)), null);
    assert.equal(await unpack('bonjour'), null);
    assert.equal(await unpack('~d1%%%'), null);
  });
});

test('porte 0 : la moitié d’une cible sépare la poursuite de l’arrêt', () => {
  const checks = gateZero({
    clientsPerDriver: [8, 9, 3],
    paidRides: 130,
    averagePrice: 4_000,
    relayAsked: 10,
    relayFound: 8,
    companies: 1,
    hourly: [{ robert: 3_000, usual: 2_500 }],
    commitments: 2,
  });
  const by = Object.fromEntries(checks.map((c) => [c.id, c]));
  assert.ok(by.rides.ok && by.price.ok && by.relay.ok && by.hourly.ok);
  assert.ok(by.clients.stop && by.companies.stop && by.commitments.stop);
});
