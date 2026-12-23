/* Tire web/platform/routes.ts du contrat : l'application connectée n'embarque que les adresses, pas le code du serveur. */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { OPS } from '../core/api/index.ts';

const out = `${new URL('..', import.meta.url).pathname}web/platform/routes.ts`;
const lines = Object.entries(OPS).map(
  ([name, o]) => `  ${/^\w+$/.test(name) ? name : `'${name}'`}: ['${o.method}', '${o.path}'],`,
);
const text = `/* Fichier produit par tools/routes.mjs à partir du contrat. Ne pas modifier à la main. */\nexport const ROUTES: Record<string, readonly [string, string]> = {\n${lines.join('\n')}\n};\n`;
if (process.argv.includes('--check')) {
  if (!existsSync(out) || readFileSync(out, 'utf8') !== text) {
    console.error('web/platform/routes.ts est en retard : lancez « node tools/routes.mjs ».');
    process.exit(1);
  }
} else writeFileSync(out, text);
