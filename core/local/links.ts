import { fail } from '../api/errors.ts';
import { complete, confirm } from '../api/flow.ts';
import type { Platform } from '../api/index.ts';
import { driverCard, must, myDriver, notify, type Ride, vehicleOf } from '../api/lib.ts';
import { phoneField } from '../api/operations/account.ts';
import { address, options } from '../api/operations/booking.ts';
import { clientByPhone } from '../api/operations/driving.ts';
import { type Infer, type Schema, s } from '../api/schema.ts';
import { roughRoute } from '../domain/geo.ts';
import { type LinkKind, pack, unpack } from '../domain/links.ts';
import type { Tariff } from '../domain/params.ts';
import { price, takeRate } from '../domain/pricing.ts';

/**
 * Échanges entre deux téléphones sans serveur.
 * Le chauffeur partage sa carte, le client renvoie une demande, le chauffeur renvoie sa réponse.
 * Chaque demande porte un secret que la réponse doit rendre : une réponse forgée est refusée.
 */
const ENERGIES = ['electric', 'hybrid', 'plugin', 'thermal'] as const;
const id = () => s.text({ min: 10, max: 40, pattern: /^\w+$/ });
const secure = () => s.text({ max: 300, pattern: /^https:\/\/\S+$/ });
const cents = (max = 200_000) => s.int(0, max);
const short = (max = 60) => s.text({ min: 0, max });

/**
 * Carte réduite au nécessaire et sans noms de champs : le code à scanner doit rester lisible par tous les téléphones.
 * Le contenu d'un lien vient de l'extérieur : il est contrôlé comme une requête reçue par le serveur.
 */
const CARD = s.tuple([
  s.int(1, 1),
  id(),
  s.text({ max: 60, pattern: /^[a-z0-9-]+$/ }),
  s.text({ max: 60 }),
  s.orNull(phoneField()),
  s.tuple([short(40), short(40), short(30), s.int(0, 3), s.int(1, 8), s.int(0, 10)]),
  s.tuple([cents(5_000), cents(1_000), cents(300), cents(20_000), s.int(0, 100), cents(300), s.int(0, 60)]),
  s.orNull(secure()),
]);
const REQUEST = s.obj({
  v: s.int(1, 1),
  to: id(),
  ride: s.obj({
    id: id(),
    token: id(),
    number: short(20),
    from: address(),
    to: address(),
    pickupAt: s.when(),
    distanceM: s.int(0, 2_000_000),
    durationS: s.int(0, 172_800),
    estimated: s.bool(),
    options: options(),
    price: cents(),
    payMethod: s.oneOf(['onboard', 'link']),
    createdAt: s.when(),
  }),
  who: s.obj({ firstName: short(), lastName: short(), phone: phoneField() }),
});
const ANSWER = s.obj({
  v: s.int(1, 1),
  id: id(),
  token: id(),
  accepted: s.bool(),
  reason: s.orNull(short(200)),
  card: s.orNull(
    s.obj({
      id: id(),
      slug: short(),
      name: short(),
      phone: s.orNull(phoneField()),
      car: short(90),
      color: short(30),
      plate: short(15),
      energy: s.oneOf(ENERGIES),
      seats: s.int(1, 8),
      registryNumber: short(),
      legalName: short(120),
      siren: short(9),
      address: short(200),
      payLink: s.orNull(secure()),
    }),
  ),
});

async function read<T>(text: string, kind: LinkKind, schema: Schema<T>): Promise<T> {
  const link = await unpack(text);
  if (link?.kind !== kind) return fail('link_unreadable');
  try {
    return schema.parse(link.content, '');
  } catch {
    return fail('link_unreadable');
  }
}

export async function cardLink(platform: Platform, driverId: string): Promise<string> {
  return platform.work(driverId, async (ctx) => {
    const d = await myDriver(ctx);
    const v =
      (await vehicleOf(ctx, d.id)) ??
      fail('documents_missing', { message: 'Renseignez votre véhicule avant de partager votre page.' });
    const account = await must(ctx, 'account', d.id);
    const t = d.tariff as Tariff;
    const card: Infer<typeof CARD> = [
      1,
      d.id,
      d.slug,
      d.displayName,
      account.phone,
      [v.make, v.model, v.color, ENERGIES.indexOf(v.energy as (typeof ENERGIES)[number]), v.seats, v.bags],
      [t.base, t.perKm, t.perMin, t.minimum, Math.round(t.nightRate * 100), t.waitingPerMin, t.freeWaitingMin],
      d.payLink || null,
    ];
    return pack('card', card);
  });
}

/** Enregistre la carte d'un chauffeur reçue par lien, et la met à jour si elle existe déjà. */
export async function openCard(platform: Platform, text: string): Promise<{ driverId: string; slug: string; mine: boolean }> {
  const [, id, slug, name, phone, car, prices, pay] = await read(text, 'card', CARD);
  return platform.work(null, async (ctx) => {
    const known = await ctx.tx.get('driver', id);
    if (known && !known.remote) return { driverId: known.id, slug: known.slug, mine: true };
    const [first, ...rest] = name.split(' ');
    const account = { firstName: first, lastName: rest.join(' '), phone };
    const [base, perKm, perMin, minimum, night, waitingPerMin, freeWaitingMin] = prices;
    const tariff: Tariff = { base, perKm, perMin, minimum, nightRate: night / 100, waitingPerMin, freeWaitingMin };
    const driver = { slug, displayName: name, payLink: pay, tariff };
    const [make, model, color, energy, seats, bags] = car;
    const vehicle = { make, model, color, energy: ENERGIES[energy], seats, bags, plate: '' };
    if (known) {
      await ctx.tx.update('account', id, account);
      await ctx.tx.update('driver', id, driver);
      const v = await vehicleOf(ctx, id);
      if (v) await ctx.tx.update('vehicle', v.id, vehicle);
    } else {
      await ctx.tx.insert('account', {
        id,
        email: null,
        passwordHash: null,
        roles: [],
        status: 'active',
        fictional: false,
        createdAt: ctx.now,
        ...account,
      });
      await ctx.tx.insert('driver', {
        id,
        legalName: '',
        legalForm: 'company',
        registryNumber: '',
        base: null,
        bio: '',
        siren: '',
        vatRegime: 'normal',
        vtcCard: '',
        address: '',
        status: 'verified',
        statusReason: null,
        acceptsNetwork: false,
        paused: false,
        weekly: Array.from({ length: 7 }, () => [[0, 1_440]]),
        exceptions: {},
        relayIds: [],
        position: null,
        usualHourly: null,
        standing: null,
        socialRate: null,
        commitment: null,
        remote: true,
        lastServedAt: null,
        createdAt: ctx.now,
        ...driver,
      });
      await ctx.tx.insert('vehicle', {
        id: ctx.id(),
        driverId: id,
        ...vehicle,
        fuel: null,
        per100: null,
        odometer: null,
        checkedAt: null,
      });
    }
    return { driverId: id, slug, mine: false };
  });
}

/** Lien de demande à envoyer au chauffeur, après une réservation auprès d'un chauffeur distant. */
export async function requestLink(
  platform: Platform,
  clientId: string,
  rideId: string,
): Promise<{ link: string; phone: string | null; driver: string }> {
  return platform.work(clientId, async (ctx) => {
    const r = await must(ctx, 'ride', rideId);
    if (r.clientId !== clientId || !r.remote || !r.chosenDriverId) return fail('not_found');
    const [firstName, ...rest] = r.passenger.name.split(' ');
    const content: Infer<typeof REQUEST> = {
      v: 1,
      to: r.chosenDriverId,
      ride: {
        id: r.id,
        token: r.token,
        number: r.number,
        from: r.from,
        to: r.to,
        pickupAt: r.pickupAt,
        distanceM: r.distanceM,
        durationS: r.durationS,
        estimated: r.estimated,
        options: r.options,
        price: r.price,
        payMethod: r.payMethod as 'onboard' | 'link',
        createdAt: r.createdAt,
      },
      who: { firstName, lastName: rest.join(' '), phone: r.passenger.phone as string },
    };
    const driver = await must(ctx, 'driver', r.chosenDriverId);
    return {
      link: await pack('request', content),
      phone: (await must(ctx, 'account', driver.id)).phone,
      driver: driver.displayName,
    };
  });
}

/** Ouvre une demande sur le téléphone du chauffeur : elle rejoint ses demandes en attente. */
export async function openRequest(platform: Platform, driverId: string, text: string): Promise<{ rideId: string }> {
  const { to, ride: r, who } = await read(text, 'request', REQUEST);
  if (to !== driverId) return fail('forbidden', { message: 'Cette demande s’adresse à un autre chauffeur.' });
  const route = await platform.ports.geo.route(r.from, r.to).catch(() => roughRoute(r.from, r.to));
  return platform.work(driverId, async (ctx) => {
    const driver = await myDriver(ctx, true);
    if (await ctx.tx.get('ride', r.id)) return { rideId: r.id };
    if (r.pickupAt <= ctx.now) return fail('too_soon', { message: 'L’heure de départ de cette demande est déjà passée.' });
    const client = await clientByPhone(ctx, driver, who);
    const origin = client.originDriverId === driver.id ? 'own' : 'peer';
    await ctx.tx.insert('ride', {
      ...r,
      clientId: client.id,
      passenger: { name: `${who.firstName} ${who.lastName}`.trim(), phone: who.phone },
      line: route.line,
      detail: price({
        tariff: driver.tariff,
        distanceM: r.distanceM,
        durationS: r.durationS,
        pickupAt: r.pickupAt,
        takeRate: takeRate(origin),
      }),
      tariff: driver.tariff,
      company: false,
      originKind: origin,
      originDriverId: client.originDriverId,
      chosenDriverId: driver.id,
      relayAllowed: false,
      relayAsked: false,
      driverId: null,
      driverCard: null,
      status: 'requested',
      times: { requested: r.createdAt },
      reason: null,
      cancelFee: 0,
      paid: false,
      waitedMin: 0,
      waitingFee: 0,
      fundCredit: 0,
      split: null,
      energy: null,
      emptyM: 0,
      carbon: null,
      safety: null,
      remote: true,
    });
    // Sans serveur, la demande n'expire qu'à l'heure du départ : le client attend une réponse par message.
    await ctx.tx.insert('proposal', {
      id: ctx.id(),
      rideId: r.id,
      driverId: driver.id,
      rank: 1,
      reason: 'chosen',
      approachKm: 0,
      sentAt: ctx.now,
      expiresAt: r.pickupAt,
      answer: 'pending',
      answeredAt: null,
    });
    return { rideId: r.id };
  });
}

/** Lien de réponse à renvoyer au client, une fois la demande acceptée ou refusée. */
export async function answerLink(
  platform: Platform,
  driverId: string,
  rideId: string,
): Promise<{ link: string; phone: string | null; client: string; accepted: boolean }> {
  return platform.work(driverId, async (ctx) => {
    const r = await must(ctx, 'ride', rideId);
    const accepted = r.driverId === driverId;
    const declined = (await ctx.tx.find('proposal', { rideId: r.id, driverId, answer: 'declined' }, { limit: 1 })).length > 0;
    if (r.chosenDriverId !== driverId || !r.remote || (!accepted && !declined)) return fail('wrong_state');
    const content: Infer<typeof ANSWER> = {
      v: 1,
      id: r.id,
      token: r.token,
      accepted,
      card: accepted ? await driverCard(ctx, await myDriver(ctx)) : null,
      reason: r.reason,
    };
    return { link: await pack('answer', content), phone: r.passenger.phone, client: r.passenger.name, accepted };
  });
}

/** Ouvre la réponse du chauffeur sur le téléphone du client. */
export async function openAnswer(platform: Platform, text: string): Promise<{ rideId: string; accepted: boolean }> {
  const a = await read(text, 'answer', ANSWER);
  return platform.work(null, async (ctx) => {
    const ride = await ctx.tx.get('ride', a.id, { lock: true });
    if (!ride || ride.token !== a.token || !ride.chosenDriverId)
      return fail('not_found', { message: 'Cette réponse ne correspond à aucune demande de ce téléphone.' });
    if (ride.status !== 'requested') return { rideId: ride.id, accepted: ride.status === 'confirmed' };
    for (const p of await ctx.tx.find('proposal', { rideId: ride.id, answer: 'pending' }))
      await ctx.tx.update('proposal', p.id, { answer: a.accepted ? 'accepted' : 'declined', answeredAt: ctx.now });
    if (a.accepted && a.card) {
      await confirm(ctx, ride, await must(ctx, 'driver', ride.chosenDriverId));
      await ctx.tx.update('ride', ride.id, { driverCard: a.card, energy: a.card.energy });
    } else {
      await ctx.tx.update('ride', ride.id, {
        status: 'unassigned',
        reason: a.reason,
        times: { ...ride.times, unassigned: ctx.now },
      });
      await notify(ctx, ride.clientId, 'unassigned', { number: ride.number, pickupAt: ride.pickupAt }, ride.id);
    }
    return { rideId: ride.id, accepted: a.accepted };
  });
}

/** Sans serveur, le téléphone du client ne voit pas la fin de la course : le client la confirme lui-même. */
export async function finishRemote(platform: Platform, clientId: string, rideId: string): Promise<void> {
  await platform.work(clientId, async (ctx) => {
    const ride = await must(ctx, 'ride', rideId, true);
    if (ride.clientId !== clientId || !ride.remote || ride.status !== 'confirmed') fail('wrong_state');
    if (ride.pickupAt > ctx.now) fail('wrong_state', { message: 'La course n’a pas encore commencé.' });
    const at = { ...ride, times: { ...ride.times, arrived: ride.pickupAt, onboard: ride.pickupAt } } as Ride;
    await complete(ctx, at, { method: 'card', paid: true, waiveWaiting: true });
  });
}
