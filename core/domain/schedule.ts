import { distanceM, type Point } from './geo.ts';
import { PARAMS } from './params.ts';
import { addMin, local, minutesBetween } from './time.ts';

/** Plages d'une journée, en minutes depuis minuit, heure de Paris. */
export type Slots = [number, number][];
export type Weekly = Slots[];
/** Jour particulier : plages propres à la date, ou liste vide pour un congé. */
export type Exceptions = Record<string, Slots>;

export const defaultWeekly = (): Weekly =>
  [0, 1, 2, 3, 4, 5, 6].map((d) => (d < 5 ? [[360, 1260]] : d === 5 ? [[480, 1320]] : []));

export const slotsOn = (date: string, weekday: number, weekly: Weekly, exceptions: Exceptions): Slots =>
  exceptions[date] ?? weekly[weekday] ?? [];

/** Temps d'approche entre deux points, estimé à la vitesse moyenne en ville. */
export const approachMin = (from: Point, to: Point) =>
  Math.round(((distanceM(from, to) * 1.35) / 1000 / PARAMS.dispatch.approachKmh) * 60);

export type Busy = { id: string; pickupAt: string; durationS: number; from: Point; to: Point };
export type Fit = { ok: true; approachKm: number; approachMin: number } | { ok: false; reason: 'schedule' | 'busy' };

/** Vérifie qu'une course tient dans la journée du chauffeur, approche et marge comprises. */
export function fits(input: {
  weekly: Weekly;
  exceptions: Exceptions;
  base?: Point;
  rides: Busy[];
  wanted: Omit<Busy, 'id'> & { id?: string };
}): Fit {
  const { weekly, exceptions, base, rides, wanted } = input;
  const at = local(wanted.pickupAt);
  const endMin = at.minuteOfDay + wanted.durationS / 60;
  const open = slotsOn(at.date, at.weekday, weekly, exceptions).some(
    ([a, b]) => at.minuteOfDay >= a && endMin <= Math.max(b, a) + 60,
  );
  if (!open) return { ok: false, reason: 'schedule' };
  const { bufferMin } = PARAMS.dispatch;
  const end = addMin(wanted.pickupAt, wanted.durationS / 60);
  let before: Busy | undefined;
  for (const r of rides) {
    if (r.id === wanted.id) continue;
    const rEnd = addMin(r.pickupAt, r.durationS / 60);
    if (r.pickupAt <= wanted.pickupAt) {
      if (minutesBetween(rEnd, wanted.pickupAt) < approachMin(r.to, wanted.from) + bufferMin)
        return { ok: false, reason: 'busy' };
      if (!before || r.pickupAt > before.pickupAt) before = r;
    } else if (minutesBetween(end, r.pickupAt) < approachMin(wanted.to, r.from) + bufferMin) return { ok: false, reason: 'busy' };
  }
  const near = before && minutesBetween(addMin(before.pickupAt, before.durationS / 60), wanted.pickupAt) < 180 ? before.to : base;
  const km = near ? (distanceM(near, wanted.from) * 1.35) / 1000 : 0;
  return { ok: true, approachKm: Math.round(km * 10) / 10, approachMin: near ? approachMin(near, wanted.from) : 0 };
}
