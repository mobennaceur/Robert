import type { Line } from '../domain/geo.ts';
import type { LngLat } from './grid.ts';

const M_LAT = 111_320;

/** Un tracé dont on lit la position à une distance donnée du départ, et l'inverse. */
export class Track {
  readonly line: Line;
  readonly meters: number;
  private sums: number[] = [0];
  private mLon: number;
  constructor(line: Line) {
    this.line = line;
    this.mLon = M_LAT * Math.cos((line[0][1] * Math.PI) / 180);
    for (let i = 1; i < line.length; i++) this.sums.push(this.sums[i - 1] + this.gap(line[i - 1], line[i]));
    this.meters = this.sums[line.length - 1];
  }
  private gap(a: readonly number[], b: readonly number[]) {
    return Math.hypot((b[0] - a[0]) * this.mLon, (b[1] - a[1]) * M_LAT);
  }
  /** Rang du segment qui contient cette distance. */
  segment(m: number): number {
    const { sums } = this;
    let a = 0;
    let b = sums.length - 1;
    while (b - a > 1) {
      const c = (a + b) >> 1;
      if (sums[c] <= m) a = c;
      else b = c;
    }
    return a;
  }
  at(m: number): LngLat {
    const { sums, line } = this;
    if (line.length < 2) return [line[0][0], line[0][1]];
    const d = Math.max(0, Math.min(this.meters, m));
    const a = this.segment(d);
    const b = a + 1;
    const k = sums[b] > sums[a] ? (d - sums[a]) / (sums[b] - sums[a]) : 0;
    return [line[a][0] + (line[b][0] - line[a][0]) * k, line[a][1] + (line[b][1] - line[a][1]) * k];
  }
  slice(from: number, to: number): Line {
    if (to - from < 1) return [];
    const inner = this.line.filter((_, i) => this.sums[i] > from && this.sums[i] < to);
    return [this.at(from), ...inner, this.at(to)];
  }
  /** Point du tracé le plus proche d'une position mesurée. */
  nearest(p: LngLat): { meters: number; offM: number } {
    let best = { meters: 0, offM: Infinity };
    for (let i = 1; i < this.line.length; i++) {
      const [ax, ay] = this.line[i - 1];
      const dx = (this.line[i][0] - ax) * this.mLon;
      const dy = (this.line[i][1] - ay) * M_LAT;
      const px = (p[0] - ax) * this.mLon;
      const py = (p[1] - ay) * M_LAT;
      const l2 = dx * dx + dy * dy;
      const k = l2 ? Math.max(0, Math.min(1, (px * dx + py * dy) / l2)) : 0;
      const off = Math.hypot(px - dx * k, py - dy * k);
      if (off < best.offM) best = { meters: this.sums[i - 1] + Math.sqrt(l2) * k, offM: off };
    }
    if (best.offM === Infinity) best = { meters: 0, offM: this.gap(p, this.line[0]) };
    return best;
  }
}
