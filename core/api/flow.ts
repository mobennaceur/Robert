import { type DocumentState, documentLabel, missing } from '../domain/compliance.ts';
import { answerBy, type Candidate, rank } from '../domain/dispatch.ts';
import { invoiceNumber, totals } from '../domain/invoice.ts';
import { euros } from '../domain/notices.ts';
import { PARAMS } from '../domain/params.ts';
import { split, takeRate, waitingFee } from '../domain/pricing.ts';
import { cancelFee, waitedMin } from '../domain/ride.ts';
import { fits } from '../domain/schedule.ts';
import { addMonths, local, minutesBetween } from '../domain/time.ts';
import { footprint } from '../green/carbon.ts';
import type { Row } from '../store/schema.ts';
import {
  ACTIVE,
  type Client,
  type Driver,
  driverCard,
  groupBy,
  notify,
  notifyOperators,
  originOf,
  promised,
  type Ride,
} from './lib.ts';
import type { Ctx } from './op.ts';
import { forgetDrives } from './operations/drive.ts';
import { remindDeadlines } from './operations/life.ts';
import { endShares, tidySafety } from './operations/safe.ts';
import { creditRide, settleChallenge, settleMissions } from './points.ts';
import { energyCardOf, refreshStanding, type Standing } from './standing.ts';

/** Ce qu'il faut savoir d'un chauffeur pour lui proposer une course. */
type Facts = { documents: DocumentState[]; vehicle: Row<'vehicle'> | undefined; rides: Awaited<ReturnType<typeof promised>> };

/** Lit ces informations pour plusieurs chauffeurs en trois requêtes, quel que soit leur nombre. */
async function learn(ctx: Ctx, driverIds: string[], around: string): Promise<(id: string) => Facts> {
  const among = { driverId: { in: driverIds } };
  const documents = groupBy(
    await ctx.tx.find('document', among, { only: ['driverId', 'kind', 'status', 'expiresOn'] }),
    (d) => d.driverId,
  );
  const vehicles = groupBy(await ctx.tx.find('vehicle', among), (v) => v.driverId);
  const rides = groupBy(await promised(ctx, driverIds, around), (r) => r.driverId);
  return (id) => ({ documents: documents.get(id) ?? [], vehicle: vehicles.get(id)?.[0], rides: rides.get(id) ?? [] });
}

/** Kilomètres d'approche si le chauffeur peut prendre la course, sinon null. */
function approach(driver: Driver, facts: Facts, ride: Ride, network: boolean): number | null {
  if (driver.remote) return 0;
  if (driver.status !== 'verified' || driver.paused || (network && !driver.acceptsNetwork)) return null;
  // Mettre en relation un chauffeur non habilité est un délit : les pièces sont contrôlées à la date de la course.
  if (missing(facts.documents, local(ride.pickupAt).date).length) return null;
  const { vehicle } = facts;
  if (!vehicle || vehicle.seats < ride.options.passengers || vehicle.bags < ride.options.bags) return null;
  if (ride.options.electric && vehicle.energy !== 'electric') return null;
  const fit = fits({
    weekly: driver.weekly,
    exceptions: driver.exceptions,
    base: driver.base ?? undefined,
    rides: facts.rides,
    wanted: ride,
  });
  return fit.ok ? fit.approachKm : null;
}

/**
 * Premier candidat pas encore sollicité, selon les règles publiées (ADR 0008) : le chauffeur demandé, ses confrères dans
 * l'ordre qu'il a choisi, puis le réseau. Le réseau n'est lu que si personne d'autre ne convient.
 */
async function nextCandidate(ctx: Ctx, ride: Ride, tried: Set<string>): Promise<Candidate | undefined> {
  const chosen = ride.chosenDriverId ? await ctx.tx.get('driver', ride.chosenDriverId) : undefined;
  const relays: string[] = ride.relayAllowed ? (chosen?.relayIds ?? []).slice(0, PARAMS.dispatch.maxRelays) : [];
  for (const id of new Set([ride.chosenDriverId, ...relays])) {
    if (!id || tried.has(id)) continue;
    const driver = id === chosen?.id ? chosen : await ctx.tx.get('driver', id);
    if (!driver) continue;
    const km = approach(driver, (await learn(ctx, [id], ride.pickupAt))(id), ride, false);
    if (km !== null) return { driverId: id, reason: id === chosen?.id ? 'chosen' : 'relay', approachKm: km };
  }
  if (chosen && !ride.relayAllowed) return undefined;
  const drivers = (await ctx.tx.find('driver', { status: 'verified', acceptsNetwork: true, paused: false })).filter(
    (d) => !tried.has(d.id),
  );
  const facts = await learn(
    ctx,
    drivers.map((d) => d.id),
    ride.pickupAt,
  );
  const [first] = rank(
    drivers.flatMap((d) => {
      const km = approach(d, facts(d.id), ride, true);
      return km === null ? [] : [{ driverId: d.id, approachKm: km, lastServedAt: d.lastServedAt }];
    }),
  );
  return first && { driverId: first.driverId, reason: 'network', approachKm: first.approachKm };
}

/** Présente la course au candidat suivant. Sans candidat, elle passe au pilotage, qui garantit une solution. */
export async function propose(ctx: Ctx, ride: Ride): Promise<void> {
  const past = await ctx.tx.find('proposal', { rideId: ride.id });
  if (past.some((p) => p.answer === 'pending')) return;
  const tried = new Set(past.map((p) => p.driverId));
  const next = await nextCandidate(ctx, ride, tried);
  const client = await ctx.tx.get('client', ride.clientId);
  const relayAsked = ride.relayAsked || (!!ride.chosenDriverId && next?.driverId !== ride.chosenDriverId);
  if (!next) {
    await ctx.tx.update('ride', ride.id, { status: 'unassigned', relayAsked, times: { ...ride.times, unassigned: ctx.now } });
    const data = { number: ride.number, pickupAt: ride.pickupAt };
    await notify(ctx, ride.clientId, 'unassigned', data, ride.id);
    await notifyOperators(ctx, 'unassigned', data, ride.id);
    return;
  }
  const expiresAt = answerBy(ctx.now, ride.pickupAt);
  await ctx.tx.insert('proposal', {
    id: ctx.id(),
    rideId: ride.id,
    driverId: next.driverId,
    rank: past.length + 1,
    reason: next.reason,
    approachKm: next.approachKm,
    sentAt: ctx.now,
    expiresAt,
    answer: 'pending',
    answeredAt: null,
  });
  await ctx.tx.update('ride', ride.id, { status: 'requested', relayAsked });
  const net = ride.price - Math.round(ride.price * takeRate(client ? originOf(client, next.driverId) : 'robert'));
  await notify(
    ctx,
    next.driverId,
    'proposal',
    { to: ride.to.label, pickupAt: ride.pickupAt, net: euros(net), expiresAt },
    ride.id,
  );
  if (relayAsked && !ride.relayAsked) {
    const name = next.reason === 'relay' ? (await ctx.tx.get('driver', next.driverId))?.displayName : null;
    await notify(ctx, ride.clientId, 'relay', { driver: name }, ride.id);
  }
}

/** Affecte la course à un chauffeur et fige sa fiche, l'origine du client et le tarif d'attente. */
export async function confirm(ctx: Ctx, ride: Ride, driver: Driver): Promise<Ride> {
  const client = (await ctx.tx.get('client', ride.clientId)) as Client;
  const card = await driverCard(ctx, driver);
  const patch: Partial<Ride> = {
    status: 'confirmed',
    driverId: driver.id,
    driverCard: card,
    energy: card.energy,
    originKind: originOf(client, driver.id),
    originDriverId: client.originDriverId,
    times: { ...ride.times, confirmed: ctx.now },
  };
  await ctx.tx.update('ride', ride.id, patch);
  await notify(ctx, ride.clientId, 'confirmed', { driver: driver.displayName, pickupAt: ride.pickupAt }, ride.id);
  return { ...ride, ...patch } as Ride;
}

/** Retire un chauffeur de la course et relance la recherche sans lui. */
export async function release(ctx: Ctx, ride: Ride, reason: string | null) {
  const times = { ...ride.times, released: ctx.now };
  delete times.confirmed;
  delete times.approaching;
  delete times.arrived;
  const patch: Partial<Ride> = { status: 'requested', driverId: null, driverCard: null, energy: null, times, reason };
  await ctx.tx.update('ride', ride.id, patch);
  const mine = await ctx.tx.find('proposal', { rideId: ride.id, driverId: ride.driverId! });
  for (const p of mine) await ctx.tx.update('proposal', p.id, { answer: 'released' });
  await notify(ctx, ride.clientId, 'released', { pickupAt: ride.pickupAt }, ride.id);
  await propose(ctx, { ...ride, ...patch } as Ride);
}

const entry = (ctx: Ctx, driverId: string, rideId: string | null, kind: string, amount: number) =>
  amount === 0
    ? Promise.resolve()
    : ctx.tx.insert('ledger', { id: ctx.id(), driverId, rideId, kind, amount, month: local(ctx.now).month, at: ctx.now });

export const commissionUsed = async (ctx: Ctx, driverId: string, month: string) =>
  -(await ctx.tx.find('ledger', { driverId, month, kind: 'commission' })).reduce((sum, l) => sum + l.amount, 0);

/** Utilise un bon de fidélité s'il en existe un, dans la limite de son plafond. La cagnotte rembourse le chauffeur. */
async function useVoucher(
  ctx: Ctx,
  accountId: string,
  kind: 'waiting' | 'cancellation' | 'ride',
  amount: number,
  rideId: string,
): Promise<number> {
  if (amount <= 0) return 0;
  const [voucher] = await ctx.tx.find(
    'voucher',
    { accountId, kind, status: 'active', expiresAt: { gt: ctx.now } },
    { order: [['expiresAt', 'asc']], limit: 1 },
  );
  if (!voucher) return 0;
  const cost = Math.min(amount, voucher.cap);
  await ctx.tx.update('voucher', voucher.id, { status: 'used', rideId, cost });
  await ctx.tx.insert('fund', { id: ctx.id(), rideId, voucherId: voucher.id, amount: -cost, at: ctx.now });
  return cost;
}

/** Clôture d'une course : partage, droit d'apport, cagnotte, kilomètres, missions et facture. Une seule transaction. */
export async function complete(
  ctx: Ctx,
  ride: Ride,
  end: { method: string; paid: boolean; waiveWaiting: boolean },
): Promise<Ride> {
  const driver = (await ctx.tx.get('driver', ride.driverId!)) as Driver;
  const client = (await ctx.tx.get('client', ride.clientId)) as Client;
  const times = { ...ride.times, completed: ctx.now };
  const waited = Math.ceil(waitedMin(ride.pickupAt, times.arrived ?? ride.pickupAt, times.onboard ?? ride.pickupAt));
  const fee = end.waiveWaiting ? 0 : waitingFee(ride.tariff, waited);
  // Un avantage couvre l'attente, ou une part d'un trajet électrique. Le chauffeur touche son prix entier dans tous les cas.
  const fundCredit =
    (await useVoucher(ctx, client.id, 'waiting', fee, ride.id)) +
    (ride.energy === 'electric' ? await useVoucher(ctx, client.id, 'ride', ride.price, ride.id) : 0);
  const month = local(ctx.now).month;
  const origin = originOf(client, driver.id);
  const introducer = origin === 'peer' && client.originDriverId ? await ctx.tx.get('driver', client.originDriverId) : undefined;
  const introducerActive =
    !!introducer &&
    introducer.status !== 'closed' &&
    !!client.originSince &&
    ctx.now < addMonths(client.originSince, PARAMS.fees.introducerMonths);
  const shares = split({
    price: ride.price,
    origin,
    capUsed: await commissionUsed(ctx, driver.id, month),
    introducerActive,
    company: ride.company,
  });

  await entry(ctx, driver.id, ride.id, 'fare', ride.price);
  await entry(ctx, driver.id, ride.id, 'technical', -shares.technicalFee);
  await entry(ctx, driver.id, ride.id, 'commission', -shares.commission);
  await entry(ctx, driver.id, ride.id, 'waiting', fee);
  if (shares.introducer && client.originDriverId) {
    await entry(ctx, client.originDriverId, ride.id, 'introducer', shares.introducer);
    await notify(ctx, client.originDriverId, 'introducer', { amount: euros(shares.introducer) }, ride.id);
  }
  if (shares.fund)
    await ctx.tx.insert('fund', { id: ctx.id(), rideId: ride.id, voucherId: null, amount: shares.fund, at: ctx.now });

  const emptyM = ride.emptyM || (await approachOf(ctx, ride));
  const passengers = (ride.options as { passengers?: number }).passengers ?? 1;
  const carbon = footprint({ paidM: ride.distanceM, emptyM, passengers, card: await energyCardOf(ctx, driver.id) });
  const patch: Partial<Ride> = {
    status: 'completed',
    emptyM,
    carbon,
    times,
    waitedMin: waited,
    waitingFee: fee,
    fundCredit,
    split: shares,
    originKind: origin,
    payMethod: end.method,
    paid: end.paid,
  };
  await ctx.tx.update('ride', ride.id, patch);
  const done = { ...ride, ...patch } as Ride;
  await ctx.tx.update('driver', driver.id, { lastServedAt: ctx.now, position: null });
  // Les points suivent la classe de conduite déjà prouvée : une course ne se note pas elle-même.
  await creditRide(ctx, done, driver.standing as Standing | null, client.kind === 'company');
  if (client.kind !== 'company') await settleMissions(ctx, client.id, 'client', ride.id);
  if (!driver.remote) {
    await settleMissions(ctx, driver.id, 'driver', ride.id);
    await refreshStanding(ctx, driver.id);
  }
  await issueInvoice(ctx, done, driver);
  await endShares(ctx, ride.id);
  await notify(ctx, ride.clientId, 'completed', { number: ride.number }, ride.id);
  return done;
}

/** Kilomètres à vide jusqu'au client, quand la course n'a pas été suivie en direct : ceux que l'agenda avait prévus. */
async function approachOf(ctx: Ctx, ride: Ride): Promise<number> {
  const mine = await ctx.tx.find('proposal', { rideId: ride.id, driverId: ride.driverId! }, { only: ['approachKm'], limit: 1 });
  return Math.round((mine[0]?.approachKm ?? 0) * 1000);
}

async function issueInvoice(ctx: Ctx, ride: Ride, driver: Driver) {
  if (driver.remote) return;
  const { year } = local(ctx.now);
  const last = (await ctx.tx.find('invoice', { driverId: driver.id, year }, { order: [['seq', 'desc']], limit: 1 }))[0];
  const seq = (last?.seq ?? 0) + 1;
  const client = await ctx.tx.get('client', ride.clientId);
  const lines = [{ label: `Transport de personnes, ${ride.from.label} vers ${ride.to.label}`, amount: ride.price }];
  if (ride.waitingFee)
    lines.push({ label: `Attente au-delà de la durée incluse (${ride.waitedMin}\u00a0min constatées)`, amount: ride.waitingFee });
  await ctx.tx.insert('invoice', {
    id: ctx.id(),
    driverId: driver.id,
    rideId: ride.id,
    number: invoiceNumber(year, seq),
    year,
    seq,
    seller: {
      name: driver.legalName,
      form: driver.legalForm,
      siren: driver.siren,
      address: driver.address,
      registry: driver.registryNumber,
      vatRegime: driver.vatRegime,
    },
    buyer: { name: client?.company ?? ride.passenger.name, siren: client?.siren ?? null },
    lines,
    totals: totals(lines, driver.vatRegime as 'normal' | 'exempt'),
    issuedAt: ctx.now,
  });
}

/** Annulation par le client, avec les frais prévus et le bon de fidélité éventuel. */
export async function cancelByClient(ctx: Ctx, ride: Ride, reason: string | null): Promise<void> {
  const fee = cancelFee({
    price: ride.price,
    status: ride.status as any,
    bookedAt: ride.createdAt,
    pickupAt: ride.pickupAt,
    now: ctx.now,
  });
  const fundCredit = await useVoucher(ctx, ride.clientId, 'cancellation', fee, ride.id);
  await ctx.tx.update('ride', ride.id, {
    status: 'cancelled',
    cancelFee: fee,
    fundCredit,
    reason,
    times: { ...ride.times, cancelled: ctx.now },
  });
  await withdraw(ctx, ride.id);
  if (ride.driverId) {
    await entry(ctx, ride.driverId, ride.id, 'cancellation', fee);
    await ctx.tx.update('driver', ride.driverId, { position: null });
    await notify(
      ctx,
      ride.driverId,
      'cancelled_by_client',
      { number: ride.number, pickupAt: ride.pickupAt, fee: fee ? euros(fee) : null },
      ride.id,
    );
  }
}

export async function withdraw(ctx: Ctx, rideId: string) {
  for (const p of await ctx.tx.find('proposal', { rideId, answer: 'pending' })) {
    await ctx.tx.update('proposal', p.id, { answer: 'withdrawn', answeredAt: ctx.now });
    ctx.events.push({ accountId: p.driverId, kind: 'withdrawn', rideId });
  }
}

/** Travail périodique : délais dépassés, rappels et pièces bientôt périmées. */
export async function tick(ctx: Ctx): Promise<{ expired: number }> {
  let expired = 0;
  for (const p of await ctx.tx.find('proposal', { answer: 'pending', expiresAt: { lte: ctx.now } })) {
    const ride = await ctx.tx.get('ride', p.rideId, { lock: true });
    await ctx.tx.update('proposal', p.id, { answer: 'expired', answeredAt: ctx.now });
    if (ride?.status === 'requested' && !ride.remote) await propose(ctx, ride);
    expired++;
  }
  for (const r of await ctx.tx.find('ride', { status: { in: ACTIVE.slice(0, 1) }, pickupAt: { gte: ctx.now } })) {
    if (minutesBetween(ctx.now, r.pickupAt) > 60 || r.times.reminded) continue;
    await ctx.tx.update('ride', r.id, { times: { ...r.times, reminded: ctx.now } });
    const data = { from: r.from.label, pickupAt: r.pickupAt };
    await notify(ctx, r.clientId, 'reminder', data, r.id);
    if (r.driverId) await notify(ctx, r.driverId, 'reminder', data, r.id);
  }
  const today = local(ctx.now).date;
  const soon = local(new Date(Date.parse(ctx.now) + 30 * 86_400_000).toISOString()).date;
  for (const d of await ctx.tx.find('document', { status: 'accepted', expiresOn: { gte: today, lte: soon } })) {
    const key = `expiring:${d.id}:${d.expiresOn}`;
    if (await ctx.tx.get('setting', key)) continue;
    await ctx.tx.insert('setting', { id: key, value: true });
    await notify(ctx, d.driverId, 'expiring', { document: documentLabel(d.kind), on: d.expiresOn });
  }
  await remindDeadlines(ctx);
  await settleChallenge(ctx);
  await forgetDrives(ctx);
  await tidySafety(ctx);
  return { expired };
}
