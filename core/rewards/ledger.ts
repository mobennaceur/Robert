import { PARAMS } from '../domain/params.ts';
import { DAY, iso, local, ms } from '../domain/time.ts';
import { REST } from '../life/rest.ts';
import type { MissionId, Side } from './rules.ts';

/** Livre de points : solde, niveau et missions. Aucune de ces règles ne touche à la base. */
export type Level = (typeof PARAMS.loyalty.levels)[Side][number]['id'];
export type Entry = { id: string; points: number; expiresAt: string; at: string };

/** Solde utilisable : les échanges consomment d'abord les points qui expirent le plus tôt. */
export function balance(entries: Entry[], now: string): number {
  const gains = entries.filter((e) => e.points > 0).sort((a, b) => a.expiresAt.localeCompare(b.expiresAt));
  const left = gains.map((g) => g.points);
  for (const spend of entries.filter((e) => e.points < 0).sort((a, b) => a.at.localeCompare(b.at))) {
    let need = -spend.points;
    for (let i = 0; i < gains.length && need > 0; i++) {
      if (gains[i].at > spend.at || gains[i].expiresAt <= spend.at) continue;
      const used = Math.min(left[i], need);
      left[i] -= used;
      need -= used;
    }
  }
  return gains.reduce((sum, g, i) => sum + (g.expiresAt > now ? left[i] : 0), 0);
}

/** Ce qui fait monter en fidélité : les points gagnés sur douze mois pour un client, les mois d'activité pour un chauffeur. */
export function loyalty(side: Side, entries: { kind: string; points: number; at: string }[], now: string): number {
  const from = iso(ms(now) - 365 * DAY);
  const year = entries.filter((e) => e.points > 0 && e.at >= from);
  if (side === 'client') return year.reduce((t, e) => t + e.points, 0);
  const rides = new Map<string, number>();
  for (const e of year) if (e.kind === 'ride') rides.set(local(e.at).month, (rides.get(local(e.at).month) ?? 0) + 1);
  return [...rides.values()].filter((n) => n >= PARAMS.loyalty.activeRides).length;
}
const step = (side: Side, done: number) =>
  PARAMS.loyalty.levels[side].findLast((l) => done >= l.from) ?? PARAMS.loyalty.levels[side][0];
/** Niveau de fidélité. Dépenser ses points ne fait pas redescendre. */
export function level(side: Side, done: number): { id: Level; done: number; next: { id: Level; missing: number } | null } {
  const next = PARAMS.loyalty.levels[side].find((l) => done < l.from);
  return { id: step(side, done).id, done, next: next ? { id: next.id, missing: next.from - done } : null };
}
/** Prix d'un avantage pour une personne, selon son niveau de fidélité. */
export const priceIn = (points: number, side: Side, done: number) => Math.round(points * (1 - step(side, done).off));

export type ClientRide = { pickupAt: string; bookedAt: string; electric: boolean; zeroM: number; shared: boolean };
/** Avancement des missions du mois pour un client. */
export function clientMissions(rides: ClientRide[], month: string): Partial<Record<MissionId, number>> {
  const mine = rides.filter((r) => local(r.pickupAt).month === month);
  const count = (f: (r: ClientRide) => boolean) => mine.filter(f).length;
  return {
    electric: count((r) => r.electric),
    lowCarbon: Math.floor(mine.reduce((t, r) => t + r.zeroM, 0) / 1000),
    shared: count((r) => r.shared),
    early: count((r) => Date.parse(r.pickupAt) - Date.parse(r.bookedAt) >= 48 * 3_600_000),
    offpeak: count((r) => {
      const { hour } = local(r.pickupAt);
      return hour >= 10 && hour < 16;
    }),
  };
}
export type DriverMonth = {
  zeroM: number;
  returns: number;
  km: number;
  score: number | null;
  /** Services du mois : durée, puis plus longue conduite sans vraie pause, en secondes. */
  shifts: { onlineS: number; longestS: number }[];
};
/** Un service long commence à deux heures et demie. Dix minutes de tolérance laissent le temps de trouver où s'arrêter. */
const LONG_S = 9_000;
const REST_S = REST.dueMin * 60 + 600;
/** Avancement des missions du mois pour un chauffeur. La conduite se juge sur deux cents kilomètres au moins. */
export const driverMissions = (m: DriverMonth): Partial<Record<MissionId, number>> => ({
  zeroKm: Math.floor(m.zeroM / 1000),
  empty: m.returns,
  smooth: m.km >= 200 && m.score !== null ? m.score : 0,
  rest: m.shifts.filter((x) => x.onlineS >= LONG_S && x.longestS <= REST_S).length,
});
