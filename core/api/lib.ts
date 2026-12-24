import type { NoticeKind } from '../domain/notices.ts';
import { noticeText } from '../domain/notices.ts';
import type { Energy } from '../domain/params.ts';
import type { Origin } from '../domain/pricing.ts';
import { canCancel, cancelFee, isLive, isOpen, type Status } from '../domain/ride.ts';
import { fits } from '../domain/schedule.ts';
import { DAY, iso, ms } from '../domain/time.ts';
import { type Row, TABLES, type TableName } from '../store/schema.ts';
import { fail } from './errors.ts';
import type { Ctx } from './op.ts';
import { carbonOf } from './standing.ts';

export type Ride = Row<'ride'>;
export type Driver = Row<'driver'>;
export type Client = Row<'client'>;

export async function must<T extends TableName>(ctx: Ctx, table: T, id: string, lock = false): Promise<Row<T>> {
  return (await ctx.tx.get(table, id, { lock })) ?? fail('not_found');
}

export const myDriver = async (ctx: Ctx, lock = false) => (await ctx.tx.get('driver', ctx.me.id, { lock })) ?? fail('forbidden');
export const myClient = async (ctx: Ctx, lock = false) => (await ctx.tx.get('client', ctx.me.id, { lock })) ?? fail('forbidden');

/** Enregistre une notification et la signale aux écrans ouverts. */
export async function notify(ctx: Ctx, accountId: string, kind: NoticeKind, data: Record<string, unknown>, rideId?: string) {
  await ctx.tx.insert('notice', { id: ctx.id(), accountId, kind, rideId: rideId ?? null, data, read: false, at: ctx.now });
  ctx.events.push({ accountId, kind, rideId, notice: noticeText(kind, data) });
}

export async function notifyOperators(ctx: Ctx, kind: NoticeKind, data: Record<string, unknown>, rideId?: string) {
  const team = await ctx.tx.find('account', { status: 'active', roles: { has: 'operator' } }, { only: ['id'] });
  for (const a of team) await notify(ctx, a.id, kind, data, rideId);
}

/** Trace durable des actions sensibles. */
export const audit = (ctx: Ctx, action: string, target: string | null, data: Record<string, unknown> = {}) =>
  ctx.tx.insert('audit', { id: ctx.id(), actorId: ctx.actor?.id ?? null, action, target, data, at: ctx.now });

export const originOf = (client: Pick<Client, 'originKind' | 'originDriverId'>, driverId: string | null): Origin =>
  client.originKind !== 'driver' ? 'robert' : client.originDriverId === driverId ? 'own' : 'peer';

/** Une course prise sur la carte se conduit et s'annule depuis la carte, tant qu'elle n'est pas close : deux commandes se contrediraient. */
export const onMap = (ride: Pick<Ride, 'options' | 'status'>) => {
  if ((ride.options as { live?: unknown }).live && isOpen(ride.status as Status))
    fail('wrong_state', { message: 'Cette course est en cours sur la carte. Continuez depuis la carte.' });
};

export const ACTIVE: Status[] = ['confirmed', 'approaching', 'arrived', 'onboard'];

/** Courses déjà promises autour d'une date, pour un ou plusieurs chauffeurs. */
export const promised = (ctx: Ctx, driverIds: string[], around: string) =>
  ctx.tx.find(
    'ride',
    {
      driverId: { in: driverIds },
      status: { in: ACTIVE },
      pickupAt: { gte: iso(ms(around) - DAY), lte: iso(ms(around) + DAY) },
    },
    { only: ['id', 'driverId', 'pickupAt', 'durationS', 'from', 'to'] },
  );

export function groupBy<T>(list: T[], key: (item: T) => string | null): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const item of list) {
    const k = key(item);
    if (k === null) continue;
    const group = out.get(k);
    if (group) group.push(item);
    else out.set(k, [item]);
  }
  return out;
}

/** Une lecture à la fois : une transaction n'a qu'une connexion à la base. */
export async function inTurn<T, R>(list: T[], work: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  for (const item of list) out.push(await work(item));
  return out;
}

export async function fitFor(
  ctx: Ctx,
  driver: Driver,
  wanted: { id?: string; pickupAt: string; durationS: number; from: any; to: any },
) {
  return fits({
    weekly: driver.weekly,
    exceptions: driver.exceptions,
    base: driver.base ?? undefined,
    rides: await promised(ctx, [driver.id], wanted.pickupAt),
    wanted,
  });
}

/** Commission déjà prélevée à un chauffeur dans le mois : elle s'arrête au plafond. */
export const commissionUsed = async (ctx: Ctx, driverId: string, month: string) =>
  0 - (await ctx.tx.find('ledger', { driverId, month, kind: 'commission' })).reduce((sum, l) => sum + l.amount, 0);

export const vehicleOf = async (ctx: Ctx, driverId: string) =>
  (await ctx.tx.find('vehicle', { driverId }, { limit: 1 }))[0] ?? null;

export type DriverCard = {
  id: string;
  slug: string;
  name: string;
  phone: string | null;
  car: string;
  color: string;
  plate: string;
  energy: Energy;
  seats: number;
  registryNumber: string;
  legalName: string;
  siren: string;
  address: string;
  payLink: string | null;
};

/** Fiche remise au client : elle est figée à la confirmation, pour que le reçu reste exact. */
export async function driverCard(ctx: Ctx, driver: Driver): Promise<DriverCard> {
  const account = await ctx.tx.get('account', driver.id);
  const v = await vehicleOf(ctx, driver.id);
  return {
    id: driver.id,
    slug: driver.slug,
    name: driver.displayName,
    phone: account?.phone ?? null,
    car: v ? `${v.make} ${v.model}` : '',
    color: v?.color ?? '',
    plate: v?.plate ?? '',
    energy: (v?.energy ?? 'thermal') as Energy,
    seats: v?.seats ?? 4,
    registryNumber: driver.registryNumber,
    legalName: driver.legalName,
    siren: driver.siren,
    address: driver.address,
    payLink: driver.payLink,
  };
}

const MUSIC: Record<string, string> = { none: 'pas de musique', soft: 'musique douce', any: 'musique au choix' };
const TALK: Record<string, string> = { quiet: 'trajet calme', any: '' };

/** Préférences du client, en une phrase. Elles ne sont pas transmises quand il réserve pour quelqu'un d'autre. */
async function wishes(ctx: Ctx, ride: Ride): Promise<string | null> {
  if (ride.options.forOther) return null;
  const client = await person(ctx, 'client', ride.clientId);
  if (client?.kind !== 'person') return null;
  const p = client.preferences;
  const text = [MUSIC[p.music], TALK[p.talk], `${p.temperature} °C`].filter(Boolean).join(', ');
  return `Préférences : ${text}.${p.notes ? ` ${p.notes}` : ''}`;
}

export type Viewer = 'client' | 'driver' | 'operator';

/** Une liste ne montre pas de carte : le tracé, plusieurs kilo-octets par course, reste en base. */
export const BRIEF = (Object.keys(TABLES.ride) as (keyof Ride)[]).filter((c) => c !== 'line');
export const brief = (ride: Omit<Ride, 'line'>): Ride => ({ ...ride, line: [] });

/** Personnes relues pour chaque course d'une liste : une seule lecture par opération. */
const known = new WeakMap<Ctx, Map<string, Promise<unknown>>>();
function person<T extends 'client' | 'account'>(ctx: Ctx, table: T, id: string): Promise<Row<T> | undefined> {
  const mine = known.get(ctx) ?? new Map<string, Promise<unknown>>();
  known.set(ctx, mine);
  const key = `${table}/${id}`;
  if (!mine.has(key)) mine.set(key, ctx.tx.get(table, id));
  return mine.get(key) as Promise<Row<T> | undefined>;
}

/** Vue d'une course selon la personne qui la consulte. Les coordonnées ne sont partagées qu'au moment utile. */
export async function rideView(ctx: Ctx, ride: Ride, viewer: Viewer) {
  const status = ride.status as Status;
  const pending =
    status === 'requested' ? (await ctx.tx.find('proposal', { rideId: ride.id, answer: 'pending' }, { limit: 1 }))[0] : undefined;
  const live = isLive(status) && ride.driverId ? await ctx.tx.get('driver', ride.driverId) : undefined;
  const asked = pending ? await ctx.tx.get('driver', pending.driverId) : undefined;
  const declined = status === 'unassigned' && ride.chosenDriverId ? await ctx.tx.get('driver', ride.chosenDriverId) : undefined;
  const recent = ACTIVE.includes(status) || (ride.times.completed && ms(ctx.now) - ms(ride.times.completed) < DAY);
  const card = ride.driverCard as DriverCard | null;
  const showPhones = viewer === 'operator' || recent;
  const booker = await person(ctx, 'client', ride.clientId);
  const holder = await person(ctx, 'account', ride.clientId);
  const owed = ['cancelled', 'noshow'].includes(status) ? ride.cancelFee : status === 'taxi' ? 0 : ride.price + ride.waitingFee;
  return {
    id: ride.id,
    number: ride.number,
    token: viewer === 'driver' ? null : ride.token,
    viewer,
    status,
    times: ride.times as Record<string, string>,
    pickupAt: ride.pickupAt,
    createdAt: ride.createdAt,
    from: ride.from,
    to: ride.to,
    distanceM: ride.distanceM,
    durationS: ride.durationS,
    line: ride.line as [number, number][],
    estimated: ride.estimated,
    price: ride.price,
    detail: ride.detail,
    tariff: ride.tariff,
    options: ride.options as { passengers: number; bags: number; electric: boolean; note?: string; forOther?: boolean },
    wishes: viewer === 'driver' ? await wishes(ctx, ride) : null,
    company: ride.company,
    passenger: { name: ride.passenger.name as string, phone: showPhones ? (ride.passenger.phone as string | null) : null },
    /** Personne ou entreprise qui a réservé. Le justificatif de réservation doit la nommer. */
    bookedBy: booker?.company ?? (holder ? `${holder.firstName} ${holder.lastName}`.trim() : ''),
    driver: card ? { ...card, phone: showPhones ? card.phone : null } : null,
    position: live?.position ?? null,
    asked: asked ? { id: asked.id, name: asked.displayName, until: pending!.expiresAt, reason: pending!.reason } : null,
    /** Chauffeur demandé par le client, quand personne n'a pu prendre la course. */
    declinedBy: declined?.displayName ?? null,
    relayAsked: ride.relayAsked,
    chosenDriverId: ride.chosenDriverId,
    originKind: ride.originKind as Origin,
    cancel: {
      allowed: canCancel(status),
      fee: cancelFee({ price: ride.price, status, bookedAt: ride.createdAt, pickupAt: ride.pickupAt, now: ctx.now }),
    },
    reason: ride.reason,
    cancelFee: ride.cancelFee,
    payMethod: ride.payMethod,
    paid: ride.paid,
    waitedMin: ride.waitedMin,
    waitingFee: ride.waitingFee,
    fundCredit: ride.fundCredit,
    due: Math.max(0, owed - ride.fundCredit),
    split: ride.split,
    energy: ride.energy,
    carbon: ride.status === 'completed' ? carbonOf(ride) : null,
    remote: ride.remote,
  };
}
export type RideView = Awaited<ReturnType<typeof rideView>>;

export const rideNumber = (now: string, id: string) => `R${now.slice(2, 10).replaceAll('-', '')}-${id.slice(0, 4).toUpperCase()}`;
