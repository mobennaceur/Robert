import { publicGeo } from '../../../core/adapters/geo.ts';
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

const geo = publicGeo();
export type Found = { list: Address[]; source: 'service' | 'connus' };
/**
 * Recherche d'adresse : les lieux connus tout de suite, puis les services publics.
 * La personne voit toujours une réponse, et sait quand elle est incomplète.
 */
export async function search(text: string, near: Point, only: (p: Point) => boolean): Promise<Found> {
  const known = findPlaces(text);
  try {
    const kept = (await geo.search(text, near)).filter(only);
    return {
      list: [...known, ...kept.filter((a) => !known.some((k) => distanceM(k, a) < 150))].slice(0, 7),
      source: 'service',
    };
  } catch {
    return { list: known, source: 'connus' };
  }
}
/** Oublie les lieux recherchés, dans la simulation comme dans le réel. */
export const forgetPlaces = () => {
  for (const world of ['simulation', 'real']) pocket.set(`lieux.${world}`, null);
};
export async function nameOf(p: Point): Promise<Address> {
  const close = PLACES.find((x) => distanceM(x, p) < 90);
  if (close) return { label: close.label, lat: p.lat, lon: p.lon };
  const found = await geo.reverse(p).catch(() => null);
  return { label: found?.label ?? 'Point choisi sur la carte', lat: p.lat, lon: p.lon };
}
/** « 12 Rue des Martyrs, 75009 Paris » se lit mieux en deux temps. */
export const split = (label: string): [string, string] => {
  const i = label.indexOf(',');
  return i < 0 ? [label, ''] : [label.slice(0, i), label.slice(i + 1).trim()];
};
