import type { Line } from '../domain/geo.ts';
import type { LngLat } from '../live/grid.ts';
import type { RideState } from '../live/protocol.ts';
import type { Level } from './alarm.ts';
import type { Anomaly, CheckStage, Reason } from './watch.ts';

/**
 * Ce qu'un proche voit d'une course partagée. Le nécessaire pour savoir où en est la personne et avec qui :
 * ni le numéro du chauffeur, ni le prix, ni les trajets passés.
 */
export type Snapshot = {
  v: 1;
  realm: 'simulation' | 'room' | 'real';
  /** Heure du monde, puis heure de l'envoi. */
  now: number;
  who: string;
  role: 'client' | 'driver';
  state: RideState;
  from: string;
  to: string;
  goal: LngLat;
  plan: Line;
  /** Itinéraire du moment, s'il n'est plus celui qui était prévu. */
  guide: Line | null;
  car: { at: LngLat; ahead: LngLat; ageS: number; meters: number } | null;
  minutes: number;
  end: number;
  extraM: number;
  driver: string;
  model: string;
  plate: string;
  check: { kind: Anomaly; stage: CheckStage; minutes: number; driver: Reason | null } | null;
  alarm: { level: Level; at: number; duress: boolean } | null;
  /** Course terminée : la page le dit, puis cesse de suivre. */
  over: { state: 'done' | 'cancelled'; at: number } | null;
};
/** Ce qu'un proche peut renvoyer : il suit, ou il a vu l'alerte. */
export type FromRelative = { t: 'hello' | 'seen'; name: string };

/** Durée de vie d'un partage après l'arrivée. */
export const SHARE_AFTER_MS = 30 * 60_000;
