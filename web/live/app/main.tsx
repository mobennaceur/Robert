import { render } from 'preact';
import { readInvitation } from '../../../core/live/room.ts';
import { NAME } from '../../design/brand.tsx';
import { enterServer, enterSimulation, joined, joinRoom, pending, server } from '../state/app.ts';
import { Shell } from './shell.tsx';

declare const __KIND__: string;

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
// Une invitation ou un ancien lien touché pendant que l'application est ouverte.
addEventListener('hashchange', () => {
  if (old.test(location.hash) || location.hash.startsWith('#/salon/')) location.reload();
});

if (__KIND__ === 'web' && 'serviceWorker' in navigator && isSecureContext)
  navigator.serviceWorker.register('sw.js').catch(() => undefined);
