import type { Limit, SpeedLimits } from '../drive/limits.ts';
import type { LngLat } from '../live/grid.ts';

/**
 * Limitations de vitesse tirées d'OpenStreetMap par un serveur Valhalla. Le service recale le trajet sur les rues,
 * puis rend la limitation de chacune quand elle est renseignée. Une rue sans valeur reste sans valeur : rien n'est supposé.
 *
 * L'exploitant installe son propre serveur : le logiciel est libre, les données aussi. Celui de l'association FOSSGIS
 * convient à un essai, pas à un service : il n'offre aucune garantie.
 */
const TIMEOUT_MS = 8_000;
/** Un point plus loin que cela de la rue trouvée n'y est sans doute pas. */
const NEAR_M = 25;
const MOST = 2_000;
const SOURCE = 'OpenStreetMap';

type Answer = {
  edges?: { speed_limit?: number | string }[];
  matched_points?: { type?: string; edge_index?: number; distance_from_trace_point?: number }[];
};

/** Lit la réponse du service : une limitation par point, ou rien. */
export function readLimits(answer: Answer, count: number): (Limit | null)[] {
  const { edges = [], matched_points: points = [] } = answer;
  return Array.from({ length: count }, (_, i) => {
    const p = points[i];
    if (!p || p.type === 'unmatched' || (p.distance_from_trace_point ?? 0) > NEAR_M) return null;
    const kmh = edges[p.edge_index ?? -1]?.speed_limit;
    return typeof kmh === 'number' && kmh >= 5 && kmh <= 130 ? { kmh, sure: 'documented', source: SOURCE } : null;
  });
}

export const makeValhalla = (base: string): SpeedLimits => ({
  async along(line: LngLat[]) {
    if (line.length < 2) return line.map(() => null);
    const out: (Limit | null)[] = [];
    for (let i = 0; i < line.length; i += MOST) {
      // Un point de recouvrement : la première rue de chaque morceau est ainsi connue.
      const from = Math.max(0, i - 1);
      const part = line.slice(from, i + MOST);
      const r = await fetch(`${base}/trace_attributes`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
        body: JSON.stringify({
          shape: part.map(([lon, lat]) => ({ lon: Number(lon.toFixed(6)), lat: Number(lat.toFixed(6)) })),
          costing: 'auto',
          shape_match: 'map_snap',
          filters: {
            action: 'include',
            attributes: ['edge.speed_limit', 'matched.type', 'matched.edge_index', 'matched.distance_from_trace_point'],
          },
        }),
      });
      if (!r.ok) throw new Error(`limitations de vitesse, statut ${r.status}`);
      out.push(...readLimits((await r.json()) as Answer, part.length).slice(i - from));
    }
    return out;
  },
});
