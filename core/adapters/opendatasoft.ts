import type { Point } from '../domain/geo.ts';

/**
 * Lecture d'un jeu de données ouvertes hébergé par Opendatasoft : la Ville de Paris et le ministère de l'Économie utilisent
 * la même plateforme. Aucune clé n'est demandée pour cet usage ; le service limite le nombre d'appels anonymes par jour.
 */
const TIMEOUT_MS = 8_000;

export async function records(base: string, dataset: string, query: Record<string, string>): Promise<any[]> {
  const r = await fetch(`${base}/api/explore/v2.1/catalog/datasets/${dataset}/records?${new URLSearchParams(query)}`, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { accept: 'application/json' },
  });
  if (!r.ok) throw new Error(`${dataset}, statut ${r.status}`);
  const { results } = (await r.json()) as { results?: any[] };
  if (!Array.isArray(results)) throw new Error(`${dataset}, réponse inattendue`);
  return results;
}
/** Point arrondi à cent mètres : le service sait dans quel quartier on cherche, sans la position exacte. */
export const near = (field: string, at: Point, km: number) =>
  `within_distance(${field}, geom'POINT(${at.lon.toFixed(3)} ${at.lat.toFixed(3)})', ${km}km)`;
export const pointOf = (v: any): Point | null =>
  typeof v?.lat === 'number' && typeof v?.lon === 'number' ? { lat: v.lat, lon: v.lon } : null;
