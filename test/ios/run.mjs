/*
 * Installe une copie d'essai sur un iPhone simulé, la laisse s'essayer elle-même, puis la ferme et la rouvre.
 *   node test/ios/run.mjs build/sim/Build/Products/Debug-iphonesimulator/App.app build
 */
import { execFileSync } from 'node:child_process';
import { appendFileSync, cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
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
    if (request.method === 'POST' && url.pathname === '/fin') finish(JSON.parse(body));
    response.writeHead(204, headers).end();
  });
}).listen(9099);

const run = (seconds) =>
  new Promise((ok) => {
    const timer = setTimeout(() => {
      sh('simctl', 'io', phone.id, 'screenshot', `${shots}/bloque.png`);
      ok([{ what: 'réponse de l’application', ok: false, value: `aucune en ${seconds} s` }]);
    }, seconds * 1000);
    finish = (results) => {
      clearTimeout(timer);
      ok(results);
    };
    sh('simctl', 'launch', phone.id, appId);
  });

sh('simctl', 'install', phone.id, copy);
const first = await run(420);
sh('simctl', 'terminate', phone.id, appId);
await new Promise((ok) => setTimeout(ok, 2_000));
// La personne agrandit le texte dans les réglages de son iPhone avant de rouvrir l'application.
sh('simctl', 'ui', phone.id, 'content_size', 'accessibility-large');
const second = await run(120);
server.close();

const line = (r) => `${r.ok ? 'ok    ' : 'ÉCHEC '} ${r.what}${r.value == null ? '' : ` : ${typeof r.value === 'string' ? r.value : JSON.stringify(r.value)}`}${r.ms > 1500 ? ` (${(r.ms / 1000).toFixed(1)} s)` : ''}`;
const text = [`${phone.name}, ${phone.system}`, 'Première ouverture', ...first.map(line), 'Seconde ouverture', ...second.map(line)].join('\n');
const failed = [...first, ...second].filter((r) => !r.ok).length;
console.log(text);
writeFileSync(`${shots}/resultats.txt`, `${text}\n`);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `\`\`\`\n${text}\n\`\`\`\n`);
if (process.env.GITHUB_ACTIONS) console.log(`::${failed ? 'error' : 'notice'} title=iPhone simulé::${text.replace(/%/g, '%25').replace(/\n/g, '%0A')}`);
process.exit(failed ? 1 : 0);
