import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import type { Point } from '../../../core/domain/geo.ts';
import { here } from '../state/app.ts';
import { Part } from '../ui/plots.tsx';

/** Itinéraire en voiture vers un point, dans l'application Plans du téléphone. */
export const plans = (at: Point) => `https://maps.apple.com/?daddr=${at.lat.toFixed(5)},${at.lon.toFixed(5)}&dirflg=d`;

/**
 * Liste tirée d'une source publique, autour de la personne. Les données sont réelles, même dans la simulation : une borne ou une salle
 * n'est pas une course. Rien n'est demandé au service avant que la personne ne touche le bouton.
 */
export function Around<T>(p: {
  title: string;
  /** Ce que contient la liste, avant de la demander. */
  about: string;
  ask: string;
  none: string;
  source: string;
  look: (at: Point) => Promise<T[]>;
  row: (item: T) => ComponentChildren;
}) {
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle');
  const [list, setList] = useState<T[] | null>(null);
  const look = async () => {
    const at = here.value;
    if (!at) return;
    setState('busy');
    try {
      setList(await p.look(at));
      setState('idle');
    } catch (error) {
      console.warn(p.title, error);
      setState('failed');
    }
  };
  return (
    <Part title={p.title}>
      {list?.length ? (
        <div class="rangs">{list.map(p.row)}</div>
      ) : (
        <p class="doux" role="status">
          {state === 'failed' ? 'Le service public ne répond pas. Réessayez dans un instant.' : list ? p.none : p.about}
        </p>
      )}
      <button type="button" class="calme" aria-disabled={state === 'busy' || !here.value} onClick={look}>
        {state === 'busy' ? 'Recherche…' : list ? 'Relire' : p.ask}
      </button>
      {list && <p class="doux">Source : {p.source}. Données réelles.</p>}
    </Part>
  );
}
