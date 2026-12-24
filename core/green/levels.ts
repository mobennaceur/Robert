/**
 * Niveaux du programme écologique d'un chauffeur. Ils se calculent sur 90 jours glissants, à partir des seules courses enregistrées.
 * Rien ne s'achète : ni les points, ni l'argent, ni une compensation carbone ne changent un niveau.
 */
export type GreenLevel = 'starter' | 'silver' | 'gold' | 'elite';
export const WINDOW_DAYS = 90;

export type GreenFacts = {
  /** Kilomètres avec client, à vide, puis kilomètres sans émission à l'échappement. */
  paidM: number;
  emptyM: number;
  zeroM: number;
  /** Grammes émis, estimés, production de l'énergie comprise. */
  grams: number;
  /** L'énergie du véhicule a été contrôlée sur sa carte grise. */
  verified: boolean;
};

export type Rule = {
  id: GreenLevel;
  /** Grammes par kilomètre avec client, trajets à vide compris. */
  maxPerKm: number | null;
  minKm: number;
  minZero: number;
  maxEmpty: number | null;
};
/** Du plus simple au plus exigeant. Un hybride bien rempli atteint le deuxième niveau ; le dernier demande aussi peu de trajets à vide. */
export const GREEN_LEVELS: Rule[] = [
  { id: 'starter', maxPerKm: null, minKm: 0, minZero: 0, maxEmpty: null },
  { id: 'silver', maxPerKm: 200, minKm: 300, minZero: 0, maxEmpty: null },
  { id: 'gold', maxPerKm: 110, minKm: 600, minZero: 0, maxEmpty: null },
  { id: 'elite', maxPerKm: 25, minKm: 1_000, minZero: 0.95, maxEmpty: 0.35 },
];

export type Criterion = { id: 'perKm' | 'km' | 'zero' | 'empty' | 'verified'; ok: boolean; have: number; want: number };
export type GreenStanding = {
  level: GreenLevel;
  perKm: number;
  zero: number;
  empty: number;
  km: number;
  /** Ce qui sépare du niveau suivant, critère par critère. Vide au dernier niveau. */
  next: { level: GreenLevel; criteria: Criterion[] } | null;
};

export function criteria(f: GreenFacts, rule: Rule): Criterion[] {
  const km = f.paidM / 1000;
  const all = f.paidM + f.emptyM;
  const perKm = km > 0 ? f.grams / km : 0;
  const list: Criterion[] = [{ id: 'km', ok: km >= rule.minKm, have: km, want: rule.minKm }];
  if (rule.maxPerKm !== null) list.push({ id: 'perKm', ok: km > 0 && perKm <= rule.maxPerKm, have: perKm, want: rule.maxPerKm });
  if (rule.minZero)
    list.push({ id: 'zero', ok: all > 0 && f.zeroM / all >= rule.minZero, have: all ? f.zeroM / all : 0, want: rule.minZero });
  if (rule.maxEmpty !== null)
    list.push({
      id: 'empty',
      ok: all > 0 && f.emptyM / all <= rule.maxEmpty,
      have: all ? f.emptyM / all : 0,
      want: rule.maxEmpty,
    });
  if (rule.id !== 'starter') list.push({ id: 'verified', ok: f.verified, have: f.verified ? 1 : 0, want: 1 });
  return list;
}

export function greenStanding(f: GreenFacts): GreenStanding {
  let i = 0;
  while (i + 1 < GREEN_LEVELS.length && criteria(f, GREEN_LEVELS[i + 1]).every((c) => c.ok)) i++;
  const next = GREEN_LEVELS[i + 1];
  const km = f.paidM / 1000;
  const all = f.paidM + f.emptyM;
  return {
    level: GREEN_LEVELS[i].id,
    perKm: km > 0 ? Math.round(f.grams / km) : 0,
    zero: all ? f.zeroM / all : 0,
    empty: all ? f.emptyM / all : 0,
    km: Math.round(km),
    next: next ? { level: next.id, criteria: criteria(f, next) } : null,
  };
}
