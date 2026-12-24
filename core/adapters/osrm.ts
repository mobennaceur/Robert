import { AppError } from '../api/errors.ts';
import { type Line, type Point, type Route, simplify } from '../domain/geo.ts';

/**
 * Second service d'itinéraires, au format OSRM. L'adresse par défaut est celle de l'association FOSSGIS, sur données OpenStreetMap :
 * elle convient à un essai, pas à un service. Un exploitant installe le sien et donne son adresse ici.
 */
const PUBLIC = 'https://routing.openstreetmap.de/routed-car';

export const makeOsrm = (base = PUBLIC) => ({
  async route(from: Point, to: Point): Promise<Route> {
    const at = (p: Point) => `${p.lon.toFixed(5)},${p.lat.toFixed(5)}`;
    const r = await fetch(`${base}/route/v1/driving/${at(from)};${at(to)}?overview=full&geometries=geojson`, {
      signal: AbortSignal.timeout(7_000),
      headers: { accept: 'application/json' },
    });
    if (!r.ok) throw new Error(`itinéraire de secours, statut ${r.status}`);
    const [best] = ((await r.json()) as any).routes ?? [];
    const line = best?.geometry?.coordinates as Line | undefined;
    if (!line || line.length < 2 || !(best.distance > 0)) throw new AppError('geo_unavailable');
    return { distanceM: Math.round(best.distance), durationS: Math.round(best.duration), line: simplify(line), estimated: false };
  },
});
export const osrm = makeOsrm();
