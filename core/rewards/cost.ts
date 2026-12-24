import { split } from '../domain/pricing.ts';
import { earn, REWARDS, type RideFacts, type Side, total } from './rules.ts';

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
/** Un avantage n'est remis que si la cagnotte couvre son plafond, en plus de tout ce qui est déjà promis. */
export const covers = (fund: number, promised: number, cap: number) => fund - promised >= cap;
