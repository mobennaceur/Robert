import { render } from 'preact';
import { App } from './app.tsx';
import { NAME } from './design/brand.tsx';
import './design/theme.ts';
import './design/units.ts';
import './platform/keyboard.ts';
import { keepInPhone } from './platform/renew.ts';
import { version as data, mode, start } from './platform/session.ts';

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

let typed = false;
addEventListener(
  'input',
  () => {
    typed = true;
  },
  { capture: true, once: true },
);
keepInPhone(() => !typed);
// Une notification touchée pendant que l'application est ouverte.
navigator.serviceWorker?.addEventListener('message', (e) => {
  if (typeof e.data?.hash === 'string') location.hash = e.data.hash;
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') data.value++;
});
