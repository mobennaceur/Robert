import { recordStep } from '../api/live.ts';
import type { Ctx } from '../api/op.ts';
import { recordDrive } from '../api/operations/drive.ts';
import { type Address, distanceM, type Point } from '../domain/geo.ts';
import { PARAMS } from '../domain/params.ts';
import { price } from '../domain/pricing.ts';
import { addDays, fromLocal, iso, local, ms } from '../domain/time.ts';
import type { DriveEvent, DriveKind } from '../drive/events.ts';
import type { Drive } from '../drive/session.ts';
import { pastOf } from '../live/habits.ts';
import { CARS, NAMES } from '../live/people.ts';
import { GATES, PLACES } from '../live/places.ts';
import type { Profile } from '../live/protocol.ts';
import type { RideStep } from '../live/state.ts';
import type { Town } from './town.ts';

/**
 * Passé des deux personnages de la simulation. Les faits sont inventés (des trajets, des recharges, des conduites) et portent la marque
 * « fictif ». Tout ce qui s'en déduit, bilans carbone, points, niveaux, score et rentabilité, est calculé par les opérations du service.
 */
export type Cast = { client: { id: string; profile: Profile }; driver: { id: string; profile: Profile } };

const DRIVER_WEEKS = 5;
const KM_PER_KWH = 100 / 18.4;

export async function writePast(town: Town, cast: Cast, random: () => number): Promise<void> {
  const present = town.now();
  const today = local(iso(present)).date;
  const between = (a: number, b: number) => a + (b - a) * random();
  const pick = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)];
  const trip = (min: number, max: number): [Address, Address, number] => {
    for (;;) {
      const [a, b] = [pick(PLACES), pick(PLACES)];
      const m = distanceM(a, b) * 1.35;
      if (m > min && m < max) return [a, b, m];
    }
  };
  const all: { t: number; run: (ctx: Ctx) => Promise<unknown> }[] = [];
  const at = (t: number, run: (ctx: Ctx) => Promise<unknown>) => t < present - 60_000 && all.push({ t, run });

  const mates = Array.from({ length: 9 }, (_, i) => ({
    id: `s-passe-ch${i}`,
    profile: {
      role: 'driver',
      name: NAMES.drivers[i + 9],
      car: { ...CARS[[1, 0, 3, 2, 4, 6, 7, 5, 1][i]], plate: `CU-${310 + i * 71}-ED` },
    } as Profile,
  }));
  const guests = Array.from({ length: 12 }, (_, i) => ({
    id: `s-passe-cl${i}`,
    profile: { role: 'client', name: NAMES.clients[i + 1] } as Profile,
  }));
  town.at = present - 200 * 86_400_000;
  for (const p of [cast.client, cast.driver, ...mates, ...guests]) await town.enroll(p.id, p.profile);

  let count = 0;
  const ride = (
    t: number,
    clientId: string,
    driverId: string,
    shared: boolean,
    [from, to, meters]: [Address, Address, number],
  ) => {
    const seconds = meters / 5.2 + 120;
    const emptyM = Math.round(between(500, 2_600));
    const usual = price({ tariff: PARAMS.defaultTariff, distanceM: meters, durationS: seconds, pickupAt: iso(t), takeRate: 0.2 });
    const total = shared ? Math.max(1_500, Math.round((usual.total * 0.72) / 50) * 50) : usual.total;
    const line: [number, number][] = [
      [from.lon, from.lat],
      [to.lon, to.lat],
    ];
    const care = {
      onTime: random() < 0.8,
      ready: random() < 0.85,
      answered: { client: false, driver: false },
      home: random() < 0.9,
    };
    const step = (state: RideStep['state'], when: number): RideStep => ({
      id,
      state,
      at: when,
      clientId,
      driverId,
      kind: shared ? 'return' : 'direct',
      from,
      to,
      route: { line, meters, seconds },
      price: total,
      sponsor: null,
      signal: 0,
      emptyM,
      safety: null,
      care: state === 'done' ? care : null,
    });
    const id = `s-passe-${count++}`;
    at(t, (ctx) => recordStep(ctx, step('approach', t)));
    at(t + seconds * 1000 + 300_000, (ctx) => recordStep(ctx, step('done', t + seconds * 1000 + 300_000)));
    return { meters, emptyM, seconds };
  };

  // Camille : quatorze trajets en trois mois, de plus en plus souvent en voiture électrique.
  for (let i = 0; i < 14; i++) {
    const day = addDays(today, -Math.round(82 - i * 6 + between(-2, 2)));
    const mate = mates[i < 4 ? [0, 2, 0, 1][i] : i < 7 ? [1, 0, 3][i - 4] : [1, 3, 4, 5][i % 4]];
    ride(ms(fromLocal(day, between(8.5, 22.5) * 60)), cast.client.id, mate.id, random() < 0.3, trip(3_000, 9_500));
  }

  // Ses confrères : de quoi comparer leurs émissions, sans jamais donner un nom.
  for (const m of mates)
    for (let i = 0; i < 13; i++) ride(present - between(2, 85) * 86_400_000, pick(guests).id, m.id, false, trip(7_500, 14_000));

  // Nadia : cinq semaines de service, avec ses courses, ses recharges et ses conduites.
  let odometer = 61_840;
  let battery = 0;
  for (let back = DRIVER_WEEKS * 7; back >= 1; back--) {
    const day = addDays(today, -back);
    const { weekday } = local(`${day}T12:00:00Z`);
    if (weekday === 0 || weekday === 2) continue;
    let t = ms(fromLocal(day, between(9, 14) * 60));
    const start = t;
    let paidM = 0;
    let emptyM = 0;
    const rides = 5 + Math.floor(random() * 3);
    for (let i = 0; i < rides; i++) {
      const last = i >= rides - 2;
      const r = ride(t, pick(guests).id, cast.driver.id, last && random() < 0.55, trip(3_500, 11_000));
      paidM += r.meters;
      emptyM += r.emptyM + between(300, 2_400);
      t += r.seconds * 1000 + between(14, 38) * 60_000;
    }
    const end = t;
    const km = (paidM + emptyM) / 1000;
    odometer += km;
    battery += km;
    const shift = { startedAt: start, endedAt: end, onlineS: (end - start) / 1000 - 1_500, paidM, emptyM, rides };
    // Presque toujours une vraie pause avant deux heures.
    const longestS = Math.round(random() < 0.85 ? between(5_200, 7_600) : between(8_200, 10_400));
    at(end + 60_000, (ctx) =>
      ctx.tx.insert('shift', {
        id: ctx.id(),
        driverId: cast.driver.id,
        startedAt: iso(shift.startedAt),
        endedAt: iso(shift.endedAt),
        onlineS: Math.round(shift.onlineS),
        paidM: Math.round(paidM),
        emptyM: Math.round(emptyM),
        rides,
        longestS,
      }),
    );
    // Sa conduite s'assouplit au fil des semaines : le score le montre, il n'est écrit nulle part.
    const mood = 1.2 + (0.62 * back) / (DRIVER_WEEKS * 7) + between(-0.12, 0.12);
    const drive = driveOf(mood, km, start, end, random);
    at(end + 61_000, (ctx) => recordDrive(ctx, cast.driver.id, drive, null, 'simulation'));
    if (battery > 230) {
      const kwh = Math.round((battery / KM_PER_KWH) * between(0.97, 1.03) * 10) / 10;
      const [counter, cents] = [Math.round(odometer), Math.round(kwh * between(27, 39))];
      battery = 0;
      at(end + 120_000, (ctx) => spent(ctx, 'energy', cents, day, { quantity: kwh, odometer: counter }));
    }
    if (weekday === 5) at(end + 180_000, (ctx) => spent(ctx, 'cleaning', 1_400, day));
  }
  const spent = (
    ctx: Ctx,
    kind: string,
    amount: number,
    on: string,
    more: { quantity?: number; odometer?: number; every?: boolean } = {},
  ) =>
    ctx.tx.insert('expense', {
      id: `s-passe-${count++}`,
      driverId: cast.driver.id,
      kind,
      amount,
      on,
      every: more.every ?? false,
      quantity: more.quantity ?? null,
      carrier: kind === 'energy' ? 'electricity' : null,
      odometer: more.odometer ?? null,
      note: '',
      createdAt: ctx.now,
    });
  const first = addDays(today, -120);
  at(ms(`${first}T09:00:00Z`), async (ctx) => {
    for (const [kind, amount] of [
      ['insurance', 19_800],
      ['car', 46_500],
      ['phone', 2_200],
      ['accounting', 2_500],
    ] as const)
      await spent(ctx, kind, amount, first, { every: true });
    await spent(ctx, 'upkeep', 6_900, addDays(today, -96));
    const [car] = await ctx.tx.find('vehicle', { driverId: cast.driver.id });
    await ctx.tx.update('vehicle', car.id, { odometer: Math.round(odometer) });
    for (const [label, everyKm, everyMonths, lastKm, lastOn] of [
      ['Révision', 30_000, 24, 33_200, addDays(today, -410)],
      ['Pneus', 35_000, null, 41_900, addDays(today, -260)],
      ['Filtre d’habitacle', 20_000, 12, 52_400, addDays(today, -190)],
    ] as const)
      await ctx.tx.insert('upkeep', {
        id: ctx.id(),
        driverId: cast.driver.id,
        label,
        everyKm,
        everyMonths,
        lastKm,
        lastOn,
      });
    await ctx.tx.update('document', `inspection-${cast.driver.id}`, { expiresOn: addDays(today, 19) });
    await ctx.tx.update('document', `liability-${cast.driver.id}`, { expiresOn: addDays(today, 64) });
    await offers(ctx);
  });
  // Elle travaille aussi pour une autre application, inventée : quatre relevés de semaine, avec leurs prélèvements.
  for (const [ago, fares, taken, hours, km, rides] of [
    [28, 41_600, 0.25, 15.5, 268, 19],
    [21, 36_900, 0.25, 14, 251, 17],
    [14, 44_200, 0.25, 16, 283, 20],
    [7, 38_300, 0.25, 14.5, 259, 18],
  ] as const) {
    const to = addDays(today, -ago + 6);
    at(ms(`${to < today ? to : addDays(today, -1)}T20:00:00Z`), (ctx) =>
      ctx.tx.insert('elsewhere', {
        id: `s-passe-${count++}`,
        driverId: cast.driver.id,
        platform: 'Plateforme A, fictive',
        from: addDays(today, -ago),
        to: to < today ? to : addDays(today, -1),
        fares,
        fees: Math.round(fares * taken),
        onlineS: hours * 3_600,
        meters: km * 1_000,
        rides,
        createdAt: ctx.now,
      }),
    );
  }

  all.sort((a, b) => a.t - b.t);
  let breath = Date.now();
  for (const { t, run } of all) {
    town.at = t;
    await town.work(run);
    // Cinq mille écritures ne doivent pas figer la carte : l'écran reprend la main toutes les dix millisecondes.
    if (Date.now() - breath < 10) continue;
    await new Promise((next) => setTimeout(next));
    breath = Date.now();
  }
  town.at = null;
  await town.tick();
}

/** Partenaires inventés, montrés avec la mention « fictif ». Dans le service réel, rien n'apparaît sans contrat signé. */
async function offers(ctx: Ctx) {
  for (const [category, partner, title, terms, green, drive] of [
    [
      'charge',
      'Quai Volt',
      'Recharge rapide à 0,34 € le kWh',
      'Trois stations dans Paris, sur présentation du code.',
      'gold',
      null,
    ],
    [
      'insurance',
      'Mutuelle du Pont',
      'Assurance du véhicule, 9 % de moins',
      'Pour une conduite prouvée, à la date de renouvellement.',
      null,
      'advanced',
    ],
    ['wash', 'Lavage Clair', 'Lavage intérieur à 9 €', 'Sans rendez-vous, avant 11 h.', null, null],
  ] as const)
    await ctx.tx.insert('benefit', {
      id: ctx.id(),
      category,
      partner,
      title,
      terms,
      green,
      drive,
      active: true,
      fictional: true,
      createdAt: ctx.now,
    });
  for (const [category, n] of [
    ['tyres', 23],
    ['insurance', 31],
    ['charge', 17],
    ['accounting', 9],
  ] as const)
    for (let i = 0; i < n; i++)
      await ctx.tx.insert('interest', { id: ctx.id(), driverId: `s-autre${i}`, category, detail: '', at: ctx.now });
}

/** Conduite d'une journée : l'exposition et les événements que le moteur aurait comptés pour ce style. */
function driveOf(mood: number, km: number, from: number, to: number, random: () => number): Drive {
  const past = pastOf(mood, km);
  const events: DriveEvent[] = [];
  const near = (): Point => {
    const p = random() < 0.5 ? PLACES[Math.floor(random() * PLACES.length)] : GATES[Math.floor(random() * GATES.length)];
    return { lat: p.lat + (random() - 0.5) * 0.02, lon: p.lon + (random() - 0.5) * 0.03 };
  };
  const put = (kind: DriveKind, weight: number, status: DriveEvent['status']) => {
    const speed = kind === 'speed';
    events.push({
      kind,
      t: Math.round(from + random() * (to - from)),
      ...near(),
      peak: Math.round((speed ? 7 + random() * 9 : (kind === 'turn' ? 3.7 : 3.1) + random() * 1.1) * 10) / 10,
      seconds: speed ? weight : 1 + Math.round(random()),
      weight,
      from: Math.round(24 + random() * 22),
      limit: speed ? 30 : null,
      sure: true,
      status,
    });
  };
  for (const e of past.events) for (let left = e.weight; left > 0; left--) put(e.kind, 1, 'counted');
  // Un coup de frein isolé protège quelqu'un : le moteur le garde en mémoire et ne le compte pas.
  if (random() < 0.3) put('brake', 1, 'spared');
  return { exposure: past.exposure, events, startedAt: from, endedAt: to };
}
