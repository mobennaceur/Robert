/* Extrait du CHANGELOG les notes d'une version : node tools/notes.mjs 0.2.0 */
import { readFileSync } from 'node:fs';

const wanted = process.argv[2];
const text = readFileSync(new URL('../CHANGELOG.md', import.meta.url), 'utf8');
const part = text.split(/^## /m).find((p) => p.startsWith(`[${wanted}]`) || p.startsWith(`${wanted} `));
if (!part) {
  console.error(`Aucune note pour la version ${wanted} dans CHANGELOG.md`);
  process.exit(1);
}
console.log(part.slice(part.indexOf('\n')).trim());
