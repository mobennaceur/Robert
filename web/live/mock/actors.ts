import type { Line } from '../../../core/domain/geo.ts';
import type { Network, Path } from '../../../core/live/network.ts';
import type { Car, Zone } from '../map/overlay.ts';

type P = [number, number];
const M_LAT = 111_320;
const M_LON = M_LAT * Math.cos((48.86 * Math.PI) / 180);

/** Tirage reproductible : la même ville à chaque ouverture. */
export function dice(seed: number) {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Un trajet dont on lit la position à une distance donnée du départ. */
export class Track {
  readonly line: Line;
  readonly meters: number;
  private sums: number[] = [0];
  constructor(line: Line) {
    this.line = line;
    for (let i = 1; i < line.length; i++)
      this.sums.push(this.sums[i - 1] + Math.hypot((line[i][0] - line[i - 1][0]) * M_LON, (line[i][1] - line[i - 1][1]) * M_LAT));
    this.meters = this.sums[line.length - 1];
  }
  at(m: number): P {
    const { sums, line } = this;
    const d = Math.max(0, Math.min(this.meters, m));
    let a = 0;
    let b = sums.length - 1;
    while (b - a > 1) {
      const c = (a + b) >> 1;
      if (sums[c] <= d) a = c;
      else b = c;
    }
    const k = sums[b] > sums[a] ? (d - sums[a]) / (sums[b] - sums[a]) : 0;
    return [line[a][0] + (line[b][0] - line[a][0]) * k, line[a][1] + (line[b][1] - line[a][1]) * k];
  }
}

/** Circulation de fond : des voitures anonymes qui enchaînent les trajets. */
export class Traffic {
  private cars: { track: Track; start: number; speed: number; electric: boolean; id: string }[] = [];
  private random: () => number;
  private network: Network;
  private rate: number;
  constructor(network: Network, count: number, rate: number, seed = 11) {
    this.network = network;
    this.rate = rate;
    this.random = dice(seed);
    for (let i = 0; i < count; i++) {
      const track = this.trip();
      this.cars.push({
        track,
        start: -this.random() * track.meters,
        speed: 5 + this.random() * 4,
        electric: this.random() < 0.45,
        id: `v${i}`,
      });
    }
  }
  private trip() {
    const pick = () => Math.floor(this.random() * this.network.size);
    for (;;) {
      const path = this.network.between(pick(), pick());
      if (path.meters > 2500) return new Track(path.line);
    }
  }
  at(seconds: number): Car[] {
    return this.cars.map((c) => {
      let m = -c.start + seconds * c.speed * this.rate;
      if (m > c.track.meters) {
        c.track = this.trip();
        c.start = seconds * c.speed * this.rate;
        m = 0;
      }
      return { id: c.id, at: c.track.at(m), ahead: c.track.at(m + 30), electric: c.electric };
    });
  }
}

export const track = (p: Path) => new Track(p.line);

/** Alvéole de demande : assez grande pour ne désigner personne. */
export function cell(center: P, radiusM: number): P[] {
  return Array.from({ length: 6 }, (_, i) => {
    const a = (Math.PI / 3) * i + Math.PI / 6;
    return [center[0] + (Math.cos(a) * radiusM) / M_LON, center[1] + (Math.sin(a) * radiusM) / M_LAT];
  });
}
export function hive(origin: P, radiusM: number, cells: [q: number, r: number, level: 1 | 2 | 3, count: number][]): Zone[] {
  return cells.map(([q, r, level, count]) => {
    const center: P = [origin[0] + (radiusM * Math.sqrt(3) * (q + r / 2)) / M_LON, origin[1] + (radiusM * 1.5 * r) / M_LAT];
    return { id: `${q},${r}`, ring: cell(center, radiusM * 0.95), center, level, count };
  });
}
