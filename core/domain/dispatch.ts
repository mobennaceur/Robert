import { PARAMS } from './params.ts';
import { iso, MIN, ms } from './time.ts';

export type Reason = 'chosen' | 'relay' | 'network' | 'operator';
export type Candidate = { driverId: string; reason: Reason; approachKm: number };

/**
 * Ordre du réseau, quand ni le chauffeur demandé ni ses confrères ne conviennent. L'approche la plus courte passe devant par
 * tranche de 3 km ; à égalité, la demande va au chauffeur servi il y a le plus longtemps. Aucune note, aucun refus passé
 * n'entre dans le calcul (ADR 0008).
 */
export function rank<T extends { driverId: string; approachKm: number; lastServedAt: string | null }>(network: T[]): T[] {
  const band = (km: number) => Math.floor(km / 3);
  return [...network].sort(
    (a, b) =>
      band(a.approachKm) - band(b.approachKm) ||
      (a.lastServedAt ?? '').localeCompare(b.lastServedAt ?? '') ||
      a.driverId.localeCompare(b.driverId),
  );
}

/** Délai laissé au chauffeur pour répondre : un quart du temps restant, entre 10 et 60 minutes. */
export function answerBy(now: string, pickupAt: string): string {
  const { minAnswerMin, maxAnswerMin } = PARAMS.dispatch;
  const quarter = (ms(pickupAt) - ms(now)) / MIN / 4;
  return iso(ms(now) + Math.min(maxAnswerMin, Math.max(minAnswerMin, quarter)) * MIN);
}
