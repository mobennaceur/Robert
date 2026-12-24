import type { Point } from '../domain/geo.ts';
import type { Happening } from '../life/position.ts';
import { near, pointOf, records } from './opendatasoft.ts';

/**
 * Sorties de spectacles et de concerts à venir près d'un point, d'après « Que faire à Paris ». La source donne les horaires et le lieu,
 * jamais l'affluence : une sortie est donc montrée au chauffeur, sans entrer dans le calcul du conseil.
 */
const PARIS = 'https://opendata.paris.fr';
const DATASET = 'que-faire-a-paris-';
/** Étiquettes de la source qui réunissent du monde à heure fixe. */
const KINDS = ['Concert', 'Théâtre', 'Spectacle musical', 'Danse', 'Cirque', 'Humour'];
/** Le public sort pendant une demi-heure. */
const OUT_MS = 30 * 60_000;
const LONGEST_MS = 6 * 3_600_000;

/** Séances d'une ligne : « début_fin;début_fin ». Une séance de plus de six heures est une exposition, pas une sortie. */
export function sessionsOf(text: unknown): { from: number; to: number }[] {
  if (typeof text !== 'string') return [];
  return text
    .split(';')
    .map((part) => part.split('_').map((x) => Date.parse(x)))
    .filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b) && b > a && b - a <= LONGEST_MS)
    .map(([from, to]) => ({ from, to }));
}
export function readOutings(rows: any[], now: number, aheadMs: number): Happening[] {
  const out: Happening[] = [];
  for (const r of rows) {
    const at: Point | null = pointOf(r.lat_lon);
    const name = typeof r.title === 'string' ? r.title.trim() : '';
    if (!at || !name) continue;
    const next = sessionsOf(r.occurrences).find((s) => s.to + OUT_MS > now && s.to < now + aheadMs);
    if (!next) continue;
    const place = typeof r.address_name === 'string' ? r.address_name.trim() : '';
    out.push({
      id: `paris-${r.id ?? r.event_id}-${next.to}`,
      kind: 'show',
      name: place ? `${name}, ${place}` : name,
      at,
      from: next.to,
      to: next.to + OUT_MS,
      people: null,
      source: 'Que faire à Paris, Ville de Paris',
    });
  }
  return out.sort((a, b) => a.from - b.from);
}
export const openOutings = (base = PARIS) => ({
  async around(at: Point, now: number, km = 6, aheadMs = 3 * 3_600_000): Promise<Happening[]> {
    const day = new Date(now).toISOString().slice(0, 10);
    const kinds = KINDS.map((k) => `qfap_tags like "${k}"`).join(' or ');
    const where = `${near('lat_lon', at, km)} and date_end >= date'${day}' and (${kinds})`;
    return readOutings(await records(base, DATASET, { where, limit: '100', order_by: 'date_end' }), now, aheadMs);
  },
});
