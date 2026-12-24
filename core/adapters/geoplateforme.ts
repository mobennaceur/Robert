import { AppError } from '../api/errors.ts';
import { type Address, inFrance, type Line, type Point, type Route, roughRoute, simplify } from '../domain/geo.ts';
import type { Geo } from '../ports.ts';

/**
 * Adresses et itinéraires de la Géoplateforme de l'IGN : service public, gratuit, sans clé.
 * Pour changer de fournisseur, il suffit d'écrire un autre objet conforme à l'interface Geo.
 */
const PUBLIC = 'https://data.geopf.fr';
const TIMEOUT_MS = 8_000;
const RETRY_MS = 400;

/** Une panne passagère est retentée une fois, sans dépasser le délai total. Une question refusée ne l'est pas. */
async function ask(url: string): Promise<any> {
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  for (let left = 1; ; left--) {
    try {
      const answer = await fetch(url, { signal, headers: { accept: 'application/json' } });
      if (answer.ok) return await answer.json();
      if (answer.status < 500) left = 0;
      throw new Error(`statut ${answer.status}`);
    } catch (error) {
      if (left <= 0 || signal.aborted) throw Object.assign(new AppError('geo_unavailable'), { cause: error });
      await new Promise((ok) => setTimeout(ok, RETRY_MS));
    }
  }
}

const first = (v: unknown) => (Array.isArray(v) ? v[0] : v) as string | undefined;
const last = (v: unknown) => (Array.isArray(v) ? v[v.length - 1] : v) as string | undefined;

const plain = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

/** Un lieu connu et une adresse n'ont pas la même forme : les deux deviennent un libellé court et un point. */
export function toAddress(feature: any): (Address & { rank: number; key: string }) | null {
  const [lon, lat] = feature?.geometry?.coordinates ?? [];
  const p = feature?.properties;
  if (typeof lat !== 'number' || typeof lon !== 'number' || !p) return null;
  if (p._type === 'poi' || p.toponym) {
    const name = p.toponym ?? first(p.name);
    const kinds: string[] = [p.category ?? []].flat();
    const place = [first(p.postcode), last(p.city)].filter(Boolean).join(' ');
    // À nom égal, l'entrée d'une gare vaut mieux que son parking ou sa station de métro.
    const minor = kinds.some((k) => /métro|parking|poste|arrêt/i.test(k));
    return {
      label: place ? `${name}, ${place}` : name,
      lat,
      lon,
      rank: (p.score ?? 0) - (minor ? 0.15 : 0),
      key: `${name}|${first(p.postcode)}`,
    };
  }
  // « 12 Avenue du Château 94300 Vincennes » : la virgule sépare la rue de la commune, comme pour un lieu.
  const label = String(p.label).replace(/ (\d{5} \S.*)$/, ', $1');
  return { label, lat, lon, rank: p.score ?? 0, key: label };
}

/** `base` permet de viser une autre installation du même service, ou une imitation pendant les essais. */
export const makeGeo = (base = PUBLIC): Geo => ({
  async search(text, near) {
    // Un point arrondi au kilomètre suffit à classer les résultats : la position de la personne n'est pas envoyée.
    const bias = near ? `&lat=${near.lat.toFixed(2)}&lon=${near.lon.toFixed(2)}` : '';
    const found = await ask(`${base}/geocodage/search?q=${encodeURIComponent(text)}&index=address,poi&limit=10${bias}`);
    const out = new Map<string, ReturnType<typeof toAddress> & object>();
    for (const f of found.features ?? []) {
      const a = toAddress(f);
      if (!a || !inFrance(a)) continue;
      // « gare de lyon paris » désigne la gare avant la rue de Lyon : un nom écrit en entier passe devant.
      if (plain(text).includes(plain(a.label.split(',')[0]))) a.rank += 0.3;
      if ((out.get(a.key)?.rank ?? -1) < a.rank) out.set(a.key, a);
    }
    return [...out.values()]
      .sort((a, b) => b.rank - a.rank)
      .slice(0, 6)
      .map(({ label, lat, lon }) => ({ label, lat, lon }));
  },
  async reverse(point: Point) {
    const found = await ask(
      `${base}/geocodage/reverse?lon=${point.lon.toFixed(5)}&lat=${point.lat.toFixed(5)}&index=address&limit=1`,
    );
    const a = toAddress(found.features?.[0]);
    // Le point exact est gardé : l'adresse la plus proche ne sert que de libellé.
    return a ? { label: a.label, ...point } : null;
  },
  async route(from: Point, to: Point): Promise<Route> {
    const at = (p: Point) => `${p.lon.toFixed(5)},${p.lat.toFixed(5)}`;
    const r = await ask(
      `${base}/navigation/itineraire?resource=bdtopo-osrm&start=${at(from)}&end=${at(to)}&profile=car&optimization=fastest&geometryFormat=geojson&getSteps=false&distanceUnit=meter&timeUnit=second&crs=EPSG:4326`,
    );
    const line = r.geometry?.coordinates as Line | undefined;
    if (!line || line.length < 2 || !(r.distance > 0)) throw new AppError('geo_unavailable');
    return { distanceM: Math.round(r.distance), durationS: Math.round(r.duration), line: simplify(line), estimated: false };
  },
});
export const geoplateforme = makeGeo();

/** Un trajet reste réservable quand le service d'itinéraire ne répond pas : la distance est alors annoncée comme estimée. */
export const orRough = (geo: Geo, warn: (error: unknown) => void = () => undefined): Geo => ({
  ...geo,
  route: (from, to) =>
    geo.route(from, to).catch((error) => {
      warn(error);
      return roughRoute(from, to);
    }),
});
