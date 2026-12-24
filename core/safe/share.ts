import type { Line } from '../domain/geo.ts';
import type { LngLat } from '../live/grid.ts';
import type { Profile, RideState, RideView } from '../live/protocol.ts';
import type { Alarm, Level } from './alarm.ts';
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
  /** Course terminée, ou partage coupé par la personne : la page le dit, puis cesse de suivre. */
  over: { state: 'done' | 'cancelled' | 'cut'; at: number } | null;
};
const short = (label: string) => label.split(',')[0];
/** Photographie d'une course pour un proche. Le téléphone et le serveur la prennent de la même façon. */
export function snapshotOf(o: {
  realm: Snapshot['realm'];
  now: number;
  ride: RideView;
  alarm: Alarm | null;
  profile: Profile;
}): Snapshot {
  const { ride: r, profile: p, alarm, now } = o;
  const mine = p.role === 'driver' ? p.car : null;
  const car = mine ?? r.other.car;
  const moving = r.state === 'onboard' || r.state === 'approach';
  const left = r.state === 'approach' || r.state === 'arrived' ? r.route.seconds * 1000 : 0;
  const { check } = r.safe;
  return {
    v: 1,
    realm: o.realm,
    now,
    who: p.name,
    role: p.role,
    state: r.state,
    from: short(r.from.label),
    to: short(r.to.label),
    goal: [r.to.lon, r.to.lat],
    plan: r.route.line,
    guide: r.guide?.line ?? null,
    car: r.car,
    minutes: r.minutes,
    end: now + (moving ? r.minutes * 60_000 : 0) + left,
    extraM: r.safe.extraM,
    driver: mine ? p.name : r.other.name,
    model: car ? `${car.model} ${car.color}`.trim() : '',
    plate: car?.plate ?? '',
    check: check && { kind: check.kind, stage: check.stage, minutes: check.minutes, driver: check.driver },
    alarm: alarm && { level: alarm.level, at: alarm.at, duress: alarm.duress },
    over: r.state === 'done' || r.state === 'cancelled' ? { state: r.state, at: now } : null,
  };
}

/** Ce qu'un proche peut renvoyer : il suit, ou il a vu l'alerte. */
export type FromRelative = { t: 'hello' | 'seen'; name: string };

/** Durée de vie d'un partage après l'arrivée. */
export const SHARE_AFTER_MS = 30 * 60_000;
