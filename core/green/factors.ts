import type { Energy } from '../domain/params.ts';

/**
 * Facteurs d'émission et consommations de référence. Chaque valeur porte sa source ; aucune autre partie du code n'en contient.
 * Méthode : information GES des prestations de transport (articles L. 1431-3 et D. 1431-1 et suivants du code des transports).
 * Périmètre légal : énergie consommée et production de cette énergie. La fabrication du véhicule n'y entre pas.
 */
export const METHOD = 'ges-1';

export type Carrier = 'electricity' | 'e10' | 'petrol' | 'e85' | 'diesel' | 'lpg';
export type Factor = { label: string; unit: 'L' | 'kWh'; upstream: number; direct: number };

/** Kilogrammes de CO2 équivalent par litre ou par kWh. Arrêté du 10 avril 2012, annexe I, modifiée par l'arrêté du 26 avril 2017. */
export const FACTORS: Record<Carrier, Factor> = {
  electricity: { label: 'électricité', unit: 'kWh', upstream: 0.048, direct: 0 },
  e10: { label: 'SP95-E10', unit: 'L', upstream: 0.55, direct: 2.22 },
  petrol: { label: 'essence SP95 ou SP98', unit: 'L', upstream: 0.53, direct: 2.26 },
  e85: { label: 'superéthanol E85', unit: 'L', upstream: 1.09, direct: 0.37 },
  diesel: { label: 'gazole', unit: 'L', upstream: 0.66, direct: 2.51 },
  lpg: { label: 'GPL', unit: 'L', upstream: 0.26, direct: 1.6 },
};

/** Majoration que l'arrêté applique à la consommation homologuée d'un taxi ou d'un VTC (article 3, II). */
export const REAL_USE = 1.2;

/** D'où vient la consommation retenue, de la plus sûre à la moins sûre, avec la marge annoncée à l'écran. */
export type Basis = 'purchases' | 'homologated' | 'category';
export const MARGIN: Record<Basis, number> = { purchases: 0.05, homologated: 0.15, category: 0.3 };

/**
 * Consommations retenues quand le véhicule n'en déclare aucune, pour 100 km.
 * Essence et gazole : moyenne des voitures en circulation en France en 2024 (CCFA d'après le SDES), déjà en usage réel.
 * Électrique et hybride : ordre de grandeur des berlines utilisées en VTC, majoré de 20 % comme le prévoit l'arrêté.
 * Hybride rechargeable : sans recharge déclarée, il compte comme un hybride simple.
 */
export const CATEGORY: Record<Energy, { carrier: Carrier; per100: number }> = {
  electric: { carrier: 'electricity', per100: 16.5 * REAL_USE },
  hybrid: { carrier: 'e10', per100: 4.8 * REAL_USE },
  plugin: { carrier: 'e10', per100: 4.8 * REAL_USE },
  thermal: { carrier: 'petrol', per100: 6.7 },
};
export const FLEET: Partial<Record<Carrier, number>> = { petrol: 6.7, e10: 6.7, diesel: 5.9 };

/** Scénario de comparaison : la même course, avec la même part à vide, dans la voiture à essence moyenne du parc français. */
export const REFERENCE = { label: 'voiture à essence moyenne en circulation', carrier: 'petrol', per100: 6.7 } as const;

export const SOURCES = [
  {
    what: 'Facteurs d’émission par litre et par kWh',
    who: 'Arrêté du 10 avril 2012, annexe I, modifié par l’arrêté du 26 avril 2017',
    url: 'https://aida.ineris.fr/node/27325',
  },
  {
    what: 'Consommation homologuée majorée de 20 % pour un taxi ou un VTC',
    who: 'Arrêté du 10 avril 2012, article 3, II',
    url: 'https://aida.ineris.fr/node/27326',
  },
  {
    what: 'Consommation moyenne des voitures en circulation : 6,7 L d’essence, 5,9 L de gazole aux 100 km',
    who: 'CCFA, données SDES, édition 2025',
    url: 'https://ccfa.fr/wp-content/uploads/2026/05/CCFA-2025-FR-53-54.pdf',
  },
  {
    what: 'Obligation d’informer le client des émissions de son trajet',
    who: 'Code des transports, article L. 1431-3',
    url: 'https://www.ecologie.gouv.fr/politiques-publiques/information-ges-prestations-transport',
  },
] as const;
