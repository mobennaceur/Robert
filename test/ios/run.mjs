/*
 * Installe une copie d'essai sur un iPhone simulé, la laisse s'essayer elle-même, puis la ferme et la rouvre.
 * Ouvre ensuite le site dans Safari, comme le fera une personne qui reçoit l'adresse.
 *   node test/ios/run.mjs build/sim/Build/Products/Debug-iphonesimulator/App.app build
 */
import { execFileSync } from 'node:child_process';
import { appendFileSync, cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { FILES, SCRIPTS, serveSite, withScript } from '../site.mjs';
import { pickPhone, sh } from './simulator.mjs';

const [app, out] = process.argv.slice(2);
const { appId } = JSON.parse(readFileSync('capacitor.config.json', 'utf8'));
const copy = `${out}/Essai.app`;
const shots = `${out}/captures`;
for (const d of [copy, shots]) rmSync(d, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });
cpSync(app, copy, { recursive: true });
for (const f of FILES) cpSync(`test/ios/${f}`, `${copy}/public/${f}`);
for (const [page, script] of Object.entries(SCRIPTS)) {
  const path = `${copy}/public/${page}`;
  const html = withScript(readFileSync(path, 'utf8'), script);
  if (!html.includes(script)) throw new Error(`la page ${page} n’a pas pu être préparée`);
  writeFileSync(path, html);
}
// Seule la copie d'essai a le droit de parler au Mac en http.
execFileSync('plutil', ['-replace', 'NSAppTransportSecurity', '-json', '{"NSAllowsLocalNetworking":true}', `${copy}/Info.plist`]);

const phone = pickPhone();
console.log(`${phone.name}, ${phone.system}`);
// Heure figée dans la barre d'état : deux photos identiques veulent alors dire que l'écran n'a pas suivi l'application.
sh('simctl', 'status_bar', phone.id, 'override', '--time', '9:41');

const line = (r) =>
  `${r.ok ? 'ok    ' : 'ÉCHEC '} ${r.what}${r.value == null ? '' : ` : ${typeof r.value === 'string' ? r.value : JSON.stringify(r.value)}`}${r.ms > 1500 ? ` (${(r.ms / 1000).toFixed(1)} s)` : ''}`;
/**
 * Photographie l'écran. Une photo identique à la précédente veut dire que l'affichage est en retard sur l'application :
 * on le lui laisse rattraper, et on note combien de temps il a pris. Au premier long retard, on relève aussi qui occupe la machine.
 */
const PATIENCE = 150;
let previous = null;
let examined = false;
const delays = [];
const photograph = async (name) => {
  const path = `${shots}/${name}.png`;
  let first = 0;
  for (;;) {
    sh('simctl', 'io', phone.id, 'screenshot', path);
    // La photo elle-même prend plusieurs secondes : le retard se compte à partir de la première.
    first ||= Date.now();
    const picture = readFileSync(path);
    const stale = !!previous?.equals(picture) && !name.startsWith('echec');
    if (name === '41-recherche' && !examined) {
      // La recherche ouvre le premier clavier : on relève une fois ce qui retient l'écran à ce moment.
      examined = true;
      examine(name);
    }
    const seconds = Math.round((Date.now() - first) / 1000);
    if (stale && seconds < PATIENCE) {
      if (seconds > 8 && !examined) {
        examined = true;
        examine(name);
      }
      await new Promise((ok) => setTimeout(ok, 1_000));
      continue;
    }
    delays.push({ name, seconds, stuck: stale });
    previous = picture;
    return;
  }
};
/** Les processus qui travaillent le plus, puis ce que fait l'application sur son fil principal. */
const examine = (name) => {
  console.log(`relevé de la machine à la photo ${name}`);
  try {
    const busy = execFileSync('ps', ['-Aro', 'pcpu,pid,comm'], { encoding: 'utf8', maxBuffer: 50e6 }).split('\n');
    console.log(busy.slice(0, 9).map((l) => l.slice(0, 170)).join('\n'));
    const pid = busy.find((l) => l.endsWith('.app/App'))?.trim().split(/\s+/)[1];
    if (!pid) return;
    const report = `${out}/fil-principal.txt`;
    execFileSync('sample', [pid, '1', '-mayDie', '-file', report], { stdio: 'ignore', timeout: 60_000 });
    console.log(readFileSync(report, 'utf8').split('\n').filter((l) => l.trim()).slice(18, 90).map((l) => l.slice(0, 170)).join('\n'));
  } catch (error) {
    console.log(`relevé impossible : ${error.message.slice(0, 200)}`);
  }
};

let steps = [];
let finish;
const server = createServer((request, response) => {
  const url = new URL(request.url, 'http://localhost');
  const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
  let body = '';
  request.on('data', (d) => (body += d));
  request.on('end', async () => {
    if (request.method === 'POST' && url.pathname === '/capture') {
      const name = (url.searchParams.get('nom') ?? 'sans-nom').replace(/[^\w-]/g, '');
      try {
        await photograph(name);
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
await run('Carte vivante', 900, open);
// La carte ouvre elle-même « Mon activité » à la fin de sa série.
await run('Mon activité, première ouverture', 600, () => undefined);
sh('simctl', 'terminate', phone.id, appId);
await new Promise((ok) => setTimeout(ok, 2_000));
// La personne agrandit le texte dans les réglages de son iPhone avant de rouvrir l'application.
sh('simctl', 'ui', phone.id, 'content_size', 'accessibility-large');
await run('Carte vivante, texte agrandi', 300, open);
await run('Mon activité, seconde ouverture, texte agrandi', 300, () => undefined);
sh('simctl', 'terminate', phone.id, appId);
sh('simctl', 'ui', phone.id, 'content_size', 'large');

const site = serveSite(9100, true);
await run('Site ouvert dans Safari', 300, () => sh('simctl', 'openurl', phone.id, 'http://localhost:9100/activite.html'));
site.close();
server.close();
const stuck = delays.filter((d) => d.stuck).map((d) => d.name);
const slow = delays.filter((d) => !d.stuck && d.seconds > 5).map((d) => `${d.name} ${d.seconds} s`);
parts.push({
  title: 'Affichage',
  steps: [{ what: 'l’écran suit l’application', ok: !stuck.length, value: { photos: delays.length, figées: stuck, enRetard: slow } }],
});

const text = [`${phone.name}, ${phone.system}`, ...parts.flatMap((p) => [p.title, ...p.steps.map(line)])].join('\n');
const failed = parts.flatMap((p) => p.steps).filter((r) => !r.ok).length;
console.log(`\n${text}`);
writeFileSync(`${shots}/resultats.txt`, `${text}\n`);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `\`\`\`\n${text}\n\`\`\`\n`);
if (process.env.GITHUB_ACTIONS) console.log(`::${failed ? 'error' : 'notice'} title=iPhone simulé::${text.replace(/%/g, '%25').replace(/\n/g, '%0A')}`);
process.exit(failed ? 1 : 0);
