import { useState } from 'preact/hooks';
import { type EnergySpot, openEnergy } from '../../../core/adapters/energie.ts';
import type { Carrier } from '../../../core/green/factors.ts';
import { here } from '../state/app.ts';
import { Part } from '../ui/plots.tsx';
import { kilometers } from '../ui/words.ts';

const open = openEnergy();
const plans = (s: EnergySpot) => `https://maps.apple.com/?daddr=${s.at.lat.toFixed(5)},${s.at.lon.toFixed(5)}&dirflg=d`;
const ago = (at: string | null) => {
  const min = at ? Math.round((Date.now() - Date.parse(at)) / 60_000) : Number.NaN;
  if (!Number.isFinite(min) || min < 0) return '';
  return min < 60 ? `, relevé il y a ${min} min` : min < 2_880 ? `, relevé il y a ${Math.round(min / 60)} h` : ', relevé ancien';
};

/**
 * Bornes libres ou prix des stations autour du chauffeur. Ce sont de vraies données publiques, même dans la simulation :
 * une borne n'est pas une course. Rien n'est demandé au service avant que la personne ne touche le bouton.
 */
export function EnergyNearby({ carrier }: { carrier: Carrier }) {
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle');
  const [list, setList] = useState<EnergySpot[] | null>(null);
  const electric = carrier === 'electricity';
  const look = async () => {
    const at = here.value;
    if (!at) return;
    setState('busy');
    try {
      setList(await open.around(at, carrier));
      setState('idle');
    } catch (error) {
      console.warn('énergie autour', error);
      setState('failed');
    }
  };
  return (
    <Part title={electric ? 'Recharger près d’ici' : 'Faire le plein près d’ici'}>
      {list?.length ? (
        <div class="rangs">
          {list.map((s) => (
            <a key={s.id} class="rang" href={plans(s)} target="_blank" rel="noopener noreferrer">
              <span class="quoi">
                {s.name}
                <small>
                  {kilometers(s.meters)} à vol d’oiseau{ago(s.updated)}
                </small>
              </span>
              <b>
                {s.price !== null
                  ? `${s.price.toFixed(3).replace('.', ',')}\u00a0€`
                  : s.free
                    ? `${s.free} sur ${s.total} libre${s.free > 1 ? 's' : ''}`
                    : 'complet'}
              </b>
            </a>
          ))}
        </div>
      ) : (
        <p class="doux" role="status">
          {state === 'failed'
            ? 'Le service public ne répond pas. Réessayez dans un instant.'
            : list
              ? electric
                ? 'Aucune borne Belib’ à moins de deux kilomètres. La source ne couvre que Paris.'
                : 'Aucune station connue à moins de cinq kilomètres.'
              : electric
                ? 'Bornes Belib’ de la Ville de Paris, avec leur disponibilité du moment.'
                : 'Prix affichés par les stations et transmis à l’État.'}
        </p>
      )}
      <button type="button" class="calme" aria-disabled={state === 'busy' || !here.value} onClick={look}>
        {state === 'busy' ? 'Recherche…' : list ? 'Relire' : electric ? 'Voir les bornes libres' : 'Comparer les prix'}
      </button>
      {list && (
        <p class="doux">{electric ? 'Source : Belib’, Ville de Paris.' : 'Source : prix-carburants.gouv.fr.'} Données réelles.</p>
      )}
    </Part>
  );
}
