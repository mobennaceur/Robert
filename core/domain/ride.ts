import { PARAMS } from './params.ts';
import { minutesBetween } from './time.ts';

export const STATUSES = [
  'requested',
  'confirmed',
  'approaching',
  'arrived',
  'onboard',
  'completed',
  'cancelled',
  'noshow',
  'unassigned',
  'taxi',
] as const;
export type Status = (typeof STATUSES)[number];

/** Étapes que le chauffeur peut enchaîner. Le retour en arrière n'existe pas : une erreur passe par le pilotage. */
const NEXT: Partial<Record<Status, Status[]>> = {
  confirmed: ['approaching'],
  approaching: ['arrived'],
  arrived: ['onboard', 'noshow'],
  onboard: ['completed'],
};
export const canAdvance = (from: Status, to: Status) => NEXT[from]?.includes(to) ?? false;

export const isOpen = (s: Status) => ['requested', 'confirmed', 'approaching', 'arrived', 'onboard', 'unassigned'].includes(s);
export const isLive = (s: Status) => ['approaching', 'arrived', 'onboard'].includes(s);
/** Le client peut encore annuler tant que la voiture n'est pas partie avec lui. */
export const canCancel = (s: Status) => ['requested', 'confirmed', 'approaching', 'arrived', 'unassigned'].includes(s);

/** Frais d'annulation dus au chauffeur. Gratuit tôt, ou juste après la réservation. */
export function cancelFee(input: { price: number; status: Status; bookedAt: string; pickupAt: string; now: string }): number {
  const { freeCancelMin, regretMin, lateCancelRate } = PARAMS.booking;
  if (input.status === 'requested' || input.status === 'unassigned') return 0;
  if (minutesBetween(input.now, input.pickupAt) >= freeCancelMin) return 0;
  if (input.status === 'confirmed' && minutesBetween(input.bookedAt, input.now) <= regretMin) return 0;
  return Math.round(input.price * lateCancelRate);
}

/** Attente facturable : elle commence à l'heure prévue, même si le chauffeur est en avance. */
export const waitedMin = (pickupAt: string, arrivedAt: string, onboardAt: string) =>
  Math.max(0, minutesBetween(arrivedAt > pickupAt ? arrivedAt : pickupAt, onboardAt));
