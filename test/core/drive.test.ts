import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { detect } from '../../core/drive/events.ts';
import type { Limit } from '../../core/drive/limits.ts';
import { Recorder, timeOf } from '../../core/drive/recorder.ts';
import { exposure, merge, NOTHING, PARTS, type Score, score } from '../../core/drive/score.ts';
import { analyse, blank, type Drive } from '../../core/drive/session.ts';
import { Pilot, STYLES } from '../../core/drive/style.ts';
import { clean, type Sample } from '../../core/drive/trace.ts';
import { Network } from '../../core/live/network.ts';
import { dice } from '../../core/live/simulation.ts';

const file = readFileSync(new URL('../../static/reseau/paris.bin', import.meta.url));
const network = new Network(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer);
const FIFTY: Limit = { kmh: 50, sure: 'documented', source: 'essai' };
const THIRTY: Limit = { kmh: 30, sure: 'documented', source: 'essai' };

/** Trace en ligne droite vers l'est, à partir d'une suite de vitesses en m/s, une par seconde. */
function straight(speeds: number[], over: Partial<Sample> = {}): Sample[] {
  let x = 2.35;
  return speeds.map((v, i) => {
    x += v / 73_200;
    return { t: 1_000_000 + i * 1000, lon: x, lat: 48.86, v, acc: 5, h: 90, ...over };
  });
}
const cruise = (v: number, n: number) => Array.from({ length: n }, () => v);
const ramp = (from: number, to: number, by: number) => {
  const out = [];
  for (let v = from; by > 0 ? v < to : v > to; v += by) out.push(v);
  return out;
};

/** Conduit un style sur de vraies rues, et rend le résumé de chaque trajet. */
function drive(style: keyof typeof STYLES, km: number, seed = 3): Drive[] {
  const random = dice(seed);
  const out: Drive[] = [];
  let done = 0;
  while (done < km * 1000) {
    const { line } = network.between(Math.floor(random() * network.size), Math.floor(random() * network.size));
    if (line.length < 8) continue;
    const limits = line.slice(1).map((p, i) => (network.kind(line[i], p) === 2 ? FIFTY : THIRTY));
    const pilot = new Pilot(line, limits, STYLES[style], random);
    const r = blank();
    for (let s = 0; !pilot.over && s < 7200; s++) {
      pilot.step();
      r.samples.push(pilot.sample(1_000_000 + s * 1000));
      r.limits.push(pilot.limit());
      r.touches += pilot.touches;
    }
    const d = analyse(r);
    if (!d) continue;
    out.push(d);
    done += d.exposure.meters;
  }
  return out;
}
const rate = (list: Drive[]): Score =>
  score(
    merge(list.map((d) => d.exposure)),
    list.flatMap((d) => d.events),
  );

test('une conduite souple marque plus qu’une conduite pressée, dans l’ordre des styles', () => {
  const values = (['calm', 'steady', 'usual', 'hurried'] as const).map((s) => rate(drive(s, 150)).value);
  assert.deepEqual(
    [...values].sort((a, b) => b - a),
    values,
    values.join(' '),
  );
  assert.ok(values[0] >= 90, `souple ${values[0]}`);
  assert.ok(values[3] <= 55, `pressée ${values[3]}`);
});

test('le score porte une fourchette, qui se resserre avec les kilomètres', () => {
  const few = rate(drive('steady', 30));
  const many = rate(drive('steady', 400));
  assert.ok(few.provisional && !many.provisional);
  assert.ok(few.high - few.low > many.high - many.low, `${few.low}-${few.high} puis ${many.low}-${many.high}`);
  assert.ok(many.low <= many.value && many.value <= many.high);
  // Une classe se prouve : trente kilomètres parfaits n'en donnent aucune.
  assert.equal(few.class, null);
  assert.ok(many.class);
});

test('un freinage fort et isolé est montré sans être compté', () => {
  const speeds = [...ramp(0, 12, 1.5), ...cruise(12, 60), 7, 2, 0, ...cruise(0, 5), ...ramp(0, 12, 1.5), ...cruise(12, 30)];
  const events = detect(clean(straight(speeds)));
  const brakes = events.filter((e) => e.kind === 'brake');
  assert.equal(brakes.length, 1);
  assert.equal(brakes[0].status, 'spared');
  assert.ok(brakes[0].peak >= 4.5);
  // Le même freinage répété dans la minute n'est plus une exception : le deuxième compte.
  const twice = [...speeds, 7, 2, 0, ...cruise(0, 4)];
  const again = detect(clean(straight(twice))).filter((e) => e.kind === 'brake');
  assert.deepEqual(
    again.map((e) => e.status),
    ['spared', 'counted'],
  );
});

test('une limitation supposée ne produit jamais d’excès, une limitation documentée si', () => {
  const steps = clean(straight([...ramp(0, 13, 1.5), ...cruise(13, 40)]));
  const assumed = steps.map((): Limit => ({ kmh: 30, sure: 'assumed', source: 'règle' }));
  assert.equal(detect(steps, assumed).filter((e) => e.kind === 'speed').length, 0);
  const documented = steps.map(() => THIRTY);
  const [fast] = detect(steps, documented).filter((e) => e.kind === 'speed');
  assert.equal(fast.limit, 30);
  assert.ok(fast.peak >= 16 && fast.peak <= 18, `${fast.peak} km/h de trop`);
  // Dans la marge de cinq km/h, rien n'est retenu.
  const near = clean(straight(cruise(9.4, 40)));
  assert.equal(
    detect(
      near,
      near.map(() => THIRTY),
    ).length,
    0,
  );
});

test('sans limitation documentée, la vitesse n’est pas notée et le reste compte sur cent', () => {
  const steps = clean(straight([...ramp(0, 13, 1.2), ...cruise(13, 300)]));
  const s = score(exposure(steps, []), detect(steps, []));
  assert.equal(s.parts.find((p) => p.id === 'speed')?.scored, false);
  assert.equal(s.value, 100);
});

test('une mesure imprécise ou un trou du GPS n’invente aucun événement', () => {
  const speeds = cruise(12, 60);
  const trace = straight(speeds);
  trace[20] = { ...trace[20], v: 2, acc: 80 };
  trace[40] = { ...trace[40], v: 30 };
  assert.equal(detect(clean(trace)).length, 0, 'pointe isolée');
  const hole = [...straight(cruise(12, 20)), ...straight(cruise(1, 20)).map((s) => ({ ...s, t: s.t + 60_000 }))];
  assert.equal(detect(clean(hole)).length, 0, 'tunnel');
});

test('un événement contesté ne pèse plus rien, un événement maintenu pèse à nouveau', () => {
  const list = drive('usual', 120);
  const all = list.flatMap((d) => d.events);
  const e = merge(list.map((d) => d.exposure));
  const before = score(e, all).value;
  const contested = score(
    e,
    all.map((x) => (x.kind === 'brake' ? { ...x, status: 'contested' as const } : x)),
  ).value;
  const kept = score(
    e,
    all.map((x) => (x.kind === 'brake' && x.status === 'counted' ? { ...x, status: 'kept' as const } : x)),
  ).value;
  assert.ok(contested > before, `${before} puis ${contested}`);
  assert.equal(kept, before);
});

test('le conseil chiffre un gain que le calcul confirme', () => {
  const s = rate(drive('usual', 300));
  assert.ok(s.advice && s.advice.gain > 0);
  assert.ok(s.next && s.next.points >= 0);
  assert.equal(
    Object.values(PARTS).reduce((t, p) => t + p.weight, 0),
    100,
  );
  assert.equal(score(NOTHING, []).provisional, true);
});

/** Rejoue une trace dans l'enregistreur, comme le ferait un téléphone. */
function replay(samples: Sample[], also: (r: Recorder, s: Sample) => void = () => undefined): Recorder {
  const r = new Recorder();
  for (const s of samples) {
    r.sample(s);
    also(r, s);
  }
  return r;
}
const braking = straight([...cruise(13, 30), ...ramp(13, 0, -4.2), ...cruise(0, 6), ...ramp(0, 12, 1.2), ...cruise(12, 30)]);

test('l’enregistreur d’un téléphone rend le même résumé que l’analyse, puis oublie la trace', () => {
  const r = replay(braking, (x, s) => x.sample({ ...s, t: s.t + 100 }));
  const got = r.finish();
  const want = analyse({ samples: braking, limits: braking.map(() => null), shakes: [], touches: 0 });
  assert.deepEqual(got, want, 'une mesure répétée ne compte qu’une fois');
  assert.equal(r.seconds, 0);
  assert.equal(r.finish(), null);
});

test('une mesure datée dans une autre unité garde l’heure du téléphone', () => {
  const now = 1_766_620_800_000;
  assert.equal(timeOf(now - 900, now), now - 900);
  // Vu dans WebKit : l'heure en millisecondes, multipliée une seconde fois par mille.
  for (const wrong of [now * 1000, Math.round(now / 1000), 0, now - 3_600_000]) assert.equal(timeOf(wrong, now), now);
});

test('le capteur confirme un freinage, que le téléphone soit posé, debout ou incliné', () => {
  const at = braking[31].t;
  // Trois positions du téléphone : la pesanteur change d'axe, la poussée horizontale reste perpendiculaire.
  const poses = [
    { up: { x: 0, y: 0, z: 9.8 }, push: { x: 0, y: -1, z: 0 } },
    { up: { x: 0, y: 9.8, z: 0 }, push: { x: 0, y: 0, z: 1 } },
    { up: { x: 0, y: 6.93, z: 6.93 }, push: { x: 0, y: Math.SQRT1_2, z: -Math.SQRT1_2 } },
  ];
  for (const { up, push } of poses) {
    const r = replay(braking, (x, s) => {
      for (let k = 0; k < 20; k++) {
        const strong = Math.abs(s.t - at) < 1500 ? 4 : 0;
        const pure = { x: push.x * strong, y: push.y * strong, z: push.z * strong };
        x.shake(s.t + k * 50, pure, { x: up.x + pure.x, y: up.y + pure.y, z: up.z + pure.z });
      }
    });
    const brake = r.finish()?.events.find((e) => e.kind === 'brake');
    assert.equal(brake?.sure, true);
  }
  // Un nid-de-poule secoue vers le haut : il ne confirme rien.
  const bump = replay(braking, (x, s) => {
    for (let k = 0; k < 20; k++) x.shake(s.t + k * 50, { x: 0, y: 0, z: 6 }, { x: 0, y: 0, z: 15.8 });
  });
  assert.equal(bump.finish()?.events.find((e) => e.kind === 'brake')?.sure, false);
});

test('la limitation n’est connue que sur le trajet prévu, et l’écran touché à l’arrêt ne compte pas', () => {
  const samples = straight(cruise(12, 60));
  const line: [number, number][] = [
    [2.35, 48.86],
    [2.355, 48.86],
    [2.37, 48.86],
  ];
  const r = new Recorder();
  r.along(line, [THIRTY, null]);
  const seen: (number | null)[] = [];
  for (const s of samples) {
    r.sample(s);
    seen.push(r.limit?.kmh ?? null);
  }
  assert.deepEqual([seen[5], seen[55]], [30, null], 'le second segment n’a pas de valeur');
  r.sample({ ...samples[0], t: samples[59].t + 1000, lat: 48.861 });
  assert.equal(r.limit, null, 'cent mètres plus au nord, c’est une autre rue');
  r.touch(samples[59].t + 1500);
  r.sample({ ...samples[0], t: samples[59].t + 2000, v: 0 });
  r.touch(samples[59].t + 2100);
  const drive = r.finish();
  assert.equal(drive?.exposure.touches, 1);
  assert.ok(
    drive?.events.some((e) => e.kind === 'speed' && e.limit === 30),
    '43 km/h dans une rue à 30',
  );
});
