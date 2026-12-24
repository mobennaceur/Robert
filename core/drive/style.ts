import type { Line } from '../domain/geo.ts';
import { Track } from '../live/track.ts';
import type { Limit } from './limits.ts';
import type { Sample } from './trace.ts';

/**
 * Conducteur de simulation. Il fait rouler une voiture seconde par seconde, avec ses démarrages, ses virages, ses feux et ses freinages,
 * puis donne ce qu'un téléphone en aurait mesuré. Le score de conduite n'est donc jamais écrit d'avance : il se calcule sur cette trace.
 */
export type Style = {
  /** Vitesse visée, en part de la limitation. */
  pace: number;
  push: number;
  brake: number;
  side: number;
  /** Freinages tardifs, par kilomètre. */
  late: number;
  /** Appuis sur l'écran, par heure de conduite. */
  touches: number;
};
export type StyleName = 'calm' | 'steady' | 'usual' | 'hurried';
export const STYLES: Record<StyleName, Style> = {
  calm: { pace: 0.95, push: 1.05, brake: 1.35, side: 1.7, late: 0.004, touches: 1 },
  steady: { pace: 0.98, push: 1.2, brake: 1.5, side: 2, late: 0.015, touches: 3 },
  usual: { pace: 1, push: 1.4, brake: 1.65, side: 2.2, late: 0.028, touches: 6 },
  hurried: { pace: 1.12, push: 2.1, brake: 2, side: 2.75, late: 0.08, touches: 14 },
};

const EVERY = 6;
/** Longueur sur laquelle la circulation garde la même allure. */
const FLOW_M = 240;
type Halt = { at: number; seconds: number };

/** Voiture en mouvement sur un tracé. */
export class Pilot {
  readonly track: Track;
  meters: number;
  v = 0;
  /** Vaut un pendant la seconde où l'écran est touché. */
  touches = 0;
  private cap: Float64Array;
  private halts: Halt[] = [];
  private waiting = 0;
  private style: Style;
  private random: () => number;
  private sudden = 0;
  private limits: (Limit | null)[];

  /** `limits[i]` est la limitation du segment i du tracé. */
  constructor(line: Line, limits: (Limit | null)[], style: Style, random: () => number, from = 0) {
    this.track = new Track(line);
    this.limits = limits;
    this.meters = from;
    this.style = style;
    this.random = random;
    this.cap = this.plan();
  }
  /** Limitation à cette distance du départ. */
  limit(m = this.meters): Limit | null {
    return this.limits[this.track.segment(m)] ?? null;
  }
  get over() {
    return this.meters >= this.track.meters - 1.5;
  }

  /** Vitesse permise tous les six mètres : limitation, circulation et virages, puis de quoi freiner avant chacun. */
  private plan(): Float64Array {
    const { track, style, random } = this;
    const n = Math.max(2, Math.ceil(track.meters / EVERY) + 1);
    const cap = new Float64Array(n);
    let flow = 1;
    for (let i = 0; i < n; i++) {
      if (i % Math.round(FLOW_M / EVERY) === 0) flow = 0.62 + random() * 0.42;
      cap[i] = Math.max(2.5, (((this.limit(i * EVERY)?.kmh ?? 30) * style.pace) / 3.6) * Math.min(1, flow));
    }
    for (let i = 1; i < n - 1; i++) {
      const [a, b, c] = [track.at((i - 1) * EVERY), track.at(i * EVERY), track.at((i + 1) * EVERY)];
      const turn = Math.abs(angle(a, b, c));
      if (turn < 0.1) continue;
      // Un carrefour se prend en arc de cercle, plus large que l'angle dessiné sur le plan.
      const v = Math.sqrt(style.side * Math.max(8, EVERY / turn));
      for (let k = Math.max(0, i - 1); k <= Math.min(n - 1, i + 1); k++) cap[k] = Math.min(cap[k], v);
    }
    for (let i = n - 2; i >= 0; i--) cap[i] = Math.min(cap[i], Math.sqrt(cap[i + 1] ** 2 + 2 * style.brake * EVERY));
    for (let m = 160 + random() * 240; m < track.meters - 60; m += 220 + random() * 380)
      if (random() < 0.5) this.halts.push({ at: m, seconds: Math.round(6 + random() * 28) });
    return cap;
  }

  /** Avance d'une seconde. */
  step(): void {
    const { style, random, track } = this;
    this.touches = this.v > 3 && random() < style.touches / 3600 ? 1 : 0;
    if (this.waiting > 0) {
      this.waiting -= 1;
      this.v = 0;
      return;
    }
    while (this.halts.length && this.halts[0].at < this.meters - 2) this.halts.shift();
    const halt = this.halts[0];
    const left = (halt?.at ?? track.meters) - this.meters;
    // Allure permise d'ici la seconde suivante, puis de quoi s'arrêter à temps.
    let want = Number.POSITIVE_INFINITY;
    for (let m = this.meters; m <= this.meters + this.v + EVERY; m += EVERY)
      want = Math.min(want, this.cap[Math.min(this.cap.length - 1, Math.floor(m / EVERY))]);
    // Freinage constant jusqu'à la ligne d'arrêt : la vitesse qui laisse, après cette seconde, juste la distance qu'il faut.
    const b = style.brake * 0.92;
    want = Math.min(want, (Math.sqrt(b * b + 8 * b * Math.max(0, left - this.v / 2)) - b) / 2);
    let hard = style.brake * 1.3;
    if (this.sudden > 0) {
      this.sudden -= 1;
      want = 0;
      hard = 4 + random() * 2.5;
    } else if (this.v > 6 && random() < (style.late * this.v) / 1000) this.sudden = 2;
    let v = want > this.v ? Math.min(want, this.v + style.push * (0.75 + random() * 0.4)) : Math.max(want, this.v - hard);
    // Au ralenti, une voiture avance encore jusqu'à la ligne d'arrêt.
    if (!this.sudden) v = Math.max(v, Math.min(0.9, Math.max(0, left)));
    this.meters = Math.min(track.meters, this.meters + (this.v + v) / 2);
    this.v = v;
    if (halt && this.meters >= halt.at - 0.9) {
      this.halts.shift();
      this.waiting = halt.seconds;
      this.v = 0;
    }
  }

  /** Ce que le GPS du téléphone aurait donné : quelques mètres de flou, une vitesse à un demi km/h près. */
  sample(t: number): Sample {
    const { random } = this;
    const [lon, lat] = this.track.at(this.meters);
    const [ax, ay] = this.track.at(Math.max(0, this.meters - 6));
    const [bx, by] = this.track.at(Math.min(this.track.meters, this.meters + 6));
    const noise = () => (random() + random() + random() - 1.5) * 2;
    return {
      t,
      lon: lon + (noise() * 1.4) / 73_200,
      lat: lat + (noise() * 1.4) / 111_320,
      v: Math.max(0, this.v + noise() * 0.07),
      acc: 6,
      h: (((Math.atan2((bx - ax) * 0.658, by - ay) * 180) / Math.PI) % 360) + 0,
    };
  }
}

function angle(a: readonly number[], b: readonly number[], c: readonly number[]) {
  const [ux, uy] = [(b[0] - a[0]) * 0.658, b[1] - a[1]];
  const [vx, vy] = [(c[0] - b[0]) * 0.658, c[1] - b[1]];
  return Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
}
