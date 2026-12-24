/**
 * Fatigue. La règle est celle que la Sécurité routière recommande : une pause toutes les deux heures.
 * L'application conseille, elle ne déconnecte personne.
 */
export const REST = {
  /** Durée d'une pause qui repose, puis conduite au bout de laquelle elle est conseillée. */
  pauseMin: 15,
  soonMin: 105,
  dueMin: 120,
  /** Amplitude d'une journée au-delà de laquelle rentrer est le meilleur conseil. */
  longDayMin: 600,
} as const;
export type Rest = { state: 'fine' | 'soon' | 'due' | 'long'; streakMin: number; dayMin: number };

/** `streakS` : temps en service depuis la dernière vraie pause. `dayS` : temps en service aujourd'hui. */
export function rest(streakS: number, dayS: number): Rest {
  const streakMin = Math.floor(streakS / 60);
  const dayMin = Math.floor(dayS / 60);
  const state =
    dayMin >= REST.longDayMin ? 'long' : streakMin >= REST.dueMin ? 'due' : streakMin >= REST.soonMin ? 'soon' : 'fine';
  return { state, streakMin, dayMin };
}
