import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { NAME } from '../../core/name.ts';

const root = new URL('../../', import.meta.url).pathname;

test('le nom de travail n’est écrit qu’à un endroit, pour pouvoir changer', () => {
  const found: string[] = [];
  for (const folder of ['core', 'web'])
    for (const file of readdirSync(root + folder, { recursive: true, encoding: 'utf8' })) {
      if (!/\.(ts|tsx|js)$/.test(file) || `${folder}/${file}` === 'core/name.ts') continue;
      const code = readFileSync(`${root}${folder}/${file}`, 'utf8').replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, '');
      if (code.includes(NAME)) found.push(`${folder}/${file}`);
    }
  assert.deepEqual(found, []);
});
