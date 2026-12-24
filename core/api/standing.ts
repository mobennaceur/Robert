import { DAY, iso, local, ms } from '../domain/time.ts';
import { counts, type DriveEvent, type EventStatus } from '../drive/events.ts';
import { type DriveClass, type Exposure, merge, SCORE_DAYS, type Score, score } from '../drive/score.ts';
import { type EnergyCard, energyCard, type Footprint, footprint, type Purchase } from '../green/carbon.ts';
import { type Carrier, FACTORS } from '../green/factors.ts';
import { type GreenLevel, type GreenStanding, greenStanding, WINDOW_DAYS } from '../green/levels.ts';
import { type CarbonRide, factsOf } from '../green/report.ts';
import type { Row } from '../store/schema.ts';
import type { Ctx } from './op.ts';

/** Situation d'un chauffeur dans les programmes écologie et conduite. Une seule source pour la carte, les points et les écrans. */
type Ride = Row<'ride'>;

/** Achats d'énergie notés par le chauffeur. Une recharge ou un plein sans quantité ne mesure rien. */
export const purchasesIn = (expenses: Pick<Row<'expense'>, 'kind' | 'carrier' | 'quantity' | 'odometer' | 'on'>[]): Purchase[] =>
  expenses
    .filter((e) => e.kind === 'energy' && e.quantity && e.carrier && e.carrier in FACTORS)
    .map((e) => ({ on: e.on, carrier: e.carrier as Carrier, quantity: e.quantity as number, odometer: e.odometer }));

/** Consommation retenue pour un chauffeur, d'après ses achats des trois derniers mois, sinon d'après sa voiture. */
export async function energyCardOf(ctx: Ctx, driverId: string): Promise<EnergyCard> {
  const [v] = await ctx.tx.find('vehicle', { driverId }, { limit: 1 });
  const since = local(iso(ms(ctx.now) - 90 * DAY)).date;
  const expenses = await ctx.tx.find('expense', { driverId, on: { gte: since } });
  return energyCard({ energy: v?.energy ?? 'thermal', fuel: v?.fuel, per100: v?.per100 }, purchasesIn(expenses));
}

/** Bilan d'une course. Une course plus ancienne que la méthode reçoit une estimation par catégorie, et le dit. */
export const carbonOf = (r: Pick<Ride, 'carbon' | 'distanceM' | 'emptyM' | 'energy'>): Footprint =>
  r.carbon ?? footprint({ paidM: r.distanceM, emptyM: r.emptyM, card: energyCard({ energy: r.energy ?? 'thermal' }) });

export const CARBON = [
  'id',
  'clientId',
  'driverId',
  'pickupAt',
  'distanceM',
  'emptyM',
  'energy',
  'carbon',
  'driverCard',
  'passenger',
  'options',
  'times',
] as const satisfies (keyof Ride)[];
export type CarbonRow = Pick<Ride, (typeof CARBON)[number]>;
export const asCarbon = (r: CarbonRow): CarbonRide => ({
  id: r.id,
  day: local(r.pickupAt).date,
  driverId: r.driverId,
  vehicle: r.driverCard ? `${r.driverCard.car} ${r.driverCard.plate}`.trim() : 'Véhicule inconnu',
  traveller: r.passenger?.name,
  footprint: carbonOf(r),
});
/** Courses terminées d'un chauffeur ou d'un client sur une période, du plus ancien au plus récent. */
export const carbonRides = async (ctx: Ctx, who: { driverId?: string; clientId?: string }, from: string, to?: string) =>
  (await ctx.tx.find(
    'ride',
    { ...who, status: 'completed', pickupAt: { gte: from, ...(to ? { lt: to } : {}) } },
    { order: [['pickupAt', 'asc']], only: [...CARBON] },
  )) as CarbonRow[];

export type DriveRow = Row<'motion'>;
/** Distance et événements des soixante derniers jours : le score ne garde pas rancune au-delà. */
export async function driving(ctx: Ctx, driverId: string, since = iso(ms(ctx.now) - SCORE_DAYS * DAY)) {
  const trips = await ctx.tx.find('trip', { driverId, startedAt: { gte: since } }, { order: [['startedAt', 'asc']] });
  const events = await ctx.tx.find('motion', { driverId, at: { gte: since } }, { order: [['at', 'desc']] });
  const exposure = merge(trips.map((t) => t.exposure as Exposure));
  return { trips, events, exposure, score: score(exposure, events.map(asEvent)) };
}
export const asEvent = (e: Pick<DriveRow, 'kind' | 'weight' | 'status'>): Pick<DriveEvent, 'kind' | 'weight' | 'status'> => ({
  kind: e.kind as DriveEvent['kind'],
  weight: e.weight,
  status: e.status as EventStatus,
});
export const counted = (e: Pick<DriveRow, 'status'>) => counts({ status: e.status as EventStatus });

/** Résumé écrit sur la fiche du chauffeur : la carte le montre aux clients sans relire deux mois d'activité. */
export type Standing = {
  score: number | null;
  class: DriveClass | null;
  green: GreenLevel;
  /** Grammes par kilomètre roulé, à l'échappement puis pour produire l'énergie. */
  grams: [direct: number, upstream: number];
  at: string;
};
export async function standingOf(ctx: Ctx, driverId: string): Promise<{ green: GreenStanding; score: Score; card: EnergyCard }> {
  const since = iso(ms(ctx.now) - WINDOW_DAYS * DAY);
  const rides = (await carbonRides(ctx, { driverId }, since)).map(asCarbon);
  const [v] = await ctx.tx.find('vehicle', { driverId }, { limit: 1 });
  return {
    green: greenStanding(factsOf(rides, !!v?.checkedAt)),
    score: (await driving(ctx, driverId)).score,
    card: await energyCardOf(ctx, driverId),
  };
}
export async function refreshStanding(ctx: Ctx, driverId: string): Promise<Standing> {
  const { green, score: s, card } = await standingOf(ctx, driverId);
  const f = FACTORS[card.carrier];
  const standing: Standing = {
    score: s.provisional ? null : s.value,
    class: s.class,
    green: green.level,
    // Sans arrondi : le bilan montré à l'arrivée doit être, au gramme près, celui qui est enregistré.
    grams: [card.per100 * f.direct * 10, card.per100 * f.upstream * 10],
    at: ctx.now,
  };
  await ctx.tx.update('driver', driverId, { standing });
  return standing;
}
