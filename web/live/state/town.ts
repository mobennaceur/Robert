import { SPECS } from '../../../core/live/people.ts';
import { dice, type Simulation } from '../../../core/live/simulation.ts';
import { type Cast, writePast } from '../../../core/local/past.ts';

export { crewTurn } from '../../../core/local/crew.ts';

import { Town } from '../../../core/local/town.ts';

/** Ouvre le registre de la ville de simulation et y écrit le passé des personnages. Chargé à part : la carte s'affiche sans l'attendre. */
export async function openTown(sim: Simulation, cast: Cast, changed: () => void): Promise<Town> {
  const town = new Town(
    () => sim.now,
    (model) => SPECS[model],
  );
  await writePast(town, cast, dice(11));
  town.world = sim.world;
  town.onChange = changed;
  return town;
}
/** Registre d'un salon d'essai : vide au départ, tenu par le téléphone de l'organisateur. */
export const openRoomTown = () => new Town(() => Date.now());
