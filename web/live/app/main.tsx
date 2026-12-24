import { render } from 'preact';
import { readInvitation } from '../../../core/live/room.ts';
import { NAME } from '../../design/brand.tsx';
import '../../design/units.ts';
import '../../platform/keyboard.ts';
import { keepInPhone } from '../../platform/renew.ts';
import { client, driver, enterServer, enterSimulation, joined, joinRoom, pending, room, server, view } from '../state/app.ts';
import { Shell } from './shell.tsx';

/** Les liens partagés par la version précédente mènent toujours à leur page. */
const old =
  /^#\/(inscription|connexion|c|d|r|suivi|facture|commerce|pilotage|essai|agenda|demandes|course|trajet|ouvrir|notifications)\b/;

async function start() {
  if (old.test(location.hash)) return location.replace(`activite.html${location.hash}`);
  const root = document.getElementById('scene') as HTMLElement;
  const invitation = readInvitation(/^#\/salon\/(.+)$/.exec(location.hash)?.[1] ?? '');
  try {
    if (invitation && joined(invitation)) await joinRoom(invitation);
    else if (invitation) pending.value = invitation;
    else if (server) await enterServer();
    else await enterSimulation();
  } catch (error) {
    console.error(error);
    root.innerHTML = `<p class="phrase" role="alert">${NAME} n’a pas pu charger la ville. Vérifiez votre connexion, puis rouvrez la page.</p>`;
    return;
  }
  render(<Shell />, root);
  document.documentElement.dataset.pret = 'oui';
}
start();
/** Au retour dans l'application, la taille du texte a pu changer dans les réglages du téléphone. */
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') (globalThis as { robertTextSize?: () => void }).robertTextSize?.();
});
// Une notification touchée pendant que la carte est ouverte.
navigator.serviceWorker?.addEventListener('message', (e) => {
  if (typeof e.data?.hash === 'string' && old.test(e.data.hash)) location.href = `activite.html${e.data.hash}`;
});
// Une invitation ou un ancien lien touché pendant que l'application est ouverte.
addEventListener('hashchange', () => {
  if (old.test(location.hash) || location.hash.startsWith('#/salon/')) location.reload();
});

/** Rien en cours : ni recherche, ni demande, ni course, ni salon, ni panneau ouvert, ni chauffeur en ligne. */
const idle = () => {
  const [c, d] = [client.value, driver.value];
  return (
    !view.value && !room.value && !pending.value && !c?.search && !c?.request && !c?.ride && (!d || d.state === 'off') && !d?.ride
  );
};
keepInPhone(idle);
