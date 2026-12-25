import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Pace } from '../../web/live/map/pace.ts';

/** Un téléphone qui offre une image toutes les 16,7 ms, et qui en prend `price` pour afficher un dessin. */
const phone = (price: number, floor: number, seconds: number, pace = new Pace(), start = 0) => {
  let now = start;
  let drawn = 0;
  while (now < start + seconds * 1000) {
    const draw = pace.ready(now, floor);
    if (draw) {
      pace.done(now);
      drawn++;
    }
    now += draw ? Math.max(16.7, price) : 16.7;
  }
  return { drawn, busy: (drawn * price) / (seconds * 1000), pace, now };
};

test('un téléphone à l’aise garde une carte fluide', () => {
  const { drawn } = phone(4, 30, 10);
  assert.ok(drawn > 280 && drawn < 340, `${drawn} dessins en dix secondes`);
  // Mode économie d'énergie de l'iPhone : trente images par seconde, sans ralentir davantage.
  assert.ok(phone(33, 0, 10).drawn > 280);
});

test('un téléphone lent garde plus de la moitié de son temps pour les gestes et le texte', () => {
  for (const price of [60, 110, 200]) {
    const { drawn, busy } = phone(price, 30, 20);
    assert.ok(busy < 0.52, `${price} ms par dessin : ${Math.round(busy * 100)} % du temps`);
    assert.ok(drawn > 40, `${price} ms par dessin : ${drawn} dessins en vingt secondes`);
  }
});

test('un retour d’arrière-plan ne ralentit pas la carte', () => {
  const first = phone(4, 30, 2);
  const back = phone(4, 30, 2, first.pace, first.now + 90_000);
  assert.ok(back.drawn > 55, `${back.drawn} dessins en deux secondes`);
});

test('la carte retrouve son allure quand le téléphone redevient rapide', () => {
  const slow = phone(150, 30, 5);
  const after = phone(4, 30, 5, slow.pace, slow.now);
  assert.ok(after.drawn > 120, `${after.drawn} dessins en cinq secondes`);
});
