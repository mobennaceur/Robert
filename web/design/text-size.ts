import { signal } from '@preact/signals';

/**
 * Agrandissement du texte demandé par la personne, 1 par défaut. Les tailles sont en rem, le ruban et les tracés suivent ce facteur.
 * web/early.js lit le réglage du téléphone avant le premier affichage ; il est relu au retour dans l'application.
 */
const read = () => Number.parseFloat(getComputedStyle(document.documentElement).fontSize) / 16 || 1;
export const textScale = signal(read());
/** Au-delà d'un quart en plus, les rangées gagnent assez de hauteur pour deux lignes. */
const mark = () => document.documentElement.toggleAttribute('data-grand', textScale.value >= 1.25);
mark();

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  (globalThis as { robertTextSize?: () => void }).robertTextSize?.();
  textScale.value = read();
  mark();
});
