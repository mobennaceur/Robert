import { useEffect, useState } from 'preact/hooks';
import { makeWikipedia } from '../../../core/adapters/wikipedia.ts';
import { distanceM, type Point } from '../../../core/domain/geo.ts';
import type { RideView } from '../../../core/live/protocol.ts';
import { Track } from '../../../core/live/track.ts';
import type { Sight } from '../../../core/ports.ts';
import { euros, kilometers } from '../ui/words.ts';

type Stop = Sight & { meters: number; right: boolean };
const cache = new Map<string, Promise<Stop[]>>();
const wikipedia = makeWikipedia();

/** Lieux remarquables le long du trajet, avec leur distance de passage et leur côté. */
function stops(ride: RideView): Promise<Stop[]> {
  let found = cache.get(ride.id);
  if (!found) {
    const track = new Track(ride.route.line);
    // Six points au plus : le trajet est couvert, et Wikipédia n'est pas sollicitée davantage.
    const every = Math.max(900, track.meters / 6);
    const points: Point[] = [];
    for (let m = every / 2; m < track.meters; m += every) {
      const [lon, lat] = track.at(m);
      points.push({ lon, lat });
    }
    found = wikipedia.around(points, 400).then((list) =>
      list
        .map((s) => {
          const hit = track.nearest([s.lon, s.lat]);
          const [ax, ay] = track.at(hit.meters - 15);
          const [bx, by] = track.at(hit.meters + 15);
          // Produit vectoriel : de quel côté de la route se trouve le lieu.
          const right = (bx - ax) * (s.lat - ay) - (by - ay) * (s.lon - ax) < 0;
          return { ...s, meters: hit.meters, right };
        })
        .sort((a, b) => a.meters - b.meters),
    );
    cache.set(ride.id, found);
    found.catch(() => cache.delete(ride.id));
  }
  return found;
}

const voice = () => ('speechSynthesis' in window ? window.speechSynthesis : null);

/** Récit de route : le prochain lieu visible, raconté au moment où l'on passe devant. */
export function Story({ ride }: { ride: RideView }) {
  const [list, setList] = useState<Stop[]>([]);
  const [heard, setHeard] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    stops(ride)
      .then((l) => live && setList(l))
      .catch(() => undefined);
    return () => {
      live = false;
      voice()?.cancel();
    };
  }, [ride.id]);
  const m = ride.car?.meters ?? 0;
  const next = list.find((s) => s.meters > m - 60) ?? null;
  if (!next)
    return (
      <p class="doux">
        {ride.other.name} vous conduit. {euros(ride.clientPays)} à régler à l’arrivée.
      </p>
    );
  const away = Math.max(0, next.meters - m);
  const near = away < 260 && ride.car && distanceM({ lon: ride.car.at[0], lat: ride.car.at[1] }, next) < 420;
  const listen = () => {
    const v = voice();
    if (!v) return;
    if (heard === next.title) {
      v.cancel();
      return setHeard(null);
    }
    v.cancel();
    const words = new SpeechSynthesisUtterance(`${next.title}. ${next.text}`);
    words.lang = 'fr-FR';
    words.onend = () => setHeard(null);
    v.speak(words);
    setHeard(next.title);
  };
  return (
    <div>
      <h2>
        {near
          ? next.right
            ? 'À droite, '
            : 'À gauche, '
          : `Dans ${away < 950 ? `${Math.round(away / 100) * 100} mètres` : kilometers(away)}, `}
        {next.title}
      </h2>
      <p class="doux recit">{next.text}</p>
      <div class="actions">
        {voice() && (
          <button type="button" class="calme" onClick={listen}>
            {heard === next.title ? 'Arrêter' : 'Écouter'}
          </button>
        )}
        <a class="calme" href={next.url} target="_blank" rel="noopener noreferrer">
          Lire sur Wikipédia
        </a>
      </div>
    </div>
  );
}
