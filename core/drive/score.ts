import { counts, type DriveEvent, type DriveKind } from './events.ts';
import type { Limit } from './limits.ts';
import type { Step } from './trace.ts';

/** Ce qu'une conduite a représenté : la base sur laquelle les événements se comptent. */
export type Exposure = {
  meters: number;
  /** Secondes en mouvement, et part de ce temps sur des rues à la limitation documentée. */
  movingS: number;
  knownS: number;
  /** Somme des relances, vitesse × accélération positive × temps : elle mesure la conduite en à-coups. */
  surge: number;
  /** Appuis sur l'écran de l'application pendant que la voiture roule. */
  touches: number;
  trips: number;
};
export const NOTHING: Exposure = { meters: 0, movingS: 0, knownS: 0, surge: 0, touches: 0, trips: 0 };

export function exposure(steps: Step[], limits: (Limit | null)[] = [], touches = 0): Exposure {
  const out = { ...NOTHING, touches, trips: 1 };
  steps.forEach((s, i) => {
    out.meters += s.m;
    if (s.v < 1) return;
    out.movingS += s.dt;
    if (limits[i]?.sure === 'documented') out.knownS += s.dt;
    if (s.a > 0) out.surge += s.v * s.a * s.dt;
  });
  return out;
}
export const merge = (list: Exposure[]): Exposure =>
  list.reduce(
    (a, b) => ({
      meters: a.meters + b.meters,
      movingS: a.movingS + b.movingS,
      knownS: a.knownS + b.knownS,
      surge: a.surge + b.surge,
      touches: a.touches + b.touches,
      trips: a.trips + b.trips,
    }),
    NOTHING,
  );

export type PartId = 'speed' | 'braking' | 'smooth' | 'steady' | 'focus';
/**
 * Pondération. Points de départ, argumentés dans docs/DRIVER_SCORING_METHODOLOGY.md :
 * la vitesse pèse le plus parce qu'elle décide de la gravité d'un choc ; le freinage vient ensuite parce qu'il révèle l'anticipation ;
 * la souplesse et la régularité disent le confort et l'énergie ; l'attention, le téléphone touché en roulant.
 * `good` donne tous les points, `bad` n'en donne aucun, et l'on compte en ligne droite entre les deux.
 */
export const PARTS: Record<PartId, { weight: number; good: number; bad: number; unit: string }> = {
  speed: { weight: 30, good: 0, bad: 0.12, unit: 'du temps au-dessus de la limitation, selon l’excès' },
  braking: { weight: 25, good: 1, bad: 16, unit: 'freinages marqués pour 100 km' },
  smooth: { weight: 20, good: 2, bad: 24, unit: 'démarrages et virages marqués pour 100 km' },
  steady: { weight: 15, good: 0.13, bad: 0.32, unit: 'm/s² de relance en moyenne' },
  focus: { weight: 10, good: 2, bad: 30, unit: 'appuis sur l’écran par heure de conduite' },
};
/** En dessous, la part des rues à limitation documentée ne permet pas de juger la vitesse. */
const KNOWN_ENOUGH = 0.4;
/** Distance minimale, sur 60 jours, pour qu'un score soit autre chose que provisoire. */
export const ENOUGH_KM = 100;
export const SCORE_DAYS = 60;

export type DriveClass = 'safe' | 'advanced' | 'expert' | 'elite';
/** Le bas de la fourchette doit dépasser le seuil : une classe se prouve sur la distance, elle ne se tire pas au sort. */
export const CLASSES: { id: DriveClass; from: number; km: number }[] = [
  { id: 'safe', from: 60, km: 100 },
  { id: 'advanced', from: 75, km: 250 },
  { id: 'expert', from: 85, km: 600 },
  { id: 'elite', from: 92, km: 1_500 },
];

export type Part = { id: PartId; points: number; max: number; rate: number; unit: string; scored: boolean };
export type Score = {
  value: number;
  /** Fourchette à 90 % : peu de kilomètres donnent une large fourchette. */
  low: number;
  high: number;
  provisional: boolean;
  km: number;
  parts: Part[];
  class: DriveClass | null;
  next: { id: DriveClass; points: number; km: number } | null;
  strong: PartId[];
  advice: { part: PartId; from: number; to: number; gain: number } | null;
};

const clamp = (v: number) => Math.max(0, Math.min(1, v));
const share = (id: PartId, rate: number) => clamp((PARTS[id].bad - rate) / (PARTS[id].bad - PARTS[id].good));

/** Score de conduite sur 100, avec son détail et son incertitude. Il ne dépend que des événements comptés et de la distance. */
export function score(e: Exposure, events: Pick<DriveEvent, 'kind' | 'weight' | 'status'>[]): Score {
  const hundred = Math.max(e.meters, 1) / 100_000;
  const hours = Math.max(e.movingS, 1) / 3600;
  const heavy = (kinds: DriveKind[]) =>
    events.filter((x) => kinds.includes(x.kind) && counts(x)).reduce((t, x) => t + x.weight, 0);
  const brakes = heavy(['brake']);
  const jolts = heavy(['start', 'turn']);
  const rates: Record<PartId, number> = {
    speed: heavy(['speed']) / Math.max(e.knownS, 1),
    braking: brakes / hundred,
    smooth: jolts / hundred,
    steady: e.surge / Math.max(e.meters, 1),
    focus: e.touches / hours,
  };
  // Erreur type de chaque taux : un comptage de n événements se connaît à racine de n près.
  const minutes = Math.max(1, e.knownS / 60);
  const errors: Record<PartId, number> = {
    speed: Math.sqrt((Math.min(1, rates.speed) + 1 / minutes) / minutes),
    braking: Math.sqrt(brakes + 1) / hundred,
    smooth: Math.sqrt(jolts + 1) / hundred,
    steady: 0.05 / Math.sqrt(Math.max(1, e.trips)),
    focus: Math.sqrt(e.touches + 1) / hours,
  };
  const speedKnown = e.movingS > 0 && e.knownS / e.movingS >= KNOWN_ENOUGH;
  const parts = (Object.keys(PARTS) as PartId[]).map((id): Part => {
    const { weight, unit } = PARTS[id];
    const scored = id !== 'speed' || speedKnown;
    return { id, max: weight, points: scored ? weight * share(id, rates[id]) : 0, rate: rates[id], unit, scored };
  });
  const max = parts.reduce((t, p) => t + (p.scored ? p.max : 0), 0);
  const value = (100 * parts.reduce((t, p) => t + p.points, 0)) / max;
  const spread = Math.sqrt(
    parts.reduce((t, p) => {
      const { good, bad, weight } = PARTS[p.id];
      return p.scored ? t + ((weight * errors[p.id]) / (bad - good)) ** 2 : t;
    }, 0),
  );
  const half = Math.min(45, (1.64 * spread * 100) / max);
  const km = e.meters / 1000;
  const low = Math.max(0, value - half);
  const reached = CLASSES.filter((c) => low >= c.from && km >= c.km);
  const at = reached.length ? CLASSES.indexOf(reached[reached.length - 1]) : -1;
  const next = CLASSES[at + 1];
  return {
    value: Math.round(value),
    low: Math.round(low),
    high: Math.round(Math.min(100, value + half)),
    provisional: km < ENOUGH_KM,
    km: Math.round(km),
    parts: parts.map((p) => ({ ...p, points: Math.round(p.points * 10) / 10 })),
    class: at >= 0 ? CLASSES[at].id : null,
    next: next
      ? { id: next.id, points: Math.max(0, Math.ceil(next.from - low)), km: Math.max(0, Math.ceil(next.km - km)) }
      : null,
    strong: parts.filter((p) => p.scored && p.points >= p.max * 0.85).map((p) => p.id),
    advice: advise(parts, max),
  };
}

/** L'effort le plus rentable : la moitié du chemin sur l'indicateur qui coûte le plus de points, avec le gain exact. */
function advise(parts: Part[], max: number): Score['advice'] {
  const worst = parts.filter((p) => p.scored).sort((a, b) => b.max - b.points - (a.max - a.points))[0];
  if (!worst || worst.max - worst.points < 1) return null;
  const { good } = PARTS[worst.id];
  const from = Math.min(worst.rate, PARTS[worst.id].bad);
  const to = good + (from - good) / 2;
  const gain = Math.round((100 * (worst.max * share(worst.id, to) - worst.points)) / max);
  return gain > 0 ? { part: worst.id, from: worst.rate, to, gain } : null;
}
