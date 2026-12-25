import { addMonths, DAY, iso, local, minutesBetween, ms } from '../domain/time.ts';
import type { Footprint } from '../green/carbon.ts';
import { clientMissions, driverMissions, loyalty } from '../rewards/ledger.ts';
import {
  CARE,
  type Care,
  CHALLENGE,
  EARN,
  earn,
  type Line,
  MISSIONS,
  type MissionId,
  type Move,
  type Side,
  total,
} from '../rewards/rules.ts';
import type { Row } from '../store/schema.ts';
import { notify, type Ride } from './lib.ts';
import type { Ctx } from './op.ts';
import { asCarbon, CARBON, type CarbonRow, carbonOf, carbonRides, driving, type Standing } from './standing.ts';

/** Écritures du portefeuille de points. Un gain porte toujours ses raisons et la course qui l'a produit. */
const write = (
  ctx: Ctx,
  accountId: string,
  side: Side,
  kind: Move,
  points: number,
  rideId: string | null,
  { id = ctx.id(), lines = null as Line[] | null } = {},
) =>
  ctx.tx.insert('point', {
    id,
    accountId,
    side,
    kind,
    points,
    rideId,
    lines,
    at: ctx.now,
    expiresAt: addMonths(ctx.now, EARN.months),
  });

/** Avancement en fidélité, sans lire tout le portefeuille : il sert à chaque réservation. */
export const loyaltyOf = async (ctx: Ctx, accountId: string, side: Side) =>
  loyalty(side, await ctx.tx.find('point', { accountId, side, at: { gte: iso(ms(ctx.now) - 365 * DAY) } }), ctx.now);

/**
 * Service et sécurité d'une course. La carte les a relevés pendant la course ; pour une réservation à l'avance, l'horaire suffit :
 * voiture à l'heure du rendez-vous, client prêt dans les trois minutes.
 */
function careIn(ride: Ride): Care | null {
  const { care } = (ride.options as { live?: { care?: Care | null } }).live ?? {};
  if (care !== undefined) return care;
  const { arrived, onboard } = ride.times;
  if (!arrived || !onboard) return null;
  const late = minutesBetween(ride.pickupAt, arrived);
  const since = ms(arrived) > ms(ride.pickupAt) ? arrived : ride.pickupAt;
  return {
    onTime: late <= CARE.lateMin,
    ready: minutesBetween(since, onboard) <= CARE.readyMin,
    answered: { client: false, driver: false },
    home: false,
  };
}
const isShared = (options: Ride['options']) => (options as { live?: { kind?: string } })?.live?.kind === 'return';
const monthStart = (now: string) => iso(ms(`${local(now).month}-01T00:00:00Z`) - 3 * 3_600_000);

/** Points d'une course terminée, pour le client et pour le chauffeur, avec le même calcul et des lignes lisibles. */
export async function creditRide(ctx: Ctx, ride: Ride, standing: Standing | null, company: boolean): Promise<void> {
  const f = ride.carbon as Footprint;
  const km = Math.max(1, f.paidM + f.emptyM) / 1000;
  const facts = {
    paidM: ride.distanceM,
    directPerKm: f.direct / km,
    totalPerKm: f.total / km,
    shared: isShared(ride.options),
    drive: standing?.class ?? null,
    care: careIn(ride),
  };
  const put = async (accountId: string, side: Side, lines: Line[]) => {
    if (lines.length) await write(ctx, accountId, side, 'ride', total(lines), ride.id, { lines });
  };
  // Une entreprise paie des trajets professionnels : ses points iraient à la mauvaise personne.
  if (!company) await put(ride.clientId, 'client', earn('client', facts));
  if (ride.driverId && !ride.remote) await put(ride.driverId, 'driver', earn('driver', facts));
}

/** Avancement des missions du mois d'une personne. */
export async function missionsOf(ctx: Ctx, accountId: string, side: Side) {
  const { month } = local(ctx.now);
  const from = monthStart(ctx.now);
  let done: Partial<Record<MissionId, number>>;
  if (side === 'client') {
    const rides = await ctx.tx.find(
      'ride',
      { clientId: accountId, status: 'completed', pickupAt: { gte: from } },
      { only: [...CARBON, 'createdAt'] },
    );
    done = clientMissions(
      rides.map((r) => ({
        pickupAt: r.pickupAt,
        bookedAt: r.createdAt,
        electric: r.energy === 'electric',
        zeroM: carbonOf(r).direct === 0 ? r.distanceM : 0,
        shared: isShared(r.options),
      })),
      month,
    );
  } else {
    const rides = (await carbonRides(ctx, { driverId: accountId }, from)).filter((r) => local(r.pickupAt).month === month);
    const prints = rides.map(asCarbon);
    const { exposure, score } = await driving(ctx, accountId, from);
    done = driverMissions({
      zeroM: prints.reduce((t, r) => t + (r.footprint.direct === 0 ? r.footprint.paidM + r.footprint.emptyM : 0), 0),
      returns: rides.filter((r) => isShared(r.options)).length,
      km: exposure.meters / 1000,
      score: exposure.meters ? score.low : null,
      shifts: (await ctx.tx.find('shift', { driverId: accountId, startedAt: { gte: from } })).filter(
        (x) => local(x.startedAt).month === month,
      ),
    });
  }
  return MISSIONS.filter((m) => m.side === side).map((m) => ({ ...m, done: Math.min(m.target, done[m.id] ?? 0) }));
}

/** Verse les points des missions qui viennent d'aboutir. L'identifiant porte le mois : une mission ne paie qu'une fois. */
export async function settleMissions(ctx: Ctx, accountId: string, side: Side, rideId: string | null) {
  const { month } = local(ctx.now);
  for (const m of await missionsOf(ctx, accountId, side)) {
    const id = `mission:${accountId}:${month}:${m.id}`;
    if (m.done < m.target || (await ctx.tx.get('point', id))) continue;
    await write(ctx, accountId, side, 'mission', m.points, rideId, { id });
    await notify(ctx, accountId, 'mission', { points: m.points, what: m.serves }, rideId ?? undefined);
  }
}

// Défi collectif

export type Challenge = { month: string; km: number; goal: number; reachedAt: string | null };
const challengeId = (month: string) => `challenge:${month}`;
export const challengeOf = async (ctx: Ctx): Promise<Challenge | null> =>
  ((await ctx.tx.get('setting', challengeId(local(ctx.now).month)))?.value as Challenge) ?? null;

/**
 * Défi du mois : kilomètres sans émission à l'échappement, tous clients réunis. L'objectif dépasse de dix pour cent le mois précédent.
 * Relu par le travail périodique, et non à chaque course : mille courses simultanées ne se disputent pas la même ligne.
 */
export async function settleChallenge(ctx: Ctx): Promise<void> {
  const { month } = local(ctx.now);
  const sum = async (from: string, to?: string) => {
    const rides = (await ctx.tx.find(
      'ride',
      { status: 'completed', pickupAt: { gte: from, ...(to ? { lt: to } : {}) } },
      { only: [...CARBON] },
    )) as CarbonRow[];
    const zero = rides.filter((r) => carbonOf(r).direct === 0);
    return { km: zero.reduce((t, r) => t + r.distanceM, 0) / 1000, rides: zero };
  };
  const id = challengeId(month);
  const old = (await ctx.tx.get('setting', id))?.value as Challenge | undefined;
  const from = monthStart(ctx.now);
  const { km, rides } = await sum(from);
  const goal = old?.goal ?? Math.max(200, Math.ceil(((await sum(addMonths(from, -1), from)).km * 1.1) / 50) * 50);
  if (old && Math.floor(km) === old.km) return;
  const now: Challenge = { month, km: Math.floor(km), goal, reachedAt: old?.reachedAt ?? (km >= goal ? ctx.now : null) };
  if (old) await ctx.tx.update('setting', id, { value: now });
  else await ctx.tx.insert('setting', { id, value: now });
  if (!now.reachedAt || old?.reachedAt) return;
  const share = new Map<string, number>();
  for (const r of rides) share.set(r.clientId, (share.get(r.clientId) ?? 0) + r.distanceM / 1000);
  for (const [clientId, mine] of share) {
    const client = await ctx.tx.get('client', clientId);
    if (mine < CHALLENGE.minKm || client?.kind !== 'person') continue;
    await write(ctx, clientId, 'client', 'challenge', CHALLENGE.points, null, { id: `challenge:${clientId}:${month}` });
    await notify(ctx, clientId, 'challenge', { points: CHALLENGE.points, km: now.km });
  }
}
export const spend = (ctx: Ctx, accountId: string, side: Side, points: number) =>
  write(ctx, accountId, side, 'reward', -points, null);
export type PointRow = Row<'point'>;
