import { distanceM, type Point } from '../domain/geo.ts';

/**
 * Conseil de positionnement. Pour chaque secteur atteignable, il estime ce que rapporterait une heure en y allant maintenant :
 * temps d'y aller, attente probable, course moyenne, kilomètres à vide. Il le compare à rester sur place, et ne conseille de bouger
 * que si le gain est net. Chaque conseil donne ses raisons et sera jugé sur l'attente constatée.
 */
export type Happening = {
  id: string;
  kind: 'show' | 'train' | 'plane';
  name: string;
  at: Point;
  /** Fenêtre pendant laquelle les gens sortent ou arrivent. */
  from: number;
  to: number;
  /** Personnes attendues, si la source le dit. */
  people: number | null;
  source: string;
};
/** Part des personnes qui prennent une voiture avec chauffeur en sortant. Hypothèse de départ, à régler sur les attentes constatées. */
export const SHARE = { show: 0.012, train: 0.02, plane: 0.03 } as const;

export type Around = { at: Point; name: string; looks: number; asks: number; free: number };
export type Me = {
  at: Point;
  /** Revenu net moyen d'une course, sa durée et le coût d'un kilomètre. */
  rideNet: number;
  rideMin: number;
  costKm: number;
  /** Où le chauffeur rentre : une course vers chez lui vaut plus en fin de journée. */
  home: Point | null;
};
export type Option = {
  at: Point;
  name: string;
  /** Minutes et mètres pour y aller. Zéro : rester sur place. */
  goMin: number;
  goM: number;
  /** Attente estimée avant une course, en minutes, et gain horaire estimé en centimes. */
  waitMin: number;
  perHour: number;
  looks: number;
  asks: number;
  free: number;
  happening: Happening | null;
  /** Nombre d'observations derrière l'estimation. */
  sure: 'low' | 'medium' | 'good';
};
export type Advice = { move: boolean; best: Option; stay: Option; gain: number; others: Option[] };

/** Une recherche sur huit devient une demande : c'est le taux constaté dans les journaux de la carte. */
const CONVERT = 0.13;
const WINDOW_H = 0.5;
const MAX_WAIT = 60;
const APPROACH_MIN = 4;

/** Demandes attendues par heure dans un secteur, à l'heure où le chauffeur y arriverait. */
function rate(a: Around, events: Happening[], arriveAt: number): { perHour: number; event: Happening | null } {
  let perHour = (a.asks + a.looks * CONVERT) / WINDOW_H;
  let event: Happening | null = null;
  for (const e of events) {
    if (distanceM(e.at, a.at) > 700 || e.people === null) continue;
    // La sortie doit être en cours, ou commencer dans les dix minutes qui suivent l'arrivée.
    if (arriveAt > e.to || arriveAt < e.from - 10 * 60_000) continue;
    const hours = Math.max(0.25, (e.to - e.from) / 3_600_000);
    perHour += (e.people * SHARE[e.kind]) / hours;
    if (!event || (e.people ?? 0) > (event.people ?? 0)) event = e;
  }
  return { perHour, event };
}

export function advise(
  me: Me,
  here: Around,
  spots: Around[],
  events: Happening[],
  now: number,
  minutes: (a: Point, b: Point) => number,
): Advice {
  const value = (a: Around, goMin: number, goM: number): Option => {
    const { perHour, event } = rate(a, events, now + goMin * 60_000);
    // Les chauffeurs libres sur place passent avant : chacun prend sa part des demandes.
    const waitMin = Math.min(MAX_WAIT, perHour > 0 ? (60 * (a.free + 1)) / perHour : MAX_WAIT);
    const cycle = goMin + waitMin + APPROACH_MIN + me.rideMin;
    const seen = a.looks + a.asks * 3 + (event ? 6 : 0);
    return {
      at: a.at,
      name: a.name,
      goMin: Math.round(goMin),
      goM: Math.round(goM),
      waitMin: Math.round(waitMin),
      perHour: Math.round(((me.rideNet - (goM / 1000) * me.costKm) * 60) / cycle),
      looks: a.looks,
      asks: a.asks,
      free: a.free,
      happening: event,
      sure: seen >= 15 ? 'good' : seen >= 6 ? 'medium' : 'low',
    };
  };
  const stay = value(here, 0, 0);
  const list = spots
    .map((s) => value(s, minutes(me.at, s.at), distanceM(me.at, s.at) * 1.35))
    .filter((o) => o.goMin >= 1)
    .sort((a, b) => b.perHour - a.perHour);
  const top = list[0];
  // Bouger coûte du temps et de l'énergie sûrs, pour un gain estimé : il faut au moins 15 % et deux euros de mieux.
  const move = !!top && top.sure !== 'low' && top.perHour >= stay.perHour * 1.15 && top.perHour - stay.perHour >= 200;
  const best = move ? top : stay;
  return { move, best, stay, gain: best.perHour - stay.perHour, others: list.filter((o) => o !== best).slice(0, 3) };
}

/** Conseil suivi, puis attente constatée : le moteur rend des comptes. */
export type Outcome = { at: number; name: string; promised: number; found: number | null };
export function trackRecord(list: Outcome[]): { followed: number; promised: number; found: number } | null {
  const done = list.filter((o) => o.found !== null);
  if (!done.length) return null;
  const mean = (f: (o: Outcome) => number) => Math.round(done.reduce((t, o) => t + f(o), 0) / done.length);
  return { followed: done.length, promised: mean((o) => o.promised), found: mean((o) => o.found as number) };
}
