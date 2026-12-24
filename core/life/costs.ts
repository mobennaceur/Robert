import type { Carrier } from '../green/factors.ts';

/**
 * Rentabilité réelle d'un chauffeur. Tout est en centimes et tout vient de lui : ses courses, ses dépenses, sa consommation.
 * Une donnée absente n'est pas devinée : elle est signalée, et l'écran dit ce que le résultat ne compte pas encore.
 */
export const EXPENSES = {
  energy: { label: 'Énergie', monthly: false },
  upkeep: { label: 'Entretien et pneus', monthly: false },
  cleaning: { label: 'Lavage', monthly: false },
  parking: { label: 'Stationnement et péages', monthly: false },
  insurance: { label: 'Assurance', monthly: true },
  car: { label: 'Loyer ou crédit de la voiture', monthly: true },
  phone: { label: 'Téléphone', monthly: true },
  accounting: { label: 'Comptabilité', monthly: true },
  fees: { label: 'Cotisations et taxes fixes', monthly: true },
  other: { label: 'Autre', monthly: false },
} as const;
export type ExpenseKind = keyof typeof EXPENSES;
export const EXPENSE_KINDS = Object.keys(EXPENSES) as ExpenseKind[];

/** Dépense notée par le chauffeur. `every` : elle revient chaque mois. Une dépense d'énergie porte sa quantité et le compteur. */
export type Expense = {
  kind: string;
  amount: number;
  on: string;
  every: boolean;
  quantity: number | null;
  carrier: string | null;
  odometer: number | null;
};

/**
 * Cotisations d'un micro-entrepreneur, prestations de services : 21,2 % du chiffre d'affaires en 2026 (economie.gouv.fr, 6 mars 2026).
 * Une société calcule les siennes sur la rémunération : le chauffeur indique alors le taux qu'il met de côté.
 */
export const SOCIAL = { micro: 0.212, sole: null, company: null } as const;

export type CostCard = {
  /** Prix payé pour un litre ou un kWh, et consommation pour 100 km. */
  energyPrice: number | null;
  per100: number;
  carrier: Carrier;
  /** Entretien, pneus et lavage par kilomètre, constatés sur les dépenses. */
  careKm: number | null;
  /** Charges qui reviennent chaque mois. */
  fixedMonth: number;
  /** Part du chiffre d'affaires mise de côté pour les cotisations. */
  social: number;
  /** Ce qui manque pour que le résultat soit complet. */
  missing: ('energy' | 'care' | 'insurance' | 'car' | 'social')[];
};

const DAYS_CARE = 180;
const days = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 86_400_000;

/**
 * Fiche de coût tirée des dépenses notées. L'entretien se répartit sur les kilomètres des six derniers mois :
 * un train de pneus ne pèse pas tout entier sur la semaine où il a été payé.
 */
export function costCard(input: {
  expenses: Expense[];
  per100: number;
  carrier: Carrier;
  /** Kilomètres enregistrés sur la même période de six mois. */
  km: number;
  today: string;
  social: number | null;
}): CostCard {
  const { expenses, today, km } = input;
  const fills = expenses.filter((e) => e.kind === 'energy' && e.quantity && e.quantity > 0 && days(e.on, today) <= 90);
  const quantity = fills.reduce((t, e) => t + (e.quantity as number), 0);
  const recent = expenses.filter((e) => days(e.on, today) <= DAYS_CARE && days(e.on, today) >= 0);
  const care = recent.filter((e) => !e.every && (e.kind === 'upkeep' || e.kind === 'cleaning')).reduce((t, e) => t + e.amount, 0);
  // Une charge mensuelle s'applique depuis sa première date ; la plus récente de chaque nature remplace les précédentes.
  const monthly = new Map<string, Expense>();
  for (const e of expenses.filter((x) => x.every && x.on <= today).sort((a, b) => a.on.localeCompare(b.on)))
    monthly.set(e.kind, e);
  const has = (k: ExpenseKind) => monthly.has(k) || recent.some((e) => e.kind === k);
  const missing: CostCard['missing'] = [];
  if (!quantity) missing.push('energy');
  if (!care || km < 200) missing.push('care');
  if (!has('insurance')) missing.push('insurance');
  if (!has('car')) missing.push('car');
  if (input.social === null) missing.push('social');
  return {
    energyPrice: quantity ? fills.reduce((t, e) => t + e.amount, 0) / quantity : null,
    per100: input.per100,
    carrier: input.carrier,
    careKm: care && km >= 200 ? care / km : null,
    fixedMonth: [...monthly.values()].reduce((t, e) => t + e.amount, 0),
    social: input.social ?? 0,
    missing,
  };
}
/** Ce que coûte un kilomètre de plus : énergie, entretien, pneus. Les charges fixes n'y sont pas, elles courent de toute façon. */
export const perKm = (c: CostCard) => ((c.energyPrice ?? 0) * c.per100) / 100 + (c.careKm ?? 0);

export type Activity = {
  /** Prix payés par les clients, prélèvements de la plateforme, autres recettes (apports, visites, attentes). */
  fares: number;
  fees: number;
  extras: number;
  paidM: number;
  emptyM: number;
  /** Mètres roulés pour une autre plateforme : ils coûtent la même énergie et le même entretien. */
  otherM: number;
  /** Part du prix prélevée ici, sans celle des autres plateformes. */
  cut: number;
  onlineS: number;
  rides: number;
  /** Jours de la période, pour la part des charges mensuelles. */
  days: number;
};
export type Profit = {
  income: number;
  fees: number;
  energy: number;
  care: number;
  fixed: number;
  social: number;
  /** Ce qui reste au chauffeur, avant impôt sur le revenu. */
  net: number;
  perHour: number | null;
  perKm: number | null;
  /** Ce que coûtent les kilomètres sans client. */
  emptyCost: number;
  /** Prix au kilomètre payé par un client sous lequel la course coûte au lieu de rapporter. */
  floorKm: number | null;
};

export function profit(a: Activity, c: CostCard): Profit {
  const own = (a.paidM + a.emptyM) / 1000;
  const km = own + a.otherM / 1000;
  const income = a.fares + a.extras;
  const energy = Math.round((km * (c.energyPrice ?? 0) * c.per100) / 100);
  const care = Math.round(km * (c.careKm ?? 0));
  const fixed = Math.round((c.fixedMonth * a.days) / 30.4);
  // Une attente ou un apport se déclare comme une course : tout ce qui est encaissé cotise.
  const social = Math.round(income * c.social);
  const net = income - a.fees - energy - care - fixed - social;
  const hours = a.onlineS / 3600;
  const paidKm = a.paidM / 1000;
  const kept = 1 - a.cut - c.social;
  return {
    income,
    fees: a.fees,
    energy,
    care,
    fixed,
    social,
    net,
    perHour: hours >= 0.25 ? Math.round(net / hours) : null,
    perKm: km >= 1 ? Math.round(net / km) : null,
    emptyCost: Math.round((a.emptyM / 1000) * perKm(c)),
    // Les kilomètres faits ailleurs portent leur part des coûts : ils n'alourdissent pas le prix plancher d'ici.
    floorKm: paidKm >= 1 && kept > 0 ? Math.round(((energy + care + fixed) * own) / km / paidKm / kept) : null,
  };
}

/** Ce que laisse une course précise : le net annoncé, moins ses kilomètres, à vide compris, et les cotisations qu'elle déclenche. */
export function rideLeaves(ride: { price: number; net: number; km: number }, c: { km: number; social: number }): number {
  return Math.round(ride.net - ride.km * c.km - ride.price * c.social);
}
