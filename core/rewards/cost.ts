import { PARAMS } from '../domain/params.ts';
import { type Origin, split } from '../domain/pricing.ts';
import { type Care, earn, REWARDS, type RideFacts, type Side, total } from './rules.ts';

/**
 * Ce que coûtent les points, et qui les paie. La cagnotte reçoit une part fixe du revenu net de la plateforme à chaque course ;
 * un avantage n'est remis que si elle le couvre déjà. Le programme ne peut donc pas creuser de perte : au pire, un avantage attend.
 */
export const fundIn = (price: number) =>
  split({ price, origin: 'robert', capUsed: 0, introducerActive: false, company: false }).fund;

/** Coût maximal d'un point pour la cagnotte, en centimes : l'avantage le plus cher du catalogue, rapporté à son prix en points. */
export const centsPerPoint = (side: Side) =>
  Math.max(...REWARDS.filter((r) => r.side === side && r.paidBy === 'fund').map((r) => r.cap / r.points));
/** Coût moyen attendu : tous les points ne servent pas, et un avantage n'est pas toujours utilisé jusqu'à son plafond. */
export const EXPECTED = { used: 0.65, filled: 0.7 } as const;

export type Balance = { in: number; worst: number; expected: number; points: { client: number; driver: number } };
/** Équilibre d'une course type : ce qui entre dans la cagnotte, ce que ses points peuvent coûter au plus, et en moyenne. */
export function balanceOf(price: number, facts: RideFacts): Balance {
  const client = total(earn('client', facts));
  const driver = total(earn('driver', facts));
  const worst = client * centsPerPoint('client') + driver * centsPerPoint('driver');
  return {
    in: fundIn(price),
    worst: Math.round(worst),
    expected: Math.round(worst * EXPECTED.used * EXPECTED.filled),
    points: { client, driver },
  };
}
/**
 * Équilibre du programme entier, sur la clientèle attendue d'un chauffeur. Une course avec son propre client ne verse presque rien,
 * et donne pourtant les mêmes points : juger le programme sur les seules courses apportées par la plateforme le ferait paraître rentable.
 * Les parts et les usages sont des hypothèses. Le pilotage les remplace par les valeurs constatées.
 */
export const MIX = {
  origin: { own: 0.35, peer: 0.1, robert: 0.55 },
  /** Points de missions et de défi, rapportés à une course : un client en fait peu par mois, un chauffeur beaucoup. */
  missions: { client: 11, driver: 3 },
  /** Points échangés au dernier niveau de fidélité, où un avantage demande un quart de points en moins. */
  cyan: 0.3,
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
export type Programme = {
  fund: number;
  points: { client: number; driver: number };
  cost: Record<'low' | 'central' | 'high', number>;
};
/** Pour une course moyenne : ce qui entre dans la cagnotte, les points distribués et ce qu'ils coûteront, en centimes. */
export function programme(mix: typeof MIX = MIX): Programme {
  const care: Care = { onTime: true, ready: true, answered: { client: false, driver: false }, home: true };
  const points = { client: mix.missions.client as number, driver: mix.missions.driver as number };
  let fund = 0;
  for (const r of mix.rides) {
    const facts: RideFacts = {
      paidM: r.km * 1000,
      directPerKm: r.direct,
      totalPerKm: r.total,
      shared: r.shared,
      drive: r.drive,
      care,
    };
    points.client += r.share * total(earn('client', facts));
    points.driver += r.share * total(earn('driver', facts));
    for (const [origin, part] of Object.entries(mix.origin) as [Origin, number][])
      fund +=
        r.share * part * split({ price: r.price, origin, capUsed: 0, introducerActive: origin === 'peer', company: false }).fund;
  }
  const discount = 1 + mix.cyan * (1 / (1 - PARAMS.loyalty.cyanDiscount) - 1);
  const worst = (points.client * centsPerPoint('client') + points.driver * centsPerPoint('driver')) * discount;
  return { fund, points, cost: { low: worst * mix.use.low, central: worst * mix.use.central, high: worst * mix.use.high } };
}
/** Un avantage n'est remis que si la cagnotte couvre son plafond, en plus de tout ce qui est déjà promis. */
export const covers = (fund: number, promised: number, cap: number) => fund - promised >= cap;
