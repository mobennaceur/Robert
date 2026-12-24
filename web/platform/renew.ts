declare const __KIND__: string;

const HOUR = 3_600_000;

/**
 * Garde l'application dans le téléphone pour l'ouvrir sans réseau, sans jamais rester sur une ancienne version.
 * Une nouvelle version se cherche à l'ouverture, puis au retour dans l'application. Dès qu'elle est gardée, la page se rouvre si elle est libre :
 * jamais pendant une course, ni pendant une saisie. Le paquet iPhone a déjà ses fichiers sur place.
 */
export function keepInPhone(free: () => boolean): void {
  if (__KIND__ !== 'web' || !('serviceWorker' in navigator) || !isSecureContext) return;
  const { serviceWorker } = navigator;
  serviceWorker.addEventListener('message', (e) => {
    if (!e.data?.renew) return;
    // Sans cette réponse, le service rouvrirait la page lui-même.
    e.ports[0]?.postMessage('vu');
    const look = () => (free() ? location.reload() : void setTimeout(look, 2_000));
    look();
  });
  let asked = Date.now();
  const kept = serviceWorker.register('sw.js');
  const ask = () => kept.then((r) => r.update()).catch(() => undefined);
  ask();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || Date.now() - asked < HOUR) return;
    asked = Date.now();
    ask();
  });
}
