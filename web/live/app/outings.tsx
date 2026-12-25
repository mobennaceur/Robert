import { openOutings } from '../../../core/adapters/sorties.ts';
import { distanceM } from '../../../core/domain/geo.ts';
import type { Happening } from '../../../core/life/position.ts';
import { here } from '../state/app.ts';
import { clock, kilometers } from '../ui/words.ts';
import { Around, plans } from './around.tsx';

const open = openOutings();
const AHEAD_MS = 5 * 3_600_000;

const Show = (h: Happening) => (
  <a key={h.id} class="rang" href={plans(h.at)} target="_blank" rel="noopener noreferrer">
    <span class="quoi">
      <span class="vers">{h.name}</span>
      {here.value && <small>{kilometers(distanceM(here.value, h.at))} à vol d’oiseau</small>}
    </span>
    <b>{clock(h.from)}</b>
  </a>
);

/**
 * Fins de spectacles et de concerts des prochaines heures. La source donne une heure et un lieu, jamais une affluence :
 * la liste informe le chauffeur, et le conseil de position n'en tient pas compte.
 */
export const OutingsNearby = () => (
  <Around
    title="Sorties de spectacles"
    about="Heure de fin des concerts et des pièces annoncés à Paris, dans les cinq heures. L’affluence n’est pas connue."
    ask="Voir les prochaines sorties"
    none="Aucune fin de spectacle annoncée près d’ici dans les cinq heures."
    source="Que faire à Paris, Ville de Paris"
    look={async (at) => (await open.around(at, Date.now(), 6, AHEAD_MS)).slice(0, 8)}
    row={Show}
  />
);
