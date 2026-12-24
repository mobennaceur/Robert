import { distanceM, type Point } from '../domain/geo.ts';
import { energyCard, footprint, gramsPerKm } from '../green/carbon.ts';
import { REFERENCE } from '../green/factors.ts';
import { rideLeaves } from '../life/costs.ts';
import { type Care, earn, type Line as PointLine, type Side } from '../rewards/rules.ts';
import { Watch } from '../safe/watch.ts';
import type { CarCard, DriverFacts, Profile, Role, RouteInfo, SafeView } from './protocol.ts';
import { LIVE, type Ride } from './state.ts';
import { Track } from './track.ts';

/** Ce que l'hôte sait d'un chauffeur. Sans compte, la voiture déclarée donne une estimation par catégorie, et aucun score. */
export function factsOf(p: Extract<Profile, { role: 'driver' }>): DriverFacts {
  if (p.facts) return p.facts;
  const energy = p.car.energy ?? (p.car.electric ? 'electric' : 'thermal');
  const g = gramsPerKm(energyCard({ energy }));
  return {
    grams: [g.direct, g.upstream],
    score: null,
    class: null,
    green: 'starter',
    costKm: LIVE.costPerKm,
    social: 0,
  };
}
export const energyOf = (car: CarCard) => car.energy ?? (car.electric ? 'electric' : 'thermal');

const REFERENCE_KM = gramsPerKm(REFERENCE).total;
/** Émissions prévues d'une course, kilomètres à vide compris. */
export function forecast(f: DriverFacts, paidM: number, emptyM: number) {
  const km = (paidM + emptyM) / 1000;
  return {
    direct: Math.round(f.grams[0] * km),
    total: Math.round(f.grams[0] * km) + Math.round(f.grams[1] * km),
    reference: Math.round(REFERENCE_KM * km),
  };
}
export const pointsFor = (side: Side, f: DriverFacts, paidM: number, shared: boolean, care: Care | null = null): PointLine[] =>
  earn(side, { paidM, directPerKm: f.grams[0], totalPerKm: f.grams[0] + f.grams[1], shared, drive: f.class, care });

/** Kilomètres d'une course et ce qu'elle laisse vraiment au chauffeur. */
export const leavesOf = (f: DriverFacts, ride: { price: number; net: number; meters: number }) =>
  rideLeaves({ price: ride.price, net: ride.net, km: ride.meters / 1000 }, { km: f.costKm, social: f.social });

/** Ouvre la veille quand le passager monte. */
export const watchOver = (ride: Pick<Ride, 'from' | 'to' | 'route'>) =>
  new Watch({ from: ride.from, to: ride.to, meters: ride.route.meters });

/** Tracé que la voiture suit en ce moment : celui qui était prévu, ou celui qui l'a remplacé après un écart. */
export const current = (ride: Ride): { route: RouteInfo; track: Track } => ride.guide ?? ride;

const OFF_M = 90;
const AGAIN_MS = 15_000;
/** Suit la voiture avec un passager à bord. Rend vrai s'il faut recalculer l'itinéraire depuis sa position. */
export function escort(ride: Ride, at: Point, now: number): boolean {
  if (ride.fix) ride.drivenM += distanceM(ride.fix, at);
  ride.fix = { lat: at.lat, lon: at.lon };
  const plan = ride.track.nearest([at.lon, at.lat]);
  ride.offM = plan.offM;
  // La voiture a rejoint le trajet prévu : il redevient la référence.
  if (ride.guide && plan.offM < 35) ride.guide = null;
  const { track } = current(ride);
  const hit = ride.guide ? track.nearest([at.lon, at.lat]) : plan;
  ride.meters = hit.meters;
  if (hit.offM <= OFF_M || now - ride.askedAt < AGAIN_MS) return false;
  ride.askedAt = now;
  return true;
}
export function reroute(ride: Ride, route: RouteInfo): void {
  if (ride.state !== 'onboard' || route.line.length < 2) return;
  ride.guide = { route, track: new Track(route.line) };
  ride.meters = 0;
}
const leftM = (ride: Ride) => Math.max(0, current(ride).track.meters - ride.meters);

/** Un battement de veille : le trajet avance-t-il comme prévu ? */
export const lookAfter = (ride: Ride, at: Point | null, ageS: number, now: number): boolean =>
  ride.watch?.see({ now, at, ageS, offM: ride.offM, leftM: leftM(ride), drivenM: ride.drivenM }) ?? false;

/**
 * Ce que chacun voit de la veille. Une inquiétude exprimée par le passager n'apparaît jamais sur l'écran du chauffeur :
 * il ne voit que la question neutre qui lui est posée.
 */
export function safeView(ride: Ride, viewer: Role): SafeView {
  const { watch } = ride;
  const extraM = watch?.extraM ?? 0;
  const check = watch?.check;
  return {
    offM: Math.round(ride.offM / 10) * 10,
    extraM,
    lateMin: Math.round((extraM / Math.max(1, ride.route.meters)) * (ride.route.seconds / 60)),
    check: check
      ? {
          id: check.id,
          kind: check.kind,
          stage: viewer === 'driver' ? 'asked' : check.stage,
          until: viewer === 'driver' ? null : check.until,
          minutes: check.minutes,
          extraM: check.extraM,
          driver: check.driver,
        }
      : null,
  };
}

/** Bilan carbone montré à l'arrivée. L'hôte qui tient une base enregistre le même, avec sa méthode. */
export const receipt = (car: CarCard, f: DriverFacts, paidM: number, emptyM: number) => {
  const card = energyCard({ energy: energyOf(car) });
  const print = footprint({ paidM, emptyM, card });
  const seen = forecast(f, paidM, emptyM);
  return {
    ...print,
    direct: seen.direct,
    upstream: seen.total - seen.direct,
    total: seen.total,
    avoided: print.reference - seen.total,
  };
};
export type Receipt = ReturnType<typeof receipt>;
