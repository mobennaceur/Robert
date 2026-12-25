/* Construit l'application depuis une seule source : dist/web (site installable) et dist/ios (contenu du shell iPhone). */
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { build } from 'esbuild';

process.chdir(new URL('..', import.meta.url).pathname);
const dev = process.argv.includes('--dev');
const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
const NAME = /export const NAME = '([^']+)'/.exec(readFileSync('core/name.ts', 'utf8'))[1];
const TARGET = ['safari16.4', 'chrome111', 'firefox115'];

/* Un serveur ROBERT à une autre adresse peut être choisi dans l'application : les connexions https sont donc permises. */
const ANYWHERE = 'https: wss: http://localhost:* http://127.0.0.1:* ws://localhost:* ws://127.0.0.1:*';
/* La page d'un proche s'ouvre par un lien reçu : elle ne joint que son propre site, le fond de carte et un relais. */
const FOLLOW = 'https://tiles.openfreemap.org wss: ws://localhost:* ws://127.0.0.1:*';
const csp = (hosts) =>
  [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self'",
    "img-src 'self' data: blob: https://upload.wikimedia.org https://tiles.openfreemap.org",
    `connect-src 'self' ${hosts}`,
    "font-src 'self'",
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
  ].join('; ');
const CSP = csp(ANYWHERE);

const MARK = `<svg viewBox="-5 -5 110 120" height="96" fill="none" stroke-width="10" aria-hidden="true"><path stroke="#FE9C24" d="M5 110V29A24 24 0 0 1 29 5H60"/><path stroke="#FD4A8C" d="M60 5A30 30 0 0 1 60 65H45"/><path stroke="#2F7BE6" d="M25 110V35A10 10 0 0 1 35 25H60A10 10 0 0 1 60 45H30"/><path stroke="#9B2BD8" d="M45 65A45 45 0 0 1 90 110"/><path stroke="#2F8BEC" d="M45 85A25 25 0 0 1 70 110"/></svg>`;

const INSTALL = `<link rel="manifest" href="manifest.webmanifest">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="apple-mobile-web-app-title" content="${NAME}">
<link rel="apple-touch-icon" href="icons/icon-180.png">
<link rel="icon" href="icons/icon.svg" type="image/svg+xml">
`;

/** L'application : une carte plein écran et un panneau. */
const home = (kind) => `<!DOCTYPE html>
<html lang="fr" data-app="${kind}" data-lumiere="nuit">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta http-equiv="Content-Security-Policy" content="${CSP}">
<meta name="referrer" content="no-referrer">
<meta name="robots" content="noindex, nofollow">
<title>${NAME}</title>
<meta name="description" content="La carte des directions : voyez où vont les chauffeurs, et montez avec celui qui rentre dans votre sens.">
<meta name="theme-color" content="#0B0F24">
<script src="early.js"></script>
${kind === 'web' ? INSTALL : ''}<link rel="preload" href="fonts/red-hat-display.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="map.css">
<link rel="stylesheet" href="live.css">
</head>
<body>
<main id="scene"><div id="depart">${MARK}</div></main>
<noscript>Activez JavaScript pour ouvrir ${NAME}.</noscript>
<script type="module" src="app.js"></script>
</body>
</html>
`;

/** Mon activité : agenda, réservations à l'avance, factures, clientèle. Une page à part, avec ses propres feuilles de style. */
const page = (kind) => `<!DOCTYPE html>
<html lang="fr" data-app="${kind}" data-theme="nuit" data-espace="client">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta http-equiv="Content-Security-Policy" content="${CSP}">
<meta name="referrer" content="no-referrer">
<meta name="robots" content="noindex, nofollow">
<title>${NAME}</title>
<meta name="description" content="Réservez votre chauffeur à l'avance, au prix annoncé. S'il n'est pas libre, un confrère qu'il a choisi le remplace.">
<meta name="theme-color" content="#0D1022">
<script src="early.js"></script>
${kind === 'web' ? INSTALL : ''}<link rel="preload" href="fonts/red-hat-display.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="activite.css">
</head>
<body>
<div id="depart">${MARK}</div>
<div id="app"></div>
<noscript>Activez JavaScript pour ouvrir ${NAME}.</noscript>
<script type="module" src="activite.js"></script>
</body>
</html>
`;

/** Maquettes animées de la nouvelle interface : une page à part, construite avec les mêmes éléments que la future application. */
const mockups = (v) => `<!DOCTYPE html>
<html lang="fr" data-lumiere="nuit">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta http-equiv="Content-Security-Policy" content="${CSP}">
<meta name="robots" content="noindex, nofollow">
<title>${NAME}, maquettes</title>
<meta name="theme-color" content="#0B0F24">
<link rel="icon" href="icons/icon.svg" type="image/svg+xml">
<link rel="stylesheet" href="map.css?${v}">
<link rel="stylesheet" href="live.css?${v}">
</head>
<body>
<main id="scene"><div class="ville" id="ville"></div><div id="facade"></div></main>
<script type="module" src="maquettes.js?${v}"></script>
</body>
</html>
`;

/** Page d'un proche : elle s'ouvre par un lien, sans compte, et n'est jamais mise en avant par un moteur de recherche. */
const relative = () => `<!DOCTYPE html>
<html lang="fr" data-lumiere="nuit">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta http-equiv="Content-Security-Policy" content="${csp(FOLLOW)}">
<meta name="referrer" content="no-referrer">
<meta name="robots" content="noindex, nofollow">
<title>${NAME}, trajet partagé</title>
<meta name="theme-color" content="#0B0F24">
<link rel="icon" href="icons/icon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="icons/icon-180.png">
<link rel="stylesheet" href="map.css">
<link rel="stylesheet" href="live.css">
</head>
<body>
<main id="scene"><div id="depart">${MARK}</div></main>
<noscript>Activez JavaScript pour suivre ce trajet.</noscript>
<script type="module" src="proche.js"></script>
</body>
</html>
`;

// Sans champ « id », l'identité de l'application est son adresse complète : deux applications publiées par le même compte GitHub restent distinctes.
const manifest = {
  name: NAME,
  short_name: NAME,
  description: 'La carte des directions : voyez où vont les chauffeurs, et montez avec celui qui rentre dans votre sens.',
  lang: 'fr',
  start_url: './',
  scope: './',
  display: 'standalone',
  orientation: 'portrait',
  background_color: '#0D1022',
  theme_color: '#0D1022',
  categories: ['travel', 'navigation'],
  icons: [
    { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
    { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
    { src: 'icons/icon-512-mask.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
};

const list = (dir, base = '') =>
  readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? list(join(dir, f), `${base}${f}/`) : [base + f]));
const size = (f) => gzipSync(readFileSync(f)).length;

/** Licences des bibliothèques livrées avec l'application. */
function licenses() {
  const packed = [
    'preact',
    '@preact/signals',
    '@preact/signals-core',
    'maplibre-gl',
    'qrcode-generator',
    '@fontsource-variable/red-hat-display',
    '@fontsource-variable/figtree',
  ];
  return packed
    .map((name) => {
      const dir = `node_modules/${name}/`;
      const file = readdirSync(dir).find((f) => /^licen[sc]e/i.test(f));
      const p = JSON.parse(readFileSync(`${dir}package.json`, 'utf8'));
      return `== ${name} ${p.version}, ${p.license}\n\n${file ? readFileSync(dir + file, 'utf8') : ''}`;
    })
    .join('\n\n');
}

for (const kind of ['web', 'ios']) {
  const out = `dist/${kind}`;
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  const common = { bundle: true, minify: !dev, target: TARGET, charset: 'utf8', legalComments: 'none', logLevel: 'warning' };
  await build({
    ...common,
    entryPoints: {
      app: 'web/live/app/main.tsx',
      activite: 'web/main.tsx',
      proche: 'web/live/near/main.tsx',
      ...(kind === 'web' ? { maquettes: 'web/live/mock/main.tsx' } : {}),
    },
    outdir: out,
    format: 'esm',
    splitting: true,
    chunkNames: 'parts/[name]-[hash]',
    jsx: 'automatic',
    jsxImportSource: 'preact',
    sourcemap: dev ? 'inline' : false,
    define: { __VERSION__: JSON.stringify(version), __KIND__: JSON.stringify(kind), 'process.env.NODE_ENV': '"production"' },
  });
  await build({
    ...common,
    entryPoints: { 'map-worker': 'node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs' },
    outdir: out,
    // Un seul fichier, sans import : il démarre à l'identique sur le site et dans la coque iPhone.
    format: 'iife',
  });
  await build({
    ...common,
    entryPoints: {
      activite: 'web/design/index.css',
      live: 'web/live/live.css',
      map: 'node_modules/maplibre-gl/dist/maplibre-gl.css',
    },
    outdir: out,
    external: ['*.woff2'],
  });
  for (const dir of ['fonts', 'icons']) cpSync(`static/${dir}`, `${out}/${dir}`, { recursive: true });
  cpSync('web/early.js', `${out}/early.js`);
  cpSync('static/reseau', `${out}/reseau`, { recursive: true });
  writeFileSync(`${out}/index.html`, home(kind));
  writeFileSync(`${out}/activite.html`, page(kind));
  writeFileSync(`${out}/proche.html`, relative());
  writeFileSync(`${out}/licences.txt`, licenses());
  if (kind !== 'web') continue;
  // Le numéro change avec le contenu : un navigateur ne mélange jamais deux publications.
  const mark = createHash('sha256')
    .update(readFileSync(`${out}/maquettes.js`))
    .update(readFileSync(`${out}/live.css`))
    .digest('hex')
    .slice(0, 8);
  writeFileSync(`${out}/maquettes.html`, mockups(mark));
  writeFileSync(`${out}/manifest.webmanifest`, JSON.stringify(manifest, null, 1));
  // La clé change avec le contenu : une nouvelle version remplace l'ancienne d'un seul coup.
  const files = list(out).filter((f) => !/^(licences\.txt|icons\/icon-1024|maquettes)/.test(f));
  const hash = createHash('sha256');
  for (const f of files) hash.update(f).update(readFileSync(join(out, f)));
  const key = `robert-${version}-${hash.digest('hex').slice(0, 10)}`;
  const sw = readFileSync('web/sw.js', 'utf8')
    .replace('__KEY__', key)
    .replace('__NAME__', NAME)
    .replace('__FILES__', JSON.stringify(['./', ...files.filter((f) => f !== 'index.html')]));
  writeFileSync(`${out}/sw.js`, sw);
}

/* Budget : ce qui se charge à l'ouverture doit rester léger sur un réseau mobile. La carte vient ensuite, à la demande. */
const first = ['index.html', 'app.js', 'live.css', 'map.css', 'fonts/red-hat-display.woff2', 'fonts/figtree.woff2'];
const entry = readFileSync('dist/web/app.js', 'utf8');
const eager = [...entry.matchAll(/from\s*"\.\/(parts\/[^"]+)"/g)].map((m) => m[1]);
const total = [...first, ...eager].reduce((t, f) => t + size(`dist/web/${f}`), 0);
console.log(
  `${NAME} ${version} : ${(total / 1024).toFixed(0)} Ko à l'ouverture (compressé), ${list('dist/web').length} fichiers`,
);
if (!dev && total > 260 * 1024) {
  console.error('Le budget de 260 Ko à l’ouverture est dépassé.');
  process.exit(1);
}
