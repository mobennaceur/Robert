import { geoplateforme } from '../../../core/adapters/geoplateforme.ts';
import { photon } from '../../../core/adapters/photon.ts';
import { type Address, distanceM, type Point } from '../../../core/domain/geo.ts';
import { findPlaces, PLACES } from '../../../core/live/places.ts';
import { pocket } from '../../platform/storage.ts';

const MAX = 6;
const read = (key: string): Address[] => {
  try {
    return JSON.parse(pocket.get(key) ?? '[]');
  } catch {
    return [];
  }
};
export const recents = (world: string) => read(`lieux.${world}`);
export const remember = (world: string, a: Address) =>
  pocket.set(`lieux.${world}`, JSON.stringify([a, ...recents(world).filter((x) => x.label !== a.label)].slice(0, MAX)));

/** Paris intra-muros : les seules rues que la simulation connaît. */
export const inParis = (p: Point) => p.lat > 48.815 && p.lat < 48.903 && p.lon > 2.249 && p.lon < 2.417;

export type Found = { list: Address[]; source: 'service' | 'secours' | 'connus' };
/**
 * Recherche d'adresse : le service public d'abord, un second service s'il ne répond pas, puis les lieux connus.
 * La personne voit toujours une réponse, et sait quand elle est incomplète.
 */
export async function search(text: string, near: Point, only: (p: Point) => boolean): Promise<Found> {
  const known = findPlaces(text);
  const mix = (list: Address[]) => {
    const kept = list.filter(only);
    return [...known, ...kept.filter((a) => !known.some((k) => distanceM(k, a) < 150))].slice(0, 7);
  };
  try {
    return { list: mix(await geoplateforme.search(text, near)), source: 'service' };
  } catch {
    try {
      return { list: mix(await photon.search(text, near)), source: 'secours' };
    } catch {
      return { list: known, source: 'connus' };
    }
  }
}
export async function nameOf(p: Point): Promise<Address> {
  const close = PLACES.find((x) => distanceM(x, p) < 90);
  if (close) return { label: close.label, lat: p.lat, lon: p.lon };
  const found = await geoplateforme.reverse(p).catch(() => photon.reverse(p).catch(() => null));
  return { label: found?.label ?? 'Point choisi sur la carte', lat: p.lat, lon: p.lon };
}
/** « 12 Rue des Martyrs, 75009 Paris » se lit mieux en deux temps. */
export const split = (label: string): [string, string] => {
  const i = label.indexOf(',');
  return i < 0 ? [label, ''] : [label.slice(0, i), label.slice(i + 1).trim()];
};
