/* Petit serveur de fichiers pour les essais sur Mac : il sert le site construit, tel qu'il sera publié. */
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join } from 'node:path';

const TYPES = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
};

/** Scripts d'essai : le premier passe avant l'application, le dernier la parcourt. */
export const FILES = ['sans-dessin.js', 'outils.js', 'carte.js', 'selfcheck.js'];
export const SCRIPTS = { 'index.html': 'carte.js', 'activite.html': 'selfcheck.js' };
export const withScript = (html, script) =>
  html
    .replace('<head>', '<head>\n<script src="sans-dessin.js"></script>')
    .replace('</body>', `<script type="module" src="${script}"></script>\n</body>`);

/** `checked` ajoute les scripts d'essai aux pages, sans toucher au site construit. */
export function serveSite(port, checked = false) {
  return createServer((request, response) => {
    const path = new URL(request.url, 'http://localhost').pathname.replace(/\/$/, '/index.html');
    const name = path.slice(1);
    try {
      let data = readFileSync(checked && FILES.includes(name) ? join('test/ios', name) : join('dist/web', path));
      if (checked && SCRIPTS[name]) data = withScript(String(data), SCRIPTS[name]);
      response.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream' }).end(data);
    } catch {
      response.writeHead(404).end();
    }
  }).listen(port);
}
