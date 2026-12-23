/* Tire web/design/tokens.css de design/tokens.json et vérifie les contrastes annoncés. Avec --check, signale un fichier en retard sans l'écrire. */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const root = new URL('..', import.meta.url).pathname;
const source = JSON.parse(readFileSync(`${root}design/tokens.json`, 'utf8'));
const out = `${root}web/design/tokens.css`;

const value = (v) => (typeof v === 'object' ? v.$value : v);
const lines = (prefix, group) =>
  Object.entries(group)
    .filter(([k]) => !k.startsWith('$'))
    .map(([k, v]) => `  --${prefix}${k}: ${value(v)};`)
    .join('\n');

const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5]
    .map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (a, b) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

let wrong = 0;
for (const [name, theme] of Object.entries(source.theme))
  for (const [key, token] of Object.entries(theme)) {
    if (token.contraste === undefined) continue;
    const real = contrast(token.$value, theme.fond.$value);
    if (Math.abs(real - token.contraste) > 0.15) {
      console.error(`${name}.${key} : contraste ${real.toFixed(1)}, annoncé ${token.contraste}`);
      wrong++;
    }
  }

const css = `/* Fichier produit par tools/tokens.mjs à partir de design/tokens.json. Ne pas modifier à la main. */
:root {
  --m: ${source.module.$value};
${lines('ruban-', source.ruban)}
${lines('e-', source.espace)}
${lines('r-', source.rayon)}
${lines('t-', source.texte)}
${lines('v-', source.mouvement)}
  --cible: ${source.cible.$value};
}
:root,
[data-theme='nuit'] {
  color-scheme: dark;
${lines('', source.theme.nuit)}
}
[data-theme='jour'] {
  color-scheme: light;
${lines('', source.theme.jour)}
}
`;
if (process.argv.includes('--check')) {
  if (!existsSync(out) || readFileSync(out, 'utf8') !== css) {
    console.error('web/design/tokens.css est en retard : lancez « node tools/tokens.mjs ».');
    wrong++;
  }
} else writeFileSync(out, css);
if (wrong) process.exit(1);
