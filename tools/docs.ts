/*
 * Produit la documentation tirée du code : docs/openapi.json et la liste des opérations de docs/API.md.
 *   node tools/docs.ts           écrit les fichiers
 *   node tools/docs.ts --check   échoue si l'un d'eux n'est plus à jour
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { OPS } from '../core/api/index.ts';
import type { Op } from '../core/api/op.ts';
import { openapi } from '../server/openapi.ts';

process.chdir(new URL('..', import.meta.url).pathname);
const check = process.argv.includes('--check');
const { version } = JSON.parse(readFileSync('package.json', 'utf8'));

const ROLE: Record<string, string> = {
  public: 'ouvert',
  user: 'compte',
  client: 'client',
  driver: 'chauffeur',
  operator: 'équipe',
};
const tags = new Map<string, string[]>();
for (const [name, op] of Object.entries(OPS) as [string, Op][]) {
  if (op.role === 'system') continue;
  const line = `| \`${op.method} ${op.path}\` | \`${name}\` | ${ROLE[op.role]} | ${op.summary} |`;
  tags.set(op.tag, [...(tags.get(op.tag) ?? []), line]);
}
const list = [...tags]
  .map(([tag, lines]) => `### ${tag}\n\n| Requête | Opération | Accès | Rôle |\n|---|---|---|---|\n${lines.join('\n')}`)
  .join('\n\n');

const START = '<!-- operations : produit par npm run docs -->';
const END = '<!-- fin des operations -->';
const outputs: [string, string][] = [['docs/openapi.json', `${JSON.stringify(openapi(version), null, 2)}\n`]];
if (existsSync('docs/API.md')) {
  const text = readFileSync('docs/API.md', 'utf8');
  const [a, b] = [text.indexOf(START), text.indexOf(END)];
  if (a < 0 || b < 0) throw new Error('docs/API.md : repères de la liste des opérations absents');
  outputs.push(['docs/API.md', `${text.slice(0, a + START.length)}\n\n${list}\n\n${text.slice(b)}`]);
}

let stale = 0;
for (const [file, text] of outputs) {
  if (existsSync(file) && readFileSync(file, 'utf8') === text) continue;
  if (check) {
    stale++;
    console.error(`${file} n'est pas à jour : lancez npm run docs`);
  } else {
    writeFileSync(file, text);
    console.log(`${file} écrit`);
  }
}
process.exit(stale ? 1 : 0);
