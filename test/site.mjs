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

/** `extra` ajoute un script d'essai à la page d'accueil, sans toucher au site construit. */
export function serveSite(port, extra) {
  return createServer((request, response) => {
    const path = new URL(request.url, 'http://localhost').pathname.replace(/\/$/, '/index.html');
    try {
      const added = extra && path === `/${extra.name}`;
      let data = readFileSync(added ? extra.file : join('dist/web', path));
      if (extra && path === '/index.html')
        data = String(data).replace('</body>', `<script type="module" src="${extra.name}"></script>\n</body>`);
      response.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream' }).end(data);
    } catch {
      response.writeHead(404).end();
    }
  }).listen(port);
}
