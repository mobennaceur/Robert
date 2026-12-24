import type { Address } from '../domain/geo.ts';

/** Lieux connus de Paris : destinations du monde de simulation, et réponses de secours quand le service d'adresses se tait. */
const LIST: [label: string, lat: number, lon: number][] = [
  ['Gare de Lyon', 48.8447, 2.3739],
  ['Gare du Nord', 48.8809, 2.3553],
  ['Gare de l’Est', 48.8765, 2.3585],
  ['Gare Montparnasse', 48.8412, 2.3209],
  ['Gare Saint-Lazare', 48.8757, 2.3252],
  ['Gare d’Austerlitz', 48.8424, 2.3652],
  ['Bercy', 48.8396, 2.3822],
  ['Place d’Italie', 48.8313, 2.3556],
  ['Place de la Nation', 48.8484, 2.3959],
  ['Place de la République', 48.8674, 2.3636],
  ['Place de la Bastille', 48.8531, 2.3692],
  ['Opéra Garnier', 48.8713, 2.3316],
  ['Louvre', 48.8625, 2.3364],
  ['Tour Eiffel', 48.8575, 2.2963],
  ['Trocadéro', 48.8629, 2.287],
  ['Place de l’Étoile', 48.8738, 2.295],
  ['Place de la Concorde', 48.8656, 2.3211],
  ['La Madeleine', 48.8698, 2.3245],
  ['Pigalle', 48.8822, 2.3374],
  ['Rue des Martyrs', 48.8799, 2.3402],
  ['Place de Clichy', 48.8835, 2.3273],
  ['Batignolles', 48.8874, 2.3179],
  ['Belleville', 48.8721, 2.3767],
  ['Père-Lachaise', 48.8627, 2.3873],
  ['Place Gambetta', 48.8651, 2.3985],
  ['Porte de Versailles', 48.8324, 2.2878],
  ['Denfert-Rochereau', 48.8339, 2.3324],
  ['Place Saint-Michel', 48.8533, 2.3442],
  ['Odéon', 48.852, 2.3388],
  ['Saint-Germain-des-Prés', 48.8539, 2.3334],
  ['Panthéon', 48.8463, 2.3456],
  ['Châtelet', 48.858, 2.3473],
  ['Hôtel de Ville', 48.8571, 2.3517],
  ['Place des Vosges', 48.8554, 2.3655],
  ['Butte-aux-Cailles', 48.8276, 2.3512],
  ['Bibliothèque nationale', 48.8327, 2.3757],
  ['Parc des Buttes-Chaumont', 48.878, 2.3812],
  ['La Villette', 48.8892, 2.3934],
  ['Place du Tertre', 48.8865, 2.3408],
  ['Invalides', 48.8606, 2.3137],
  ['École militaire', 48.8547, 2.3062],
  ['Beaugrenelle', 48.8488, 2.2824],
  ['Alésia', 48.8281, 2.327],
  ['Oberkampf', 48.8649, 2.3723],
  ['Canal Saint-Martin', 48.8716, 2.3655],
];
export const PLACES: Address[] = LIST.map(([label, lat, lon]) => ({ label, lat, lon }));

/** Portes de la ville : là où passent les retours vers la banlieue. */
export const GATES: Address[] = (
  [
    ['Ivry', 48.8197, 2.3672],
    ['Montreuil', 48.8534, 2.4118],
    ['Saint-Denis', 48.8985, 2.3594],
    ['Boulogne', 48.8384, 2.2572],
    ['Vincennes', 48.8471, 2.4128],
    ['Clichy', 48.8949, 2.3126],
    ['Montrouge', 48.8226, 2.3256],
    ['Levallois', 48.8853, 2.2912],
    ['Pantin', 48.8886, 2.3945],
    ['Issy', 48.8279, 2.2925],
    ['Gentilly', 48.8168, 2.3444],
    ['Bagnolet', 48.8645, 2.409],
    ['Neuilly', 48.8787, 2.2826],
    ['Charenton', 48.8314, 2.4007],
  ] as [string, number, number][]
).map(([label, lat, lon]) => ({ label, lat, lon }));

const plain = (t: string) =>
  t
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’'-]/g, ' ')
    .toLowerCase();
export function findPlaces(text: string, max = 6): Address[] {
  const words = plain(text).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return [...PLACES, ...GATES].filter((p) => words.every((w) => plain(p.label).includes(w))).slice(0, max);
}

/** Secteur en clair : le lieu connu le plus proche, ou une direction quand aucun n'est voisin. */
export function nearestPlace(p: { lat: number; lon: number }): string {
  let best = PLACES[0];
  let top = Number.POSITIVE_INFINITY;
  for (const x of [...PLACES, ...GATES]) {
    const d = Math.hypot((x.lon - p.lon) * 73_200, (x.lat - p.lat) * 111_320);
    if (d < top) {
      top = d;
      best = x;
    }
  }
  return top < 2_500 ? best.label : 'Ce secteur';
}
