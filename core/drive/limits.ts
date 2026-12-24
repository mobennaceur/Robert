import type { LngLat } from '../live/grid.ts';

/**
 * Limitation de vitesse en un point, avec ce que l'on sait de sa source.
 * `documented` : lue dans une base qui la rattache à cette rue. `assumed` : déduite d'une règle générale.
 * Seule la première sert à évaluer quelqu'un.
 */
export type Limit = { kmh: number; sure: 'documented' | 'assumed'; source: string };

/** Fournisseur de limitations. Chaque point de la trace reçoit sa limitation, ou rien. */
export interface SpeedLimits {
  along(line: LngLat[]): Promise<(Limit | null)[]>;
}

/** Règle générale à Paris depuis le 30 août 2021 : 30 km/h, sauf axes désignés. Une règle, pas une mesure : elle reste supposée. */
export const PARIS_RULE: Limit = { kmh: 30, sure: 'assumed', source: 'règle générale à Paris' };
