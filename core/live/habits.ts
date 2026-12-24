import type { Line } from '../domain/geo.ts';
import type { DriveEvent } from '../drive/events.ts';
import type { Limit } from '../drive/limits.ts';
import type { Exposure } from '../drive/score.ts';
import type { StyleName } from '../drive/style.ts';
import type { Network } from './network.ts';

/**
 * Passé des chauffeurs de simulation. Personne n'écrit leur score : chaque style a été mesuré par le vrai moteur sur les rues de Paris
 * (tools/habitudes.ts), et le score se calcule ensuite comme celui d'un vrai chauffeur.
 */
type Habit = Record<'movingS' | 'knownS' | 'surge' | 'touches' | 'trips' | 'brake' | 'start' | 'turn' | 'speed', number>;
/** Pour cent kilomètres. Les quatre derniers nombres sont des poids d'événements. */
export const HABITS: Record<StyleName, Habit> = {
  calm: { movingS: 13321, knownS: 11504, surge: 18251, touches: 4.5, trips: 13, brake: 0, start: 0, turn: 0, speed: 0 },
  steady: { movingS: 12635, knownS: 11152, surge: 18383, touches: 12.7, trips: 13, brake: 0, start: 0, turn: 1.9, speed: 0 },
  usual: { movingS: 12515, knownS: 10874, surge: 20324, touches: 18.9, trips: 16, brake: 8.9, start: 0, turn: 23.3, speed: 0 },
  hurried: { movingS: 11180, knownS: 9662, surge: 24278, touches: 49, trips: 12, brake: 53.5, start: 0, turn: 37.5, speed: 258 },
};
const ORDER: StyleName[] = ['calm', 'steady', 'usual', 'hurried'];
/** Personne ne conduit toujours pareil : `mood` va de 0, très souple, à 3, très pressé, et mêle les deux styles voisins. */
export const styleOf = (mood: number): StyleName => ORDER[Math.max(0, Math.min(3, Math.round(mood)))];

export type Past = { exposure: Exposure; events: Pick<DriveEvent, 'kind' | 'weight' | 'status'>[] };
export function pastOf(mood: number, km: number): Past {
  const low = Math.max(0, Math.min(2, Math.floor(mood)));
  const part = Math.max(0, Math.min(1, mood - low));
  const [a, b] = [HABITS[ORDER[low]], HABITS[ORDER[low + 1]]];
  const n = (k: keyof Habit) => (a[k] * (1 - part) + b[k] * part) * (km / 100);
  return {
    exposure: {
      meters: km * 1000,
      movingS: n('movingS'),
      knownS: n('knownS'),
      surge: n('surge'),
      touches: Math.round(n('touches')),
      trips: Math.max(1, Math.round(n('trips'))),
    },
    events: (['brake', 'start', 'turn', 'speed'] as const)
      .map((kind) => ({ kind, weight: Math.round(n(kind)), status: 'counted' as const }))
      .filter((e) => e.weight > 0),
  };
}

const SOURCE = 'plan de la simulation';
/**
 * Limitations de la ville de simulation, tirées de l'importance des rues du plan embarqué. Une rue sur huit est laissée sans valeur sûre,
 * comme dans les vraies bases : le moteur doit savoir ne pas juger.
 */
export function limitsOn(network: Network, line: Line): (Limit | null)[] {
  const out: (Limit | null)[] = [];
  for (let i = 0; i + 1 < line.length; i++) {
    const kind = network.kind(line[i], line[i + 1]);
    const blind = Math.abs(Math.round(line[i][0] * 1e5) * 31 + Math.round(line[i][1] * 1e5) * 17) % 8 === 0;
    out.push(kind === null ? null : { kmh: kind === 2 ? 50 : 30, sure: blind ? 'assumed' : 'documented', source: SOURCE });
  }
  return out;
}
