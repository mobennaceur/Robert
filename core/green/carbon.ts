import type { Energy } from '../domain/params.ts';
import { type Basis, CATEGORY, type Carrier, FACTORS, FLEET, MARGIN, METHOD, REAL_USE, REFERENCE } from './factors.ts';

/** Ce que l'on sait de la consommation d'une voiture. */
export type EnergyCard = { energy: Energy; carrier: Carrier; per100: number; basis: Basis };

/** Fiche déclarée du véhicule. `per100` est la valeur d'homologation, lue sur le certificat de conformité. */
export type VehicleFacts = { energy: Energy | string; fuel?: string | null; per100?: number | null };

/** Achat d'énergie noté par le chauffeur : un plein ou une recharge complète, avec le compteur du véhicule. */
export type Purchase = { on: string; carrier: Carrier; quantity: number; odometer: number | null };

const isCarrier = (v: unknown): v is Carrier => typeof v === 'string' && v in FACTORS;
const energyOf = (v: string): Energy => (v in CATEGORY ? (v as Energy) : 'thermal');

/**
 * Consommation constatée entre deux relevés de compteur. Le premier achat remplit le réservoir et ne compte pas :
 * seule l'énergie remise ensuite a fait rouler la voiture. Moins de 300 km ne suffisent pas à conclure.
 */
export function observed(purchases: Purchase[]): { carrier: Carrier; per100: number; meters: number } | null {
  const list = purchases.filter((p) => p.odometer !== null && p.quantity > 0).sort((a, b) => a.odometer! - b.odometer!);
  if (list.length < 3) return null;
  const { carrier } = list[list.length - 1];
  const same = list.filter((p) => p.carrier === carrier);
  if (same.length < 3) return null;
  const km = same[same.length - 1].odometer! - same[0].odometer!;
  if (km < 300) return null;
  const used = same.slice(1).reduce((t, p) => t + p.quantity, 0);
  const per100 = (used / km) * 100;
  // Un oubli de saisie donne une consommation impossible : elle n'est pas retenue.
  const [low, high] = FACTORS[carrier].unit === 'kWh' ? [9, 45] : [2, 25];
  return per100 >= low && per100 <= high ? { carrier, per100, meters: km * 1000 } : null;
}

/** Consommation retenue pour une voiture : achats d'énergie, sinon homologation majorée, sinon moyenne de sa catégorie. */
export function energyCard(v: VehicleFacts, purchases: Purchase[] = []): EnergyCard {
  const energy = energyOf(v.energy);
  const seen = observed(purchases);
  if (seen) return { energy, carrier: seen.carrier, per100: seen.per100, basis: 'purchases' };
  const usual = CATEGORY[energy];
  const carrier = isCarrier(v.fuel) ? v.fuel : usual.carrier;
  if (v.per100 && v.per100 > 0) return { energy, carrier, per100: v.per100 * REAL_USE, basis: 'homologated' };
  return { energy, carrier, per100: energy === 'thermal' ? (FLEET[carrier] ?? usual.per100) : usual.per100, basis: 'category' };
}

/** Grammes de CO2 équivalent émis par kilomètre : à l'échappement, puis pour produire l'énergie. */
export function gramsPerKm(card: Pick<EnergyCard, 'carrier' | 'per100'>): { direct: number; upstream: number; total: number } {
  const f = FACTORS[card.carrier];
  const perKm = card.per100 / 100;
  const direct = perKm * f.direct * 1000;
  const upstream = perKm * f.upstream * 1000;
  return { direct, upstream, total: direct + upstream };
}

/** Dixièmes de kilo. Avant la course, les émissions sont une prévision : elles s'annoncent et se comparent à cette précision, jamais au gramme. */
export const tenths = (grams: number): number => Math.round(grams / 100);

export type Trip = {
  /** Distance avec le client à bord. */
  paidM: number;
  /** Distance roulée à vide pour venir le chercher : elle appartient à la course. */
  emptyM: number;
  passengers?: number;
  card: EnergyCard;
};
/**
 * Bilan carbone d'une course, en grammes. Trois natures de chiffres qui ne s'additionnent jamais :
 * - `direct`, `upstream`, `total` : émissions ESTIMÉES à partir de la distance ;
 * - `avoided` : écart avec le scénario de référence, donc une comparaison ;
 * - les émissions MESURÉES viennent des achats d'énergie (`measured`) et ne se rapportent qu'à une période.
 */
export type Footprint = {
  method: string;
  basis: Basis;
  energy: Energy;
  carrier: Carrier;
  per100: number;
  /** Énergie estimée pour la course, en litres ou en kWh. */
  used: number;
  paidM: number;
  emptyM: number;
  direct: number;
  upstream: number;
  total: number;
  /** Marge de l'estimation, en part du total. */
  margin: number;
  reference: number;
  /** Référence moins estimation. Négatif quand la course a émis plus que la référence. */
  avoided: number;
  passengers: number;
  perPassenger: number;
};

export function footprint(trip: Trip): Footprint {
  const { paidM, emptyM, card } = trip;
  const km = (paidM + emptyM) / 1000;
  const g = gramsPerKm(card);
  const direct = Math.round(g.direct * km);
  const upstream = Math.round(g.upstream * km);
  const total = direct + upstream;
  const reference = Math.round(gramsPerKm(REFERENCE).total * km);
  const passengers = Math.max(1, Math.round(trip.passengers ?? 1));
  return {
    method: METHOD,
    basis: card.basis,
    energy: card.energy,
    carrier: card.carrier,
    per100: Math.round(card.per100 * 100) / 100,
    used: Math.round(card.per100 * km) / 100,
    paidM: Math.round(paidM),
    emptyM: Math.round(emptyM),
    direct,
    upstream,
    total,
    margin: MARGIN[card.basis],
    reference,
    avoided: reference - total,
    passengers,
    perPassenger: Math.round(total / passengers),
  };
}

/** Émissions MESURÉES d'une période : l'énergie réellement achetée, multipliée par son facteur. */
export function measured(purchases: Purchase[]): { direct: number; upstream: number; total: number; count: number } {
  let direct = 0;
  let upstream = 0;
  for (const p of purchases) {
    const f = FACTORS[p.carrier];
    direct += p.quantity * f.direct * 1000;
    upstream += p.quantity * f.upstream * 1000;
  }
  return {
    direct: Math.round(direct),
    upstream: Math.round(upstream),
    total: Math.round(direct + upstream),
    count: purchases.length,
  };
}
