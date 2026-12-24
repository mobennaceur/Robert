import { missing } from '../domain/compliance.ts';
import { PARAMS } from '../domain/params.ts';
import { price, takeRate } from '../domain/pricing.ts';
import { local } from '../domain/time.ts';
import type { Place, Profile, RouteInfo } from '../live/protocol.ts';
import type { RideStep } from '../live/state.ts';
import { complete } from './flow.ts';
import { driverCard, notify, originOf, type Ride, rideNumber, vehicleOf } from './lib.ts';
import type { Ctx } from './op.ts';

/**
 * Relie le monde temps réel à la base. Une course prise sur la carte devient une course comme les autres :
 * elle figure dans l'historique du client, dans les revenus du chauffeur, et produit sa facture.
 * Aucune position n'est écrite.
 */
type LiveMark = Pick<RideStep, 'kind' | 'signal' | 'sponsor' | 'state' | 'at'>;
const markOf = (ride: Ride) => (ride.options as { live?: LiveMark }).live;

/** Personne reconnue par sa session. Son nom, sa voiture et ses droits viennent de la base, jamais du téléphone. */
export async function livePerson(ctx: Ctx, asked: Profile): Promise<Profile | string> {
  const { me } = ctx;
  if (asked.role === 'client') {
    const client = me.roles.includes('client') ? await ctx.tx.get('client', me.id) : null;
    if (!client) return 'Ce compte n’a pas d’espace client.';
    return {
      role: 'client',
      name: me.firstName,
      phone: me.phone ?? undefined,
      doorCheck: asked.doorCheck,
      origin: { byDriver: client.originKind === 'driver' ? client.originDriverId : null },
      reachable: (await ctx.tx.find('push', { accountId: me.id })).length > 0,
    };
  }
  const driver = me.roles.includes('driver') ? await ctx.tx.get('driver', me.id) : null;
  const car = driver && (await vehicleOf(ctx, driver.id));
  if (!driver || !car) return 'Complétez d’abord votre dossier de chauffeur dans « Mon activité ».';
  const documents = await ctx.tx.find('document', { driverId: driver.id });
  const valid = driver.status === 'verified' && !missing(documents, local(ctx.now).date).length;
  const { base } = driver;
  return {
    role: 'driver',
    name: me.firstName,
    phone: me.phone ?? undefined,
    note: asked.note,
    home: base ? { label: base.label, lat: base.lat, lon: base.lon } : asked.home,
    car: {
      model: `${car.make} ${car.model}`.trim(),
      color: car.color,
      plate: car.plate,
      electric: car.energy === 'electric',
      seats: car.seats,
    },
    blocked: valid
      ? undefined
      : 'Votre dossier doit être vérifié, avec des pièces en cours de validité, avant de prendre la route.',
  };
}

/** Enregistre une étape. L'hôte attend cet enregistrement avant de l'annoncer aux deux téléphones. */
export async function recordStep(ctx: Ctx, step: RideStep): Promise<void> {
  if (step.state === 'approach') return begin(ctx, step);
  const ride = await ctx.tx.get('ride', step.id, { lock: true });
  if (!ride || !markOf(ride)) return;
  const options = { ...ride.options, live: { ...markOf(ride), state: step.state, at: step.at } };
  const at = new Date(step.at).toISOString();
  if (step.state === 'arrived' || step.state === 'onboard') {
    await ctx.tx.update('ride', ride.id, { status: step.state, options, times: { ...ride.times, [step.state]: at } });
    const card = ride.driverCard;
    if (step.state === 'arrived')
      await notify(ctx, ride.clientId, 'live_arrived', { driver: card.name, car: card.car, plate: card.plate }, ride.id);
  } else if (step.state === 'door') await ctx.tx.update('ride', ride.id, { options });
  else if (step.state === 'cancelled') {
    await ctx.tx.update('ride', ride.id, { status: 'cancelled', options, times: { ...ride.times, cancelled: at } });
    // Celui qui n'a pas annulé est prévenu, même si son téléphone est rangé.
    if (step.by === 'driver') await notify(ctx, ride.clientId, 'live_withdrawn', { driver: ride.driverCard.name }, ride.id);
    else if (step.by === 'client')
      await notify(ctx, step.driverId, 'live_cancelled', { client: ride.passenger.name.split(' ')[0] }, ride.id);
  } else {
    await ctx.tx.update('ride', ride.id, { options });
    // Le prix de la carte est ferme : l'attente à la prise en charge n'y ajoute rien.
    await complete(ctx, { ...ride, options } as Ride, { method: 'onboard', paid: false, waiveWaiting: true });
  }
}

async function begin(ctx: Ctx, step: RideStep) {
  const client = await ctx.tx.get('client', step.clientId);
  const driver = await ctx.tx.get('driver', step.driverId);
  const account = await ctx.tx.get('account', step.clientId);
  if (!client || !driver || !account) throw new Error('course sans client ou sans chauffeur');
  if (!client.originKind) {
    const origin = { originKind: 'robert', originDriverId: null, originSince: ctx.now };
    await ctx.tx.update('client', client.id, origin);
    Object.assign(client, origin);
  }
  const card = await driverCard(ctx, driver);
  const [distanceM, durationS] = [Math.round(step.route.meters), Math.round(step.route.seconds)];
  const origin = originOf(client, driver.id);
  const full = price({ tariff: PARAMS.defaultTariff, distanceM, durationS, pickupAt: ctx.now, takeRate: takeRate('robert') });
  const at = new Date(step.at).toISOString();
  const { kind, signal, sponsor, state } = step;
  await ctx.tx.insert('ride', {
    id: step.id,
    number: rideNumber(ctx.now, step.id),
    token: ctx.id(),
    clientId: client.id,
    passenger: { name: `${account.firstName} ${account.lastName}`.trim(), phone: account.phone },
    from: step.from,
    to: step.to,
    pickupAt: at,
    distanceM,
    durationS,
    line: step.route.line,
    estimated: !!step.route.estimated,
    options: { passengers: 1, bags: 0, electric: false, live: { kind, signal, sponsor, state, at: step.at } },
    price: step.price,
    detail: { ...full, floor: full.floor + step.price - full.total, total: step.price },
    tariff: PARAMS.defaultTariff,
    company: false,
    originKind: origin,
    originDriverId: client.originDriverId,
    chosenDriverId: driver.id,
    relayAllowed: false,
    relayAsked: false,
    driverId: driver.id,
    driverCard: card,
    status: 'approaching',
    times: { requested: at, confirmed: at, approaching: at },
    reason: null,
    cancelFee: 0,
    payMethod: 'onboard',
    paid: false,
    waitedMin: 0,
    waitingFee: 0,
    fundCredit: 0,
    split: null,
    energy: card.energy,
    emptyM: 0,
    carbon: null,
    safety: null,
    remote: false,
    createdAt: at,
  });
  await notify(ctx, client.id, 'live_approach', { driver: card.name, car: card.car, plate: card.plate }, step.id);
}

/** Courses en cours au dernier arrêt du serveur. Une course oubliée depuis plus de six heures n'est pas reprise. */
export async function openSteps(ctx: Ctx): Promise<{ step: RideStep; client: Profile; driver: Profile }[]> {
  const rides = await ctx.tx.find('ride', { status: { in: ['approaching', 'arrived', 'onboard'] } });
  const out: { step: RideStep; client: Profile; driver: Profile }[] = [];
  for (const r of rides) {
    const live = markOf(r);
    if (!live || Date.parse(ctx.now) - live.at > 6 * 3_600_000 || !r.driverId) continue;
    const route: RouteInfo = { line: r.line, meters: r.distanceM, seconds: r.durationS, estimated: r.estimated };
    const card = r.driverCard;
    const [model, color, plate] = [card.car, card.color, card.plate];
    out.push({
      step: { id: r.id, ...live, clientId: r.clientId, driverId: r.driverId, from: r.from, to: r.to, route, price: r.price },
      client: { role: 'client', name: r.passenger.name.split(' ')[0], phone: r.passenger.phone ?? undefined, doorCheck: true },
      driver: {
        role: 'driver',
        name: card.name,
        phone: card.phone ?? undefined,
        car: { model, color, plate, electric: card.energy === 'electric', seats: card.seats },
      },
    });
  }
  return out;
}

/** Commerces actifs qui participent au trajet de leurs clients. */
export async function livePlaces(ctx: Ctx): Promise<Place[]> {
  const partners = await ctx.tx.find('partner', { active: true, fictional: false });
  return partners
    .filter((p) => p.contribution > 0)
    .map((p) => ({ id: p.id, name: p.name, what: p.category, at: [p.lon, p.lat], amount: p.contribution, label: p.address }));
}

/** Paires déjà conduites : un client retrouve ses chauffeurs en tête de ses propositions. */
export async function metBefore(ctx: Ctx, clientId: string): Promise<string[]> {
  const rides = await ctx.tx.find('ride', { clientId, status: 'completed' }, { only: ['driverId'], limit: 200 });
  return [...new Set(rides.map((r) => `${clientId}|${r.driverId}`))];
}
