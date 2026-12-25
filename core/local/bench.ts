import { fail } from '../api/errors.ts';
import type { Platform } from '../api/index.ts';
import { must } from '../api/lib.ts';
import { DOCUMENTS } from '../domain/compliance.ts';
import { type Address, pointAt, roughRoute } from '../domain/geo.ts';
import { PARAMS } from '../domain/params.ts';
import { isLive, type Status } from '../domain/ride.ts';
import { addDays, addMin, fromLocal, local, ms, nextSameHour } from '../domain/time.ts';
import { type Clock, operator } from './device.ts';

/**
 * Banc d'essai : personnes, commerces et trajets fictifs pour essayer l'application seul, sur un téléphone.
 * Tout passe par les mêmes opérations qu'en service réel. Chaque compte créé ici porte la marque « fictif »,
 * et les mesures du test terrain l'excluent.
 */
const P: Record<string, Address> = {
  lyon: { label: 'Gare de Lyon, 75012 Paris', lat: 48.84482, lon: 2.37357 },
  defense: { label: 'Parvis de La Défense, 92800 Puteaux', lat: 48.89165, lon: 2.23895 },
  orly: { label: 'Aéroport d’Orly, terminal 3, 94390 Orly', lat: 48.7288, lon: 2.3595 },
  roissy: { label: 'Aéroport Charles-de-Gaulle, terminal 2E, 95700 Roissy-en-France', lat: 49.0041, lon: 2.5787 },
  vincennes: { label: '12 avenue du Château, 94300 Vincennes', lat: 48.8462, lon: 2.4346 },
  montreuil: { label: 'Croix de Chavaux, 93100 Montreuil', lat: 48.858, lon: 2.4358 },
  bercy: { label: '10 rue de Bercy, 75012 Paris', lat: 48.8391, lon: 2.3826 },
  opera: { label: 'Place de l’Opéra, 75009 Paris', lat: 48.8709, lon: 2.3318 },
  salpetriere: { label: 'Hôpital Pitié-Salpêtrière, 75013 Paris', lat: 48.8389, lon: 2.3624 },
  nation: { label: 'Place de la Nation, 75012 Paris', lat: 48.8484, lon: 2.3959 },
};

export type Role = { id: string; name: string; role: 'client' | 'driver' | 'company' };

const FIRST = ['Sonia', 'Yanis', 'Marc', 'Fatou', 'Julien', 'Nadia'];
const CARS = [
  { make: 'Kia', model: 'EV6', color: 'Grise', energy: 'electric', seats: 4, bags: 3 },
  { make: 'Toyota', model: 'Camry', color: 'Noire', energy: 'hybrid', seats: 4, bags: 4 },
  { make: 'Volkswagen', model: 'ID. Buzz', color: 'Blanche', energy: 'electric', seats: 6, bags: 6 },
  { make: 'Skoda', model: 'Superb', color: 'Noire', energy: 'thermal', seats: 4, bags: 4 },
] as const;

const phoneFor = (n: number) => `+3363998${String(n).padStart(4, '0')}`;

const mark = (platform: Platform, id: string) => platform.work(null, (ctx) => ctx.tx.update('account', id, { fictional: true }));

/** Chauffeur fictif, au dossier déjà vérifié. */
export async function fictionalDriver(
  platform: Platform,
  o: {
    firstName?: string;
    lastName?: string;
    base?: Address;
    car?: (typeof CARS)[number] & { plate?: string };
    bio?: string;
  } = {},
): Promise<{ id: string; slug: string; name: string }> {
  const count = await platform.work(null, async (ctx) => (await ctx.tx.find('driver', {})).length);
  const firstName = o.firstName ?? FIRST[count % FIRST.length];
  const lastName = o.lastName ?? 'Essai';
  const { accountId } = await platform.run('account.register', {
    firstName,
    lastName,
    phone: phoneFor(count + 1),
    kind: 'driver',
  });
  await mark(platform, accountId);
  const as = { accountId };
  const { driver } = await platform.run('driver.get', {}, as);
  await platform.run(
    'driver.save',
    {
      legalName: `${firstName} ${lastName} Transport`,
      legalForm: 'company',
      siren: '732829320',
      vtcCard: `ESSAI-${count + 1}`,
      registryNumber: `EVTC-ESSAI-${count + 1}`,
      address: '10 rue de Bercy, 75012 Paris',
      base: o.base ?? P.bercy,
      bio: o.bio ?? 'Chauffeur fictif, créé par le banc d’essai.',
    },
    as,
  );
  const { plate = `ES-${String(100 + count)}-AI`, ...car } = {
    ...(o.car ?? CARS[count % CARS.length]),
  } as (typeof CARS)[number] & { plate?: string };
  await platform.run('driver.vehicle', { ...car, plate }, as);
  await acceptFile(platform, accountId);
  return { id: accountId, slug: driver.slug, name: driver.displayName };
}

/** Remplit puis accepte toutes les pièces d'un dossier, pour passer la vérification pendant un essai. */
export async function acceptFile(platform: Platform, driverId: string): Promise<void> {
  const expiresOn = addDays(local(platform.ports.now()).date, 365);
  await platform.work(null, async (ctx) => {
    const driver = await must(ctx, 'driver', driverId, true);
    const old = await ctx.tx.find('document', { driverId });
    for (const d of DOCUMENTS) {
      const row = {
        number: d.number ? 'ESSAI' : null,
        expiresOn: d.expires ? expiresOn : null,
        status: 'accepted',
        reason: null,
        updatedAt: ctx.now,
      };
      const known = old.find((x) => x.kind === d.kind);
      if (known?.status === 'accepted') continue;
      if (known) await ctx.tx.update('document', known.id, row);
      else await ctx.tx.insert('document', { id: ctx.id(), driverId, kind: d.kind, fileName: null, ...row });
    }
    await ctx.tx.update('driver', driver.id, {
      status: 'verified',
      statusReason: null,
      legalName: driver.legalName || `${driver.displayName} Transport`,
      siren: driver.siren || '732829320',
      vtcCard: driver.vtcCard || 'ESSAI',
      registryNumber: driver.registryNumber || 'EVTC-ESSAI',
      address: driver.address || P.bercy.label,
      base: driver.base ?? P.bercy,
    });
    if (!(await ctx.tx.find('vehicle', { driverId }, { limit: 1 }))[0])
      await ctx.tx.insert('vehicle', {
        id: ctx.id(),
        driverId,
        plate: 'ES-000-AI',
        ...CARS[0],
        fuel: null,
        per100: null,
        odometer: null,
        checkedAt: null,
      });
  });
}

export async function fictionalPartner(platform: Platform, near: Address): Promise<{ id: string; pin: string }> {
  await operator(platform);
  const { id, pin } = await platform.run(
    'ops.partner',
    {
      name: 'Le Comptoir des Essais',
      category: 'table',
      address: near.label,
      lat: near.lat + 0.0021,
      lon: near.lon + 0.0014,
      text: '5 € déduits de l’addition dès 40 €',
      contribution: 500,
      minimum: 4_000,
      active: true,
    },
    { accountId: 'operator' },
  );
  await platform.work(null, (ctx) => ctx.tx.update('partner', id, { fictional: true }));
  return { id, pin: pin as string };
}

export async function fictionalCompany(platform: Platform): Promise<string> {
  await operator(platform);
  const { accountId } = await platform.run('account.register', {
    firstName: 'Accueil',
    lastName: 'Réception',
    phone: '+33639980900',
    kind: 'company',
    company: 'Hôtel des Rives',
    siren: '732829320',
  });
  await mark(platform, accountId);
  await platform.run('ops.company', { id: accountId, accept: true }, { accountId: 'operator' });
  return accountId;
}

/** Fait répondre les chauffeurs fictifs qui ont une demande en attente, pour une course ou pour toutes. */
export async function answerAsPeers(platform: Platform, accept: boolean, rideId?: string): Promise<number> {
  const pending = await platform.work(null, async (ctx) => {
    const out: { id: string; driverId: string }[] = [];
    for (const p of await ctx.tx.find('proposal', { answer: 'pending', expiresAt: { gt: ctx.now }, rideId }))
      if ((await ctx.tx.get('account', p.driverId))?.fictional) out.push({ id: p.id, driverId: p.driverId });
    return out;
  });
  for (const p of pending)
    await platform.run(accept ? 'proposals.accept' : 'proposals.decline', { id: p.id }, { accountId: p.driverId });
  return pending.length;
}

/** Fait avancer la course d'un chauffeur fictif d'une étape. */
export async function advanceAsPeer(platform: Platform, rideId: string): Promise<Status> {
  const ride = await platform.work(null, (ctx) => must(ctx, 'ride', rideId));
  const as = { accountId: ride.driverId ?? fail('wrong_state') };
  if (!(await platform.work(null, (ctx) => must(ctx, 'account', ride.driverId!))).fictional)
    fail('forbidden', { message: 'Ce chauffeur n’est pas fictif : c’est à lui d’avancer la course.' });
  const next = { confirmed: 'approaching', approaching: 'arrived', arrived: 'onboard' } as const;
  const to = next[ride.status as keyof typeof next];
  if (to) await platform.run('driver.advance', { id: rideId, to }, as);
  else if (ride.status === 'onboard')
    await platform.run('driver.complete', { id: rideId, method: 'card', paid: true, waiveWaiting: false }, as);
  else fail('wrong_state');
  return (to ?? 'completed') as Status;
}

/** Position simulée d'un chauffeur, à une fraction de l'approche ou du trajet. */
export async function simulatePosition(platform: Platform, rideId: string, fraction: number): Promise<void> {
  const ride = await platform.work(null, (ctx) => must(ctx, 'ride', rideId));
  if (!ride.driverId || !isLive(ride.status as Status)) return;
  const driver = await platform.work(null, (ctx) => must(ctx, 'driver', ride.driverId!));
  const start = driver.base ?? { lat: ride.from.lat + 0.02, lon: ride.from.lon + 0.02 };
  const line =
    ride.status === 'onboard'
      ? ride.line
      : ride.status === 'arrived'
        ? [
            [ride.from.lon, ride.from.lat],
            [ride.from.lon, ride.from.lat],
          ]
        : roughRoute(start, ride.from).line;
  const at = pointAt(line as [number, number][], fraction);
  await platform.run('driver.position', { lat: at.lat, lon: at.lon }, { accountId: ride.driverId });
}

type Trip = {
  ago: number;
  hour: number;
  minute?: number;
  from: keyof typeof P;
  to: keyof typeof P;
  who: 'claire' | 'paul' | 'hotel';
  by: 'karim' | 'sonia' | 'yanis';
  wait?: number;
  early?: number;
  passenger?: string;
};
const HISTORY: Trip[] = [
  { ago: 33, hour: 8, from: 'vincennes', to: 'defense', who: 'claire', by: 'karim' },
  { ago: 28, hour: 14, minute: 30, from: 'opera', to: 'orly', who: 'paul', by: 'karim', wait: 12 },
  { ago: 26, hour: 8, from: 'vincennes', to: 'defense', who: 'claire', by: 'karim' },
  { ago: 21, hour: 10, minute: 30, from: 'opera', to: 'roissy', who: 'hotel', by: 'karim', passenger: 'Mme Weber' },
  { ago: 19, hour: 11, from: 'vincennes', to: 'roissy', who: 'claire', by: 'sonia', early: 3 },
  { ago: 13, hour: 18, from: 'defense', to: 'vincennes', who: 'claire', by: 'karim' },
  { ago: 11, hour: 16, from: 'opera', to: 'defense', who: 'hotel', by: 'yanis', passenger: 'Mme Weber' },
  { ago: 9, hour: 9, minute: 15, from: 'montreuil', to: 'lyon', who: 'paul', by: 'karim' },
  { ago: 6, hour: 8, from: 'vincennes', to: 'defense', who: 'claire', by: 'karim', wait: 14 },
  { ago: 4, hour: 15, from: 'opera', to: 'orly', who: 'hotel', by: 'karim', passenger: 'M. Tanaka' },
  { ago: 2, hour: 12, from: 'nation', to: 'salpetriere', who: 'paul', by: 'karim' },
];

/**
 * Parcours complet avec des données fictives : onze courses passées, une course à venir, une demande en attente.
 * Rien n'est écrit directement en base : chaque ligne vient des opérations normales, jouées à une heure passée.
 */
export async function demo(platform: Platform, clock: Clock, progress?: (done: number, total: number) => void): Promise<Role[]> {
  const start = clock.now();
  const day = local(start).date;
  const total = HISTORY.length + 4;
  let done = 0;
  const step = () => progress?.(++done, total);
  const ops = { accountId: await operator(platform) };
  const routes = new Map<string, Awaited<ReturnType<Platform['ports']['geo']['route']>>>();
  const geo = platform.ports.geo;
  // Les mêmes trajets reviennent : l'itinéraire n'est demandé qu'une fois au service public.
  const cached = async (a: Address, b: Address) => {
    const key = `${a.lat},${a.lon}>${b.lat},${b.lon}`;
    const known = routes.get(key) ?? (await geo.route(a, b).catch(() => roughRoute(a, b)));
    routes.set(key, known);
    return known;
  };
  platform.ports.geo = {
    ...geo,
    search: (t, n) => geo.search(t, n),
    reverse: (p) => geo.reverse(p),
    route: (a, b) => cached(a as Address, b as Address),
  };
  try {
    clock.set(fromLocal(addDays(day, -40), 9 * 60));
    const karim = await fictionalDriver(platform, {
      firstName: 'Karim',
      lastName: 'Essai',
      car: { ...CARS[0], plate: 'ES-207-AI' } as any,
      bio: 'Départs matinaux et aéroports. Siège enfant sur demande.',
    });
    const sonia = await fictionalDriver(platform, { firstName: 'Sonia', base: P.nation, car: { ...CARS[2] } });
    const yanis = await fictionalDriver(platform, { firstName: 'Yanis', base: P.opera, car: { ...CARS[1] } });
    step();
    const asKarim = { accountId: karim.id };
    // Karim travaille aussi le dimanche dans l'essai, sinon le parcours échouerait un jour sur sept.
    const { driver } = await platform.run('driver.get', {}, asKarim);
    const weekly = driver.weekly.map(() => [[330, 1_380]]);
    for (const d of [karim, sonia, yanis]) await platform.run('driver.schedule', { weekly, exceptions: {} }, { accountId: d.id });
    await platform.run('driver.relays', { slugs: [sonia.slug, yanis.slug] }, asKarim);
    await platform.run('driver.tariff', { ...driver.tariff, base: 900, perKm: 175, minimum: 2_400 }, asKarim);
    const client = async (firstName: string, phone: string) => {
      const { accountId } = await platform.run('account.register', {
        firstName,
        lastName: 'Essai',
        phone,
        kind: 'person',
        invitedBy: karim.slug,
      });
      await mark(platform, accountId);
      return accountId;
    };
    const claire = await client('Claire', '+33639980801');
    const paul = await client('Paul', '+33639980802');
    const hotel = await fictionalCompany(platform);
    await platform.run(
      'me.client',
      { sights: true, offers: true, relayApproved: true, music: 'soft', temperature: 21 },
      { accountId: claire },
    );
    await platform.run(
      'places.save',
      { label: 'Maison', address: P.vincennes.label, lat: P.vincennes.lat, lon: P.vincennes.lon },
      { accountId: claire },
    );
    await platform.run(
      'places.save',
      { label: 'Bureau', address: P.defense.label, lat: P.defense.lat, lon: P.defense.lon },
      { accountId: claire },
    );
    await fictionalPartner(platform, P.defense);
    await platform.run('driver.save', { usualHourly: 2_150 }, asKarim);
    step();

    const who = { claire, paul, hotel };
    const by = { karim, sonia, yanis };
    const book = async (
      accountId: string,
      from: Address,
      to: Address,
      pickupAt: string,
      driverId: string,
      passengerName?: string,
    ) => {
      const quote = await platform.run('quotes.create', { from, to, pickupAt, driverId }, { accountId });
      return platform.run(
        'rides.create',
        {
          quoteId: quote.id,
          options: { passengers: 1, bags: 1, electric: false },
          passengerName,
          payMethod: 'onboard',
          relayAllowed: true,
        },
        { accountId },
      );
    };
    const accept = async (driverId: string, rideId: string) => {
      const list = await platform.run('driver.proposals', {}, { accountId: driverId });
      const p = list.find((x) => x.ride.id === rideId);
      if (p) await platform.run('proposals.accept', { id: p.id }, { accountId: driverId });
    };
    for (const t of HISTORY) {
      const pickupAt = fromLocal(addDays(day, -t.ago), t.hour * 60 + (t.minute ?? 0));
      clock.set(addMin(pickupAt, -(t.early ?? 1) * 1_440 + 130));
      const ride = await book(who[t.who], P[t.from], P[t.to], pickupAt, karim.id, t.passenger);
      // La demande passe de confrère en confrère, dans l'ordre fixé par Karim, jusqu'à celui qui la prend.
      for (const d of [karim, sonia, yanis]) {
        if (d === by[t.by]) break;
        const [p] = await platform.run('driver.proposals', {}, { accountId: d.id });
        await platform.run('proposals.decline', { id: p.id }, { accountId: d.id });
      }
      const driverId = by[t.by].id;
      await accept(driverId, ride.id);
      const as = { accountId: driverId };
      clock.set(addMin(pickupAt, -24));
      await platform.run('driver.advance', { id: ride.id, to: 'approaching' }, as);
      clock.set(addMin(pickupAt, -4));
      await platform.run('driver.advance', { id: ride.id, to: 'arrived' }, as);
      clock.set(addMin(pickupAt, 2 + (t.wait ?? 0)));
      await platform.run('driver.advance', { id: ride.id, to: 'onboard' }, as);
      clock.set(addMin(pickupAt, 2 + (t.wait ?? 0) + Math.round(ride.durationS / 60)));
      await platform.run(
        'driver.complete',
        { id: ride.id, method: t.who === 'hotel' ? 'invoice' : 'card', paid: t.who !== 'hotel', waiveWaiting: false },
        as,
      );
      step();
    }

    // Une course confirmée dans environ 3 heures, puis une demande encore sans réponse pour le lendemain.
    clock.set(null);
    let soon = nextSlot(clock.now(), 180);
    // Karim doit rester libre à 8 h, l'heure du trajet habituel que l'essai propose de réserver : sinon, l'après-midi.
    const usual = nextSameHour(clock.now(), fromLocal(day, 480), PARAMS.booking.minNoticeMin + 5);
    if (Math.abs(minutesTo(soon, usual)) < 120) soon = fromLocal(local(soon).date, 14 * 60);
    const next = await book(claire, P.vincennes, P.lyon, soon, karim.id);
    await accept(karim.id, next.id);
    step();
    await book(paul, P.montreuil, P.orly, fromLocal(addDays(local(clock.now()).date, 1), 9 * 60 + 30), karim.id);
    step();
    // Les notifications des courses passées sont lues : seules les dernières restent à découvrir.
    for (const id of [claire, paul, karim.id, sonia.id, hotel])
      await platform.work(null, async (ctx) => {
        for (const n of await ctx.tx.find('notice', { accountId: id, read: false }))
          if (ms(n.at) < ms(start) - 60_000) await ctx.tx.update('notice', n.id, { read: true });
      });
    await platform.run('ops.overview', {}, ops);
    return [
      { id: claire, name: 'Claire', role: 'client' },
      { id: karim.id, name: 'Karim', role: 'driver' },
      { id: hotel, name: 'Hôtel des Rives', role: 'company' },
    ];
  } finally {
    clock.set(null);
    platform.ports.geo = geo;
  }
}

/** Prochain départ possible dans la journée d'essai, arrondi aux 5 minutes et gardé entre 6 h et 21 h. */
export function nextSlot(now: string, inMin: number): string {
  const at = local(addMin(now, inMin));
  const rounded = Math.ceil(at.minuteOfDay / 5) * 5;
  if (rounded >= 360 && rounded <= 1_260) return fromLocal(at.date, rounded);
  const sameDay = rounded < 360 && minutesTo(now, fromLocal(at.date, 480)) >= PARAMS.booking.minNoticeMin;
  return fromLocal(sameDay ? at.date : addDays(at.date, 1), 480);
}
const minutesTo = (a: string, b: string) => (ms(b) - ms(a)) / 60_000;
