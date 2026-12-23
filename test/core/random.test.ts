import assert from 'node:assert/strict';
import { test } from 'node:test';
import { digits, randomId } from '../../core/ports.ts';

test('les codes à chiffres ont la bonne longueur et tous les chiffres sortent autant', () => {
  const seen = new Array(10).fill(0);
  for (let i = 0; i < 4_000; i++) {
    const code = digits(6);
    assert.match(code, /^\d{6}$/);
    for (const c of code) seen[Number(c)]++;
  }
  // 24 000 chiffres tirés : chacun sort 2 400 fois, à 300 près sauf malchance d'une fois sur un milliard.
  for (const n of seen) assert.ok(Math.abs(n - 2_400) < 300, `répartition : ${seen}`);
});

test('les identifiants sont longs et différents', () => {
  const ids = new Set(Array.from({ length: 5_000 }, randomId));
  assert.equal(ids.size, 5_000);
  for (const id of ids) assert.match(id, /^[a-z0-9]{26}$/);
});
