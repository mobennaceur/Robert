import { PARAMS } from '../domain/params.ts';
import { local } from '../domain/time.ts';
import { REST } from '../life/rest.ts';
import type { MissionId } from './rules.ts';

/** Livre de points : solde, niveau et missions. Aucune de ces règles ne touche à la base. */
export type Level = (typeof PARAMS.loyalty.levels)[number]['id'];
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

/** Niveau de fidélité, selon les points gagnés sur douze mois. Dépenser ses points ne fait pas redescendre. */
export function level(overYear: number): { id: Level; next: { id: Level; missing: number } | null } {
  const { levels } = PARAMS.loyalty;
  let i = 0;
  while (i + 1 < levels.length && overYear >= levels[i + 1].from) i++;
  const next = levels[i + 1];
  return { id: levels[i].id, next: next ? { id: next.id, missing: next.from - overYear } : null };
}
/** Prix d'un avantage pour une personne : le dernier niveau de fidélité le réduit d'un quart. */
export const priceIn = (points: number, overYear: number) =>
  Math.round(points * (level(overYear).id === 'cyan' ? 1 - PARAMS.loyalty.cyanDiscount : 1));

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
