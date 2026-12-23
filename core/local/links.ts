import { fail } from '../api/errors.ts';
import { complete, confirm } from '../api/flow.ts';
import type { Platform } from '../api/index.ts';
import { type DriverCard, driverCard, must, myDriver, notify, type Ride, vehicleOf } from '../api/lib.ts';
import { clientByPhone } from '../api/operations/driver.ts';
import { roughRoute } from '../domain/geo.ts';
import { pack, unpack } from '../domain/links.ts';
import type { Tariff } from '../domain/params.ts';
import { price, takeRate } from '../domain/pricing.ts';

/**
 * Échanges entre deux téléphones sans serveur.
 * Le chauffeur partage sa carte, le client renvoie une demande, le chauffeur renvoie sa réponse.
 * Chaque demande porte un secret que la réponse doit rendre : une réponse forgée est refusée.
 */
type CardLink = {
  v: 1;
  id: string;
  slug: string;
  name: string;
  legal: string;
  registry: string;
  phone: string | null;
  car: { make: string; model: string; color: string; energy: string; seats: number; bags: number };
  tariff: Tariff;
  bio: string;
  base: { label: string; lat: number; lon: number } | null;
  pay: string | null;
};
type RequestLink = {
  v: 1;
  to: string;
  ride: Pick<
    Ride,
    | 'id'
    | 'token'
    | 'number'
    | 'from'
    | 'to'
    | 'pickupAt'
    | 'distanceM'
    | 'durationS'
    | 'estimated'
    | 'options'
    | 'price'
    | 'payMethod'
    | 'createdAt'
  >;
  who: { firstName: string; lastName: string; phone: string };
};
type AnswerLink = { v: 1; id: string; token: string; accepted: boolean; card: DriverCard | null; reason: string | null };

export async function cardLink(platform: Platform, driverId: string): Promise<string> {
  return platform.work(driverId, async (ctx) => {
    const d = await myDriver(ctx);
    const v =
      (await vehicleOf(ctx, d.id)) ??
      fail('documents_missing', { message: 'Renseignez votre véhicule avant de partager votre page.' });
    const account = await must(ctx, 'account', d.id);
    const card: CardLink = {
      v: 1,
      id: d.id,
      slug: d.slug,
      name: d.displayName,
      legal: d.legalName,
      registry: d.registryNumber,
      phone: account.phone,
      car: { make: v.make, model: v.model, color: v.color, energy: v.energy, seats: v.seats, bags: v.bags },
      tariff: d.tariff,
      bio: d.bio,
      base: d.base,
      pay: d.payLink,
    };
    return pack('card', card);
  });
}

/** Enregistre la carte d'un chauffeur reçue par lien, et la met à jour si elle existe déjà. */
export async function openCard(platform: Platform, text: string): Promise<{ driverId: string; slug: string; mine: boolean }> {
  const link = await unpack(text);
  if (link?.kind !== 'card') return fail('link_unreadable');
  const c = link.content as CardLink;
  return platform.work(null, async (ctx) => {
    const known = await ctx.tx.get('driver', c.id);
    if (known && !known.remote) return { driverId: known.id, slug: known.slug, mine: true };
    const [first, ...rest] = c.name.split(' ');
    const account = { firstName: first, lastName: rest.join(' '), phone: c.phone };
    const driver = {
      slug: c.slug,
      displayName: c.name,
      legalName: c.legal,
      registryNumber: c.registry,
      base: c.base,
      bio: c.bio,
      payLink: c.pay,
      tariff: c.tariff,
    };
    const vehicle = { ...c.car, plate: '' };
    if (known) {
      await ctx.tx.update('account', c.id, account);
      await ctx.tx.update('driver', c.id, driver);
      const v = await vehicleOf(ctx, c.id);
      if (v) await ctx.tx.update('vehicle', v.id, vehicle);
    } else {
      await ctx.tx.insert('account', {
        id: c.id,
        email: null,
        passwordHash: null,
        roles: [],
        status: 'active',
        fictional: false,
        createdAt: ctx.now,
        ...account,
      });
      await ctx.tx.insert('driver', {
        id: c.id,
        legalForm: 'company',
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
        commitment: null,
        remote: true,
        lastServedAt: null,
        createdAt: ctx.now,
        ...driver,
      });
      await ctx.tx.insert('vehicle', { id: ctx.id(), driverId: c.id, ...vehicle });
    }
    return { driverId: c.id, slug: c.slug, mine: false };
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
    const content: RequestLink = {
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
        payMethod: r.payMethod,
        createdAt: r.createdAt,
      },
      who: { firstName, lastName: rest.join(' '), phone: r.passenger.phone ?? '' },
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
  const link = await unpack(text);
  if (link?.kind !== 'request') return fail('link_unreadable');
  const { to, ride: r, who } = link.content as RequestLink;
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
      passenger: { name: `${who.firstName} ${who.lastName}`.trim(), phone: who.phone || null },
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
      co2G: 0,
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
    const content: AnswerLink = {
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
  const link = await unpack(text);
  if (link?.kind !== 'answer') return fail('link_unreadable');
  const a = link.content as AnswerLink;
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
