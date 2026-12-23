/*
 * Ouvre le site dans le vrai Safari d'un Mac et vérifie que le fond de carte s'affiche, avec les vrais services publics.
 *   npm run build && node test/safari/carte.mjs build/safari
 * Safari est piloté par safaridriver, livré avec macOS. Aucune bibliothèque n'est nécessaire.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { serveSite } from '../site.mjs';

const out = process.argv[2] ?? 'build/safari';
mkdirSync(out, { recursive: true });
const site = serveSite(9100);
const driver = spawn('safaridriver', ['-p', '4445'], { stdio: 'inherit' });
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));

const ask = async (method, path, body) => {
  const answer = await fetch(`http://127.0.0.1:4445${path}`, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body && JSON.stringify(body),
  });
  const { value } = await answer.json();
  if (value?.error) throw new Error(`${value.error} : ${value.message}`);
  return value;
};
const until = async (what, seconds, find) => {
  const end = Date.now() + seconds * 1000;
  for (;;) {
    const value = await find().catch(() => null);
    if (value) return value;
    if (Date.now() > end) throw new Error(`attendu en vain : ${what}`);
    await pause(300);
  }
};

let session = '';
let failed = false;
try {
  const opened = await until('Safari', 60, () => ask('POST', '/session', { capabilities: { alwaysMatch: { browserName: 'safari' } } }));
  session = `/session/${opened.sessionId}`;
  const js = (script) => ask('POST', `${session}/execute/sync`, { script, args: [] });
  await ask('POST', `${session}/window/rect`, { width: 600, height: 1000 });
  await ask('POST', `${session}/url`, { url: 'http://localhost:9100/' });
  await until('l’accueil', 30, () => js("const b = [...document.querySelectorAll('button')].find((x) => x.innerText.includes('Essai avec données fictives')); b?.click(); return !!b;"));
  await until('les trajets', 90, () => js("return location.hash === '#/trajets' && !!document.querySelector('a.course')"));
  await js("document.querySelector('a.course').click()");
  const began = Date.now();
  const map = await until('le fond de carte', 60, () =>
    js("const c = document.querySelector('.fond-de-carte'); return c?.dataset.pret === 'oui' ? 'affichée' : c?.hidden ? 'abandonnée' : ''"),
  );
  const seconds = ((Date.now() - began) / 1000).toFixed(1);
  // Les tuiles finissent d'arriver après la première image.
  await pause(6_000);
  writeFileSync(`${out}/trajet.png`, Buffer.from(await ask('GET', `${session}/screenshot`), 'base64'));
  const version = await js('return navigator.userAgent.replace(/.*(Version\\/[\\d.]+).*/, "$1")');
  console.log(`Safari ${version} : carte ${map} en ${seconds} s`);
  failed = map !== 'affichée';
} catch (error) {
  console.error(error.message);
  if (session)
    await ask('GET', `${session}/screenshot`).then(
      (png) => writeFileSync(`${out}/echec.png`, Buffer.from(png, 'base64')),
      () => undefined,
    );
  failed = true;
} finally {
  if (session) await ask('DELETE', session).catch(() => undefined);
  driver.kill();
  site.close();
}
process.exit(failed ? 1 : 0);
