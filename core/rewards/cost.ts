import { PARAMS } from '../domain/params.ts';
import { type Origin, split } from '../domain/pricing.ts';
import { type Care, earn, REWARDS, type Side, total } from './rules.ts';

/**
 * Ce que coûtent les points, et qui les paie. La cagnotte reçoit une part fixe du revenu net de la plateforme à chaque course ;
 * un avantage n'est remis que si elle le couvre déjà. Le programme ne peut donc pas creuser de perte : au pire, un avantage attend.
 */

/** Coût maximal d'un point pour la cagnotte, en centimes : l'avantage le plus cher du catalogue, rapporté à son prix en points. */
export const centsPerPoint = (side: Side) =>
  Math.max(...REWARDS.filter((r) => r.side === side && r.paidBy === 'fund').map((r) => r.cap / r.points));

/**
 * Équilibre du programme entier, sur un mois d'un chauffeur et de ses clients. Deux raisons de ne pas juger course par course :
 * une course avec son propre client ne verse presque rien et donne pourtant les mêmes points ; et la commission s'arrête au plafond
 * du mois, quand les points continuent. Les parts et les usages sont des hypothèses, que le pilotage remplace par ce qu'il constate.
 */
export const MIX = {
  origin: { own: 0.35, peer: 0.1, robert: 0.55 },
  /** Points de missions et de défi, rapportés à une course : un client en fait peu par mois, un chauffeur beaucoup. */
  missions: { client: 11, driver: 3 },
  /** Part des points échangés à chaque niveau de fidélité, du premier au dernier : un niveau réduit le prix des avantages. */
  levels: { client: [0.35, 0.35, 0.3], driver: [0.2, 0.3, 0.5] },
  /** Part des points échangés, multipliée par la part du plafond réellement consommée. */
  use: { low: 0.27, central: 0.455, high: 0.72 },
  rides: [
    { share: 0.32, price: 2_100, km: 8, direct: 0, total: 9, shared: false, drive: 'expert' },
    { share: 0.28, price: 2_100, km: 8, direct: 128, total: 160, shared: false, drive: 'advanced' },
    { share: 0.18, price: 2_100, km: 8, direct: 150, total: 190, shared: false, drive: 'safe' },
    { share: 0.12, price: 1_900, km: 11, direct: 0, total: 9, shared: true, drive: 'expert' },
    { share: 0.1, price: 5_800, km: 32, direct: 0, total: 9, shared: false, drive: 'advanced' },
  ],
} as const;
type Use = keyof typeof MIX.use;
/** Coût d'un point selon les niveaux de fidélité de ceux qui l'échangent, en centimes. */
export const costOfPoint = (side: Side) =>
  centsPerPoint(side) * PARAMS.loyalty.levels[side].reduce((t, l, i) => t + MIX.levels[side][i] / (1 - l.off), 0);

export type Programme = {
  /** Revenu de la plateforme hors taxe et part versée à la cagnotte, sur le mois, en centimes. */
  revenue: number;
  fund: number;
  points: Record<Side, number>;
  cost: Record<Use, number>;
};
/** Un mois à `rides` courses : ce qui entre dans la cagnotte, les points distribués et ce qu'ils coûteront. */
export function programme(rides: number): Programme {
  const care: Care = { onTime: true, ready: true, answered: { client: false, driver: false }, home: true };
  const mean = { client: MIX.missions.client as number, driver: MIX.missions.driver as number, fees: 0, commission: 0 };
  for (const r of MIX.rides) {
    const facts = { paidM: r.km * 1000, directPerKm: r.direct, totalPerKm: r.total, shared: r.shared, drive: r.drive, care };
    mean.client += r.share * total(earn('client', facts));
    mean.driver += r.share * total(earn('driver', facts));
    for (const [origin, part] of Object.entries(MIX.origin) as [Origin, number][]) {
      const s = split({ price: r.price, origin, capUsed: 0, introducerActive: origin === 'peer', company: false });
      mean.fees += r.share * part * (s.technicalFee / (1 + PARAMS.fees.vat) - s.introducer);
      mean.commission += r.share * part * s.commission;
    }
  }
  const commission = Math.min(PARAMS.fees.monthlyCap, rides * mean.commission);
  const revenue = rides * mean.fees + commission / (1 + PARAMS.fees.vat);
  const points = { client: rides * mean.client, driver: rides * mean.driver };
  // Un chauffeur ne récupère une part de prélèvement qu'une fois par semaine : au-delà, ses points attendent.
  const most = REWARDS.filter((r) => r.side === 'driver' && r.paidBy === 'fund').reduce(
    (t, r) => t + (r.everyDays ? (r.cap * 365) / 12 / r.everyDays : Number.POSITIVE_INFINITY),
    0,
  );
  const cost = (use: Use) =>
    points.client * costOfPoint('client') * MIX.use[use] + Math.min(most, points.driver * costOfPoint('driver') * MIX.use[use]);
  return {
    revenue,
    fund: revenue * PARAMS.loyalty.fundShare,
    points,
    cost: { low: cost('low'), central: cost('central'), high: cost('high') },
  };
}
/** Ce que coûteraient les points en circulation : tous échangés, puis à l'usage attendu. */
export function outstanding(points: Record<Side, number>): { worst: number; expected: number } {
  const worst = points.client * costOfPoint('client') + points.driver * costOfPoint('driver');
  return { worst: Math.round(worst), expected: Math.round(worst * MIX.use.central) };
}
/** Un avantage n'est remis que si la cagnotte couvre son plafond, en plus de tout ce qui est déjà promis. */
export const covers = (fund: number, promised: number, cap: number) => fund - promised >= cap;
