import assert from 'node:assert/strict';
import { test } from 'node:test';
import { abroad, closing, forRescue, smsLink, whatsappLink } from '../../core/safe/alarm.ts';
import { CATEGORIES, canMove, PROCEDURES } from '../../core/safe/incidents.ts';
import { type Seen, WATCH, Watch } from '../../core/safe/watch.ts';

const FROM = { lat: 48.86, lon: 2.3 };
const TO = { lat: 48.86, lon: 2.41 };
const METERS = 8_000;
const east = (m: number) => ({ lat: 48.86, lon: 2.3 + m / 73_200 });

/** Fait vivre une course seconde par seconde. `where` donne la distance faite et l'écart au trajet prévu. */
function live(
  seconds: number,
  where: (s: number) => Partial<Seen> & { m: number },
  watch = new Watch({ from: FROM, to: TO, meters: METERS }),
) {
  const asked: { s: number; stage: string; kind: string }[] = [];
  for (let s = 0; s <= seconds; s++) {
    const { m, ...rest } = where(s);
    const seen: Seen = { now: s * 1000, at: east(m), ageS: 0, offM: 5, leftM: METERS - m, drivenM: m, ...rest };
    if (watch.see(seen) && watch.check) asked.push({ s, stage: watch.check.stage, kind: watch.check.kind });
  }
  return { watch, asked };
}

test('un trajet ordinaire, bouchon de trois minutes compris, ne pose aucune question', () => {
  const { asked } = live(1500, (s) => ({ m: s < 400 ? s * 6 : s < 580 ? 2400 : 2400 + (s - 580) * 6 }));
  assert.deepEqual(asked, []);
});

test('un arrêt de quatre minutes loin du trajet pose une question, la répète, puis informe le proche', () => {
  const { asked, watch } = live(900, (s) => ({ m: Math.min(2400, s * 6) }));
  assert.deepEqual(
    asked.map((a) => a.stage),
    ['asked', 'again', 'silent'],
  );
  assert.equal(asked[0].kind, 'stop');
  assert.ok(asked[0].s >= 400 + WATCH.stop.seconds - 15 && asked[0].s <= 400 + WATCH.stop.seconds + 5, `posée à ${asked[0].s} s`);
  assert.equal(watch.check?.until, null, 'rien d’autre ne part tout seul');
});

test('un arrêt devant la destination n’étonne personne', () => {
  const { asked } = live(1400, (s) => ({
    m: 7_950,
    leftM: 50,
    drivenM: 7_950,
    at: { lat: TO.lat, lon: TO.lon - 0.0007 },
    now: s * 1000,
  }));
  assert.deepEqual(asked, []);
});

test('« tout va bien » referme la question, et la même ne revient pas aussitôt', () => {
  const watch = new Watch({ from: FROM, to: TO, meters: METERS });
  live(660, (s) => ({ m: Math.min(2400, s * 6) }), watch);
  const id = watch.check?.id as string;
  assert.ok(watch.explain(id, 'jam', 660_000));
  assert.equal(watch.check?.driver, 'jam', 'le chauffeur explique, sans répondre à la place du passager');
  assert.ok(watch.answer(id, 'fine', 661_000));
  assert.equal(watch.check, null);
  let again = false;
  for (let s = 662; s < 660 + WATCH.againS - 20; s++)
    again ||= watch.see({ now: s * 1000, at: east(2400), ageS: 0, offM: 5, leftM: 5600, drivenM: 2400 });
  assert.equal(again, false);
});

test('« ça ne va pas » laisse la question ouverte pour les proches', () => {
  const watch = new Watch({ from: FROM, to: TO, meters: METERS });
  live(660, (s) => ({ m: Math.min(2400, s * 6) }), watch);
  watch.answer(watch.check?.id as string, 'worried', 661_000);
  assert.equal(watch.check?.stage, 'worried');
  assert.equal(watch.facts.at(-1)?.what, 'worried');
});

test('un autre itinéraire de même longueur est montré, seul un vrai détour pose une question', () => {
  const same = live(400, (s) => ({ m: s * 6, offM: s > 60 ? 400 : 5 }));
  assert.deepEqual(same.asked, []);
  const longer = live(400, (s) => ({ m: s * 6, offM: s > 60 ? 400 : 5, leftM: METERS - s * 6 + (s > 60 ? 1500 : 0) }));
  assert.equal(longer.asked[0]?.kind, 'detour');
  assert.equal(longer.watch.extraM, 1500);
});

test('un détour accepté ne revient pas en question, sauf si le trajet s’allonge encore', () => {
  const plan = { from: FROM, to: TO, meters: METERS };
  const off = (more: number) => (s: number) => ({
    m: s * 2,
    offM: s > 60 ? 400 : 5,
    leftM: METERS - s * 2 + (s > 60 ? more : 0),
  });
  const ask = (later: number) => {
    const watch = new Watch(plan);
    const first = live(200, off(1500), watch);
    assert.equal(first.asked[0]?.kind, 'detour');
    assert.ok(watch.answer(watch.check?.id as string, 'fine', 200_000));
    for (let s = 201; s < 200 + WATCH.againS + 600; s++) {
      const { m, ...rest } = off(s < 600 ? 1500 : later)(s);
      watch.see({ now: s * 1000, at: east(m), ageS: 0, drivenM: m, ...rest });
      if (watch.check) return watch.check.kind;
    }
    return null;
  };
  assert.equal(ask(1500), null, 'le même détour, douze minutes plus tard');
  assert.equal(ask(2600), 'detour', 'onze cents mètres de plus');
});

test('une perte de réseau est signalée, et s’efface quand la position revient', () => {
  const { asked, watch } = live(600, (s) => ({ m: s * 6, ageS: s > 200 && s < 420 ? s - 200 : 0 }));
  assert.equal(asked[0].kind, 'silence');
  assert.equal(watch.check, null);
  assert.equal(watch.facts.at(-1)?.what, 'over');
});

test('tourner sans se rapprocher de l’arrivée finit par poser une question', () => {
  const { asked } = live(900, (s) => ({ m: 1000 + Math.sin(s / 20) * 300, leftM: 7_000 }));
  assert.equal(asked[0]?.kind, 'still');
});

test('une descente loin de la destination demande une confirmation', () => {
  const watch = new Watch({ from: FROM, to: TO, meters: METERS });
  assert.equal(watch.arrive(east(7_900), 1000), false);
  assert.equal(watch.arrive(east(5_000), 1000), true);
  assert.equal(watch.check?.kind, 'elsewhere');
});

test('le code sous contrainte referme l’écran sans lever l’alerte', () => {
  assert.equal(closing('4821', '4821'), 'safe');
  assert.equal(closing('4822', '4821'), 'duress');
  assert.equal(closing('4820', '4829'), 'duress');
  assert.equal(closing('1111', '4821'), null);
});

test('les messages portent la position, la voiture et la marque de la simulation', () => {
  const text = forRescue({
    name: 'Camille',
    role: 'client',
    at: { lat: 48.8566, lon: 2.3522 },
    near: 'Rue de Rivoli',
    to: 'Place d’Italie',
    car: { model: 'Renault Mégane', color: 'bleue', plate: 'GU-482-RB' },
    driver: 'Nadia',
    mark: '[Simulation] ',
  });
  assert.match(text, /^\[Simulation\] /);
  assert.match(text, /48\.85660, 2\.35220.*GU-482-RB.*Place d’Italie/);
  assert.equal(abroad('06 12 34 56 78'), '33612345678');
  assert.equal(abroad('+44 20 7946 0000'), '442079460000');
  assert.equal(smsLink(['06 12 34 56 78'], 'a b'), 'sms:0612345678?&body=a%20b');
  assert.match(smsLink(['0612345678', '0698765432'], 'x'), /^sms:\/open\?addresses=0612345678,0698765432&body=x$/);
  assert.equal(whatsappLink('0612345678', 'é'), 'https://wa.me/33612345678?text=%C3%A9');
});

test('chaque catégorie d’incident a une procédure, et un dossier clos peut être rouvert', () => {
  for (const c of CATEGORIES) {
    assert.ok(PROCEDURES[c].steps.length, c);
    assert.ok(PROCEDURES[c].who.length, c);
  }
  assert.ok(canMove('received', 'review') && canMove('closed', 'review'));
  assert.ok(!canMove('received', 'waiting'));
});
