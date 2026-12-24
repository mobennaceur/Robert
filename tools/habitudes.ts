import { readFileSync } from 'node:fs';
import { merge, score } from '../core/drive/score.ts';
import { analyse, blank } from '../core/drive/session.ts';
import { Pilot, STYLES, type StyleName } from '../core/drive/style.ts';
import { limitsOn } from '../core/live/habits.ts';
import { Network } from '../core/live/network.ts';
import { dice } from '../core/live/simulation.ts';

/**
 * Mesure cent kilomètres de chaque style de conduite avec le moteur réel : tracés de Paris, trace GPS simulée, événements comptés.
 * Le résultat se recopie dans core/live/habits.ts. Un essai vérifie que la table et le moteur disent la même chose.
 */
const file = readFileSync(new URL('../static/reseau/paris.bin', import.meta.url));
const network = new Network(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer);
export function measure(name: StyleName, km: number, seed = 5) {
  const random = dice(seed);
  const spot = () => network.point(Math.floor(random() * network.size));
  const drives = [];
  let done = 0;
  while (done < km * 1000) {
    const { line, meters } = network.route(spot(), spot());
    if (meters < 2500) continue;
    const limits = limitsOn(network, line);
    const pilot = new Pilot(line, limits, STYLES[name], random);
    const log = blank();
    let t = Date.parse('2026-12-01T10:00:00Z');
    while (!pilot.over) {
      pilot.step();
      log.samples.push(pilot.sample(t));
      log.limits.push(pilot.limit());
      log.touches += pilot.touches;
      t += 1000;
    }
    const drive = analyse(log);
    if (drive) drives.push(drive);
    done += meters;
  }
  const e = merge(drives.map((d) => d.exposure));
  const events = drives.flatMap((d) => d.events);
  const k = 100_000 / e.meters;
  const heavy = (kind: string) =>
    events.filter((x) => x.kind === kind && x.status === 'counted').reduce((s, x) => s + x.weight, 0);
  const round = (v: number, n = 1) => Math.round(v * k * n) / n;
  return {
    habit: {
      movingS: round(e.movingS),
      knownS: round(e.knownS),
      surge: round(e.surge),
      touches: round(e.touches, 10),
      trips: round(e.trips),
      brake: round(heavy('brake'), 10),
      start: round(heavy('start'), 10),
      turn: round(heavy('turn'), 10),
      speed: round(heavy('speed')),
    },
    score: score(e, events).value,
  };
}
if (process.argv[1]?.endsWith('habitudes.ts'))
  for (const name of Object.keys(STYLES) as StyleName[]) {
    const m = measure(name, Number(process.argv[2] ?? 200));
    console.log(`  ${name}: ${JSON.stringify(m.habit)}, // score ${m.score}`);
  }
