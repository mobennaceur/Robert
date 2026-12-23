/*
 * Installe une copie d'essai sur un iPhone simulé, la laisse s'essayer elle-même, puis la ferme et la rouvre.
 * Ouvre ensuite le site dans Safari, comme le fera une personne qui reçoit l'adresse.
 *   node test/ios/run.mjs build/sim/Build/Products/Debug-iphonesimulator/App.app build
 */
import { execFileSync } from 'node:child_process';
import { appendFileSync, cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join } from 'node:path';
import { pickPhone, sh } from './simulator.mjs';

const [app, out] = process.argv.slice(2);
const { appId } = JSON.parse(readFileSync('capacitor.config.json', 'utf8'));
const copy = `${out}/Essai.app`;
const shots = `${out}/captures`;
for (const d of [copy, shots]) rmSync(d, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });
cpSync(app, copy, { recursive: true });
cpSync('test/ios/selfcheck.js', `${copy}/public/selfcheck.js`);
const page = `${copy}/public/index.html`;
const html = readFileSync(page, 'utf8').replace('</body>', '<script type="module" src="selfcheck.js"></script>\n</body>');
if (!html.includes('selfcheck.js')) throw new Error('la page d’essai n’a pas pu être préparée');
writeFileSync(page, html);
// Seule la copie d'essai a le droit de parler au Mac en http.
execFileSync('plutil', ['-replace', 'NSAppTransportSecurity', '-json', '{"NSAllowsLocalNetworking":true}', `${copy}/Info.plist`]);

const phone = pickPhone();
console.log(`${phone.name}, ${phone.system}`);

const line = (r) =>
  `${r.ok ? 'ok    ' : 'ÉCHEC '} ${r.what}${r.value == null ? '' : ` : ${typeof r.value === 'string' ? r.value : JSON.stringify(r.value)}`}${r.ms > 1500 ? ` (${(r.ms / 1000).toFixed(1)} s)` : ''}`;
let steps = [];
let finish;
const server = createServer((request, response) => {
  const url = new URL(request.url, 'http://localhost');
  const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
  let body = '';
  request.on('data', (d) => (body += d));
  request.on('end', () => {
    if (request.method === 'POST' && url.pathname === '/capture') {
      const name = (url.searchParams.get('nom') ?? 'sans-nom').replace(/[^\w-]/g, '');
      try {
        sh('simctl', 'io', phone.id, 'screenshot', `${shots}/${name}.png`);
      } catch (error) {
        console.log(`capture manquée ${name} : ${error.message}`);
      }
    }
    // Chaque étape est notée dès qu'elle est finie : un essai interrompu dit jusqu'où il est allé.
    if (request.method === 'POST' && url.pathname === '/etape') {
      steps.push(JSON.parse(body));
      console.log(line(steps.at(-1)));
    }
    if (request.method === 'POST' && url.pathname === '/fin') finish();
    response.writeHead(204, headers).end();
  });
}).listen(9099);

/** Lance une série d'étapes et attend sa fin, ou la durée maximale. */
const parts = [];
const run = async (title, seconds, launch) => {
  console.log(title);
  steps = [];
  await new Promise((ok) => {
    const timer = setTimeout(() => {
      sh('simctl', 'io', phone.id, 'screenshot', `${shots}/interrompu.png`);
      steps.push({ what: 'la suite des étapes', ok: false, value: `interrompue après ${seconds} s` });
      ok();
    }, seconds * 1000);
    finish = () => {
      clearTimeout(timer);
      ok();
    };
    launch();
  });
  parts.push({ title, steps });
};
const open = () => sh('simctl', 'launch', phone.id, appId);

sh('simctl', 'install', phone.id, copy);
await run('Première ouverture', 600, open);
sh('simctl', 'terminate', phone.id, appId);
await new Promise((ok) => setTimeout(ok, 2_000));
// La personne agrandit le texte dans les réglages de son iPhone avant de rouvrir l'application.
sh('simctl', 'ui', phone.id, 'content_size', 'accessibility-large');
await run('Seconde ouverture, texte agrandi', 180, open);
sh('simctl', 'terminate', phone.id, appId);
sh('simctl', 'ui', phone.id, 'content_size', 'large');

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const site = createServer((request, response) => {
  const path = new URL(request.url, 'http://localhost').pathname.replace(/\/$/, '/index.html');
  try {
    const data = path === '/selfcheck.js' ? readFileSync('test/ios/selfcheck.js') : readFileSync(join('dist/web', path));
    const body = path === '/index.html' ? String(data).replace('</body>', '<script type="module" src="selfcheck.js"></script>\n</body>') : data;
    response.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' }).end(body);
  } catch {
    response.writeHead(404).end();
  }
}).listen(9100);
await run('Site ouvert dans Safari', 300, () => sh('simctl', 'openurl', phone.id, 'http://localhost:9100/'));
site.close();
server.close();

const text = [`${phone.name}, ${phone.system}`, ...parts.flatMap((p) => [p.title, ...p.steps.map(line)])].join('\n');
const failed = parts.flatMap((p) => p.steps).filter((r) => !r.ok).length;
console.log(`\n${text}`);
writeFileSync(`${shots}/resultats.txt`, `${text}\n`);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `\`\`\`\n${text}\n\`\`\`\n`);
if (process.env.GITHUB_ACTIONS) console.log(`::${failed ? 'error' : 'notice'} title=iPhone simulé::${text.replace(/%/g, '%25').replace(/\n/g, '%0A')}`);
process.exit(failed ? 1 : 0);
