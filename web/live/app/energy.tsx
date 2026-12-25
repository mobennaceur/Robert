import { type EnergySpot, openEnergy } from '../../../core/adapters/energie.ts';
import type { Carrier } from '../../../core/green/factors.ts';
import { kilometers } from '../ui/words.ts';
import { Around, plans } from './around.tsx';

const open = openEnergy();
const ago = (at: string | null) => {
  const min = at ? Math.round((Date.now() - Date.parse(at)) / 60_000) : Number.NaN;
  if (!Number.isFinite(min) || min < 0) return '';
  return min < 60 ? `, relevé il y a ${min} min` : min < 2_880 ? `, relevé il y a ${Math.round(min / 60)} h` : ', relevé ancien';
};
const Spot = (s: EnergySpot) => (
  <a key={s.id} class="rang" href={plans(s.at)} target="_blank" rel="noopener noreferrer">
    <span class="quoi">
      <span class="vers">{s.name}</span>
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
);

/** Bornes libres ou prix des stations autour du chauffeur, selon l'énergie de sa voiture. */
export const EnergyNearby = ({ carrier }: { carrier: Carrier }) =>
  carrier === 'electricity' ? (
    <Around
      title="Recharger près d’ici"
      about="Bornes Belib’ de la Ville de Paris, avec leur disponibilité du moment."
      ask="Voir les bornes libres"
      none="Aucune borne Belib’ à moins de deux kilomètres. La source ne couvre que Paris."
      source="Belib’, Ville de Paris"
      look={(at) => open.around(at, carrier)}
      row={Spot}
    />
  ) : (
    <Around
      title="Faire le plein près d’ici"
      about="Prix affichés par les stations et transmis à l’État."
      ask="Comparer les prix"
      none="Aucune station connue à moins de cinq kilomètres."
      source="prix-carburants.gouv.fr"
      look={(at) => open.around(at, carrier)}
      row={Spot}
    />
  );
