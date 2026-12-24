import { distanceM, type Point } from '../domain/geo.ts';
import type { Carrier } from '../green/factors.ts';
import { near, pointOf, records } from './opendatasoft.ts';

/**
 * Où reprendre de l'énergie, près d'un point : bornes Belib' de Paris et leur disponibilité, ou stations et prix affichés.
 * Données publiques, lues directement par le téléphone, sans clé ni compte.
 */
export type EnergySpot = {
  id: string;
  name: string;
  at: Point;
  meters: number;
  /** Bornes libres et bornes en service. Vide pour une station. */
  free: number | null;
  total: number | null;
  /** Prix en euros par litre. Vide pour une borne : son tarif dépend de l'abonnement. */
  price: number | null;
  /** Dernière mise à jour donnée par la source. */
  updated: string | null;
  source: string;
};
export interface EnergyAround {
  around(at: Point, carrier: Carrier): Promise<EnergySpot[]>;
}

const PARIS = 'https://opendata.paris.fr';
const BELIB = 'belib-points-de-recharge-pour-vehicules-electriques-disponibilite-temps-reel';
const ECONOMY = 'https://data.economie.gouv.fr';
const PRICES = 'prix-des-carburants-en-france-flux-instantane-v2';
/** Colonne du prix, pour chaque énergie des voitures. */
const COLUMN: Partial<Record<Carrier, string>> = { diesel: 'gazole', petrol: 'sp98', e10: 'e10', e85: 'e85', lpg: 'gplc' };

const latest = (a: string | null, b: string | null) => (a && b ? (a > b ? a : b) : (a ?? b));

/** Regroupe les points de recharge d'une même station : c'est elle que le chauffeur rejoint. */
export function readBelib(rows: any[], from: Point): EnergySpot[] {
  const spots = new Map<string, EnergySpot>();
  for (const r of rows) {
    const at = pointOf(r.coordonneesxy);
    const name = typeof r.adresse_station === 'string' ? r.adresse_station : null;
    if (!at || !name) continue;
    const state = String(r.statut_pdc ?? '').toLowerCase();
    const free = state === 'disponible';
    // Une borne en maintenance ou pas encore ouverte ne compte pas.
    if (!free && !state.startsWith('occup') && !state.startsWith('réserv')) continue;
    const s = spots.get(name) ?? {
      id: name,
      name,
      at,
      meters: distanceM(from, at),
      free: 0,
      total: 0,
      price: null,
      updated: null,
      source: 'Belib’, Ville de Paris',
    };
    s.total = (s.total ?? 0) + 1;
    if (free) s.free = (s.free ?? 0) + 1;
    s.updated = latest(s.updated, typeof r.last_updated === 'string' ? r.last_updated : null);
    spots.set(name, s);
  }
  // Une borne libre un peu plus loin vaut mieux qu'une station pleine.
  return [...spots.values()].sort((a, b) => Number(!!b.free) - Number(!!a.free) || a.meters - b.meters).slice(0, 5);
}

export function readPrices(rows: any[], from: Point, column: string): EnergySpot[] {
  const out: EnergySpot[] = [];
  for (const r of rows) {
    const at = pointOf(r.geom);
    const price = Number(r[`${column}_prix`]);
    // Un prix hors de cette plage est une erreur de saisie de la station.
    if (!at || !(price > 0.4 && price < 4)) continue;
    out.push({
      id: String(r.id),
      name: [r.adresse, r.ville].filter(Boolean).join(', '),
      at,
      meters: distanceM(from, at),
      free: null,
      total: null,
      price,
      updated: typeof r[`${column}_maj`] === 'string' ? r[`${column}_maj`] : null,
      source: 'prix-carburants.gouv.fr',
    });
  }
  // Dix centimes de moins au litre ne valent pas quatre kilomètres : la distance pèse dans l'ordre.
  return out.sort((a, b) => rank(a) - rank(b)).slice(0, 5);
}
/** Coût d'un plein de 35 litres, trajet d'aller compris au prix d'un kilomètre courant. */
const rank = (s: EnergySpot) => (s.price ?? 0) * 35 + (s.meters / 1000) * 1.35 * 0.25;

export const openEnergy = (paris = PARIS, economy = ECONOMY): EnergyAround => ({
  async around(at, carrier) {
    if (carrier === 'electricity')
      return readBelib(await records(paris, BELIB, { where: near('coordonneesxy', at, 2), limit: '100' }), at);
    const column = COLUMN[carrier];
    if (!column) return [];
    const where = `${near('geom', at, 5)} and ${column}_prix is not null`;
    return readPrices(await records(economy, PRICES, { where, limit: '100' }), at, column);
  },
});
