import { render } from 'preact';
import { App } from './app.tsx';
import { NAME } from './design/brand.tsx';
import './design/theme.ts';
import './design/units.ts';
import './platform/keyboard.ts';
import { version as data, mode, start } from './platform/session.ts';

declare const __KIND__: string;

const root = document.getElementById('app') as HTMLElement;

start()
  .then(() => {
    render(<App />, root);
    document.getElementById('depart')?.remove();
    if (mode.value === 'remote') import('./platform/push.ts').then((m) => m.renewPush());
  })
  .catch((error) => {
    console.error(error);
    const note = document.getElementById('depart');
    if (note) note.innerHTML = `<p role="alert">${NAME} ne peut pas s’ouvrir. Fermez la page, puis rouvrez-la.</p>`;
  });

// L'application installée s'ouvre sans réseau. Le shell iPhone a déjà ses fichiers sur place.
if (__KIND__ === 'web' && 'serviceWorker' in navigator && isSecureContext) {
  navigator.serviceWorker.register('sw.js').catch(() => undefined);
  navigator.serviceWorker.addEventListener('message', (e) => {
    if (typeof e.data?.hash === 'string') location.hash = e.data.hash;
  });
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') data.value++;
});
