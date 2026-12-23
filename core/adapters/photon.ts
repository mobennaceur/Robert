import { type Address, inFrance, type Point } from '../domain/geo.ts';

/**
 * Second service d'adresses, appelé seulement quand la Géoplateforme ne répond pas.
 * Photon, de komoot, sur données OpenStreetMap (ODbL). Gratuit pour un usage modéré ; peut aussi s'installer chez soi.
 */
const PUBLIC = 'https://photon.komoot.io';

export function readPhoton(feature: any): Address | null {
  const [lon, lat] = feature?.geometry?.coordinates ?? [];
  const p = feature?.properties;
  if (typeof lat !== 'number' || typeof lon !== 'number' || !p || p.countrycode !== 'FR') return null;
  const street = [p.housenumber, p.street].filter(Boolean).join(' ');
  const name = p.name && p.name !== p.street ? p.name : street || p.name;
  const town = [p.postcode, p.city ?? p.town ?? p.village].filter(Boolean).join(' ');
  if (!name) return null;
  return { label: town ? `${name}, ${town}` : name, lat, lon };
}
export const makePhoton = (base = PUBLIC) => {
  const ask = async (path: string) => {
    const r = await fetch(`${base}${path}`, { signal: AbortSignal.timeout(6_000) });
    if (!r.ok) throw new Error(`Photon, statut ${r.status}`);
    return ((await r.json()) as any).features ?? [];
  };
  return {
    async search(text: string, near?: Point): Promise<Address[]> {
      const bias = near ? `&lat=${near.lat.toFixed(3)}&lon=${near.lon.toFixed(3)}` : '';
      const found: any[] = await ask(`/api/?q=${encodeURIComponent(text)}&limit=8&lang=fr${bias}`);
      const out = found.map(readPhoton).filter((a): a is Address => !!a && inFrance(a));
      return out.filter((a, i) => out.findIndex((b) => b.label === a.label) === i).slice(0, 6);
    },
    async reverse(p: Point): Promise<Address | null> {
      const [first] = await ask(`/reverse?lat=${p.lat.toFixed(5)}&lon=${p.lon.toFixed(5)}&lang=fr`);
      const a = readPhoton(first);
      return a ? { label: a.label, ...p } : null;
    },
  };
};
export const photon = makePhoton();
