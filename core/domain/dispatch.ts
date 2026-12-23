import { PARAMS } from './params.ts';
import { iso, MIN, ms } from './time.ts';

export type Reason = 'chosen' | 'relay' | 'network' | 'operator';
export type Candidate = { driverId: string; reason: Reason; approachKm: number };

/**
 * Ordre d'attribution publié et appliqué à tous : chauffeur demandé, confrères qu'il a désignés dans l'ordre choisi,
 * puis réseau. Dans le réseau, l'approche la plus courte passe devant par tranche de 3 km ; à égalité, la demande va au
 * chauffeur servi il y a le plus longtemps. Aucune note, aucun refus passé n'entre dans le calcul (ADR 0008).
 */
export function order(
  input: {
    chosenId?: string | null;
    relayIds: string[];
    network: { driverId: string; approachKm: number; lastServedAt: string | null }[];
  },
  eligible: Map<string, number>,
): Candidate[] {
  const out: Candidate[] = [];
  const seen = new Set<string>();
  const push = (driverId: string, reason: Reason) => {
    const km = eligible.get(driverId);
    if (km === undefined || seen.has(driverId)) return;
    seen.add(driverId);
    out.push({ driverId, reason, approachKm: km });
  };
  if (input.chosenId) push(input.chosenId, 'chosen');
  for (const id of input.relayIds) push(id, 'relay');
  const band = (km: number) => Math.floor(km / 3);
  const rest = [...input.network].sort(
    (a, b) =>
      band(a.approachKm) - band(b.approachKm) ||
      (a.lastServedAt ?? '').localeCompare(b.lastServedAt ?? '') ||
      a.driverId.localeCompare(b.driverId),
  );
  for (const n of rest) push(n.driverId, 'network');
  return out;
}

/** Délai laissé au chauffeur pour répondre : un quart du temps restant, entre 10 et 60 minutes. */
export function answerBy(now: string, pickupAt: string): string {
  const { minAnswerMin, maxAnswerMin } = PARAMS.dispatch;
  const quarter = (ms(pickupAt) - ms(now)) / MIN / 4;
  return iso(ms(now) + Math.min(maxAnswerMin, Math.max(minAnswerMin, quarter)) * MIN);
}
