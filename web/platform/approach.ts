import { useEffect, useRef, useState } from 'preact/hooks';
import { geoplateforme } from '../../core/adapters/geoplateforme.ts';
import type { RideView } from '../../core/api/lib.ts';
import { distanceM, type Line, type Point, roughRoute } from '../../core/domain/geo.ts';
import { PARAMS } from '../../core/domain/params.ts';
import { traffic } from '../../core/domain/time.ts';
import { now } from './session.ts';

/**
 * Trajet restant de la voiture : jusqu'au client pendant l'approche, jusqu'à l'arrivée une fois à bord.
 * L'itinéraire n'est redemandé que si la voiture a bougé de 400 mètres ; entre deux, la durée est réduite en proportion.
 */
export function useApproach(ride: RideView | undefined): { line: Line | null; minutes: number | null } {
  const [state, setState] = useState<{ from: Point; line: Line; seconds: number; meters: number; to: string } | null>(null);
  const busy = useRef(false);
  const car = ride?.position as Point | null | undefined;
  const live = ride && car && (ride.status === 'approaching' || ride.status === 'onboard');
  const goal = ride?.status === 'onboard' ? ride.to : ride?.from;
  const to = goal ? `${goal.lat},${goal.lon}` : '';
  useEffect(() => {
    if (!live || !car || !goal || busy.current) return;
    if (state && state.to === to && distanceM(state.from, car) < 400) return;
    busy.current = true;
    geoplateforme
      .route(car, goal)
      .catch(() => roughRoute(car, goal))
      .then((r) => {
        const level = traffic(now());
        const factor = level === 'free' ? 1 : PARAMS.traffic[level];
        setState({ from: car, line: r.line, seconds: r.durationS * factor, meters: Math.max(1, distanceM(car, goal)), to });
      })
      .finally(() => {
        busy.current = false;
      });
  }, [live, car?.lat, car?.lon, to]);
  if (!live || !car || !goal || !state || state.to !== to) return { line: null, minutes: null };
  const share = Math.min(1, distanceM(car, goal) / state.meters);
  return { line: state.line, minutes: Math.max(1, Math.round((state.seconds * share) / 60)) };
}
