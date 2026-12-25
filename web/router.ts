import { signal } from '@preact/signals';
import { PUBLIC_SITE } from './platform/native.ts';

const read = () => decodeURI(location.hash.replace(/^#\/?/, ''));
export const path = signal(read());
addEventListener('hashchange', () => {
  path.value = read();
  scrollTo(0, 0);
});

export const go = (to: string, replace = false) => {
  const hash = `#/${to}`;
  if (replace) location.replace(hash);
  else location.hash = hash;
  // L'événement du navigateur arrive plus tard : l'écran change tout de suite.
  path.value = to;
};
/** Retour à l'écran précédent, ou à un écran sûr quand l'application a été ouverte par un lien. */
export const back = (fallback: string) =>
  history.length > 1 && sessionStorage.getItem('robert.nav') ? history.back() : go(fallback, true);
addEventListener('hashchange', () => {
  try {
    sessionStorage.setItem('robert.nav', '1');
  } catch {
    // Sans mémoire de navigation, le retour mène à l'écran d'accueil.
  }
});

/** Adresse publique de l'application, sans sa partie variable. */
export const here = () => (location.protocol.startsWith('http') ? location.href.split('#')[0] : PUBLIC_SITE);
export const linkTo = (hash: string) => `${here()}#/${hash}`;
