import { type Footprint, gramsPerKm, measured, type Purchase } from './carbon.ts';
import { CATEGORY, FACTORS, METHOD, SOURCES } from './factors.ts';
import type { GreenFacts } from './levels.ts';

/** Course réduite à ce qu'un bilan environnemental utilise. */
export type CarbonRide = {
  id: string;
  /** Jour de la course à Paris, AAAA-MM-JJ. */
  day: string;
  driverId: string | null;
  vehicle: string;
  /** Voyageur, pour le bilan d'une entreprise. */
  traveller?: string;
  footprint: Footprint;
};
export type Sum = {
  rides: number;
  paidM: number;
  emptyM: number;
  zeroM: number;
  direct: number;
  upstream: number;
  total: number;
  reference: number;
  avoided: number;
};
const EMPTY: Sum = { rides: 0, paidM: 0, emptyM: 0, zeroM: 0, direct: 0, upstream: 0, total: 0, reference: 0, avoided: 0 };

export function add(sum: Sum, f: Footprint): Sum {
  return {
    rides: sum.rides + 1,
    paidM: sum.paidM + f.paidM,
    emptyM: sum.emptyM + f.emptyM,
    zeroM: sum.zeroM + (f.direct === 0 ? f.paidM + f.emptyM : 0),
    direct: sum.direct + f.direct,
    upstream: sum.upstream + f.upstream,
    total: sum.total + f.total,
    reference: sum.reference + f.reference,
    avoided: sum.avoided + f.avoided,
  };
}
export const sumUp = (list: { footprint: Footprint }[]): Sum => list.reduce((s, r) => add(s, r.footprint), EMPTY);

export type Group = { key: string } & Sum;
export function groupUp(list: CarbonRide[], key: (r: CarbonRide) => string): Group[] {
  const out = new Map<string, Sum>();
  for (const r of list) out.set(key(r), add(out.get(key(r)) ?? EMPTY, r.footprint));
  return [...out].map(([k, s]) => ({ key: k, ...s }));
}

/** Lundi de la semaine d'un jour, AAAA-MM-JJ. */
export function weekOf(day: string): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}
export const monthOf = (day: string) => day.slice(0, 7);
export type Step = 'day' | 'week' | 'month';
const KEY: Record<Step, (day: string) => string> = { day: (d) => d, week: weekOf, month: monthOf };

/** Évolution dans le temps, du plus ancien au plus récent. Une période sans course ne s'invente pas. */
export const series = (list: CarbonRide[], step: Step): Group[] =>
  groupUp(list, (r) => KEY[step](r.day)).sort((a, b) => a.key.localeCompare(b.key));

export const factsOf = (list: CarbonRide[], verified: boolean): GreenFacts => {
  const s = sumUp(list);
  return { paidM: s.paidM, emptyM: s.emptyM, zeroM: s.zeroM, grams: s.total, verified };
};

/**
 * Les mêmes kilomètres dans une voiture électrique de catégorie : ce qu'une entreprise gagnerait à la choisir.
 * Une comparaison entre deux estimations, jamais une mesure.
 */
export function inElectric(byEnergy: Group[]): { rides: number; saved: number } {
  const perKm = gramsPerKm(CATEGORY.electric).total;
  const others = byEnergy.filter((g) => g.key !== 'electric');
  return {
    rides: others.reduce((t, g) => t + g.rides, 0),
    saved: Math.round(others.reduce((t, g) => t + Math.max(0, g.total - ((g.paidM + g.emptyM) / 1000) * perKm), 0)),
  };
}

/** Écart entre l'estimation et l'énergie réellement achetée sur la même période. */
export function compare(list: CarbonRide[], purchases: Purchase[]) {
  const real = measured(purchases);
  const estimated = sumUp(list).total;
  return { measured: real, estimated, gap: estimated ? (real.total - estimated) / estimated : null };
}

const cell = (v: string | number) => (typeof v === 'number' ? String(v).replace('.', ',') : `"${v.replaceAll('"', '""')}"`);
/** Export pour un bilan d'émissions : une ligne par course, la méthode et ses sources en tête. */
export function toCsv(list: CarbonRide[]): string {
  const rows = list.map((r) => {
    const f = r.footprint;
    return [
      r.day,
      r.id,
      r.traveller ?? '',
      r.vehicle,
      FACTORS[f.carrier].label,
      f.paidM / 1000,
      f.emptyM / 1000,
      f.used,
      FACTORS[f.carrier].unit,
      f.direct / 1000,
      f.upstream / 1000,
      f.total / 1000,
      f.reference / 1000,
      f.avoided / 1000,
      Math.round(f.margin * 100),
    ];
  });
  const head = [
    'Date',
    'Course',
    'Voyageur',
    'Véhicule',
    'Énergie',
    'Km avec client',
    'Km à vide',
    'Énergie estimée',
    'Unité',
    'Émissions à l’échappement (kg CO2e)',
    'Production de l’énergie (kg CO2e)',
    'Total estimé (kg CO2e)',
    'Référence (kg CO2e)',
    'Écart avec la référence (kg CO2e)',
    'Marge (± %)',
  ];
  return [
    [`Méthode ${METHOD}`, 'Émissions estimées, énergie et production de l’énergie, hors fabrication du véhicule'],
    ...SOURCES.map((s) => [s.what, `${s.who}, ${s.url}`]),
    [],
    head,
    ...rows,
  ]
    .map((line) => line.map(cell).join(';'))
    .join('\r\n');
}
