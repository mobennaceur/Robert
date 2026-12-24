import type { LngLat } from '../live/grid.ts';

/** Mesure du téléphone, une fois par seconde : position, vitesse Doppler du GPS, précision annoncée et cap. */
export type Sample = { t: number; lon: number; lat: number; v: number | null; acc: number; h: number | null };
/** Accélération horizontale vue par le capteur du téléphone, pesanteur retirée, en m/s². Elle confirme, elle ne décide pas. */
export type Shake = { t: number; g: number };

/** Mouvement calculé entre deux mesures valables. */
export type Step = {
  t: number;
  dt: number;
  at: LngLat;
  /** Mètres parcourus, vitesse en m/s, accélération et accélération latérale en m/s². */
  m: number;
  v: number;
  a: number;
  side: number;
};

const M_LAT = 111_320;
const LIMITS = { accuracyM: 30, gapS: 3.2, turnFrom: 4 };

const median = (a: number, b: number, c: number) => Math.max(Math.min(a, b), Math.min(Math.max(a, b), c));

/**
 * Nettoie une trace : une mesure imprécise est écartée, un trou coupe le calcul au lieu d'inventer une accélération,
 * et une pointe isolée du GPS est effacée par une médiane sur trois mesures.
 */
export function clean(samples: Sample[]): Step[] {
  const good = samples.filter((s) => s.acc <= LIMITS.accuracyM).sort((a, b) => a.t - b.t);
  const speeds = good.map((s, i) => {
    if (s.v !== null) return Math.max(0, s.v);
    const p = good[i - 1];
    return p ? gap(p, s) / Math.max(0.5, (s.t - p.t) / 1000) : 0;
  });
  const smooth = speeds.map((v, i) => (i && i < speeds.length - 1 ? median(speeds[i - 1], v, speeds[i + 1]) : v));
  const out: Step[] = [];
  for (let i = 1; i < good.length; i++) {
    const [p, s] = [good[i - 1], good[i]];
    const dt = (s.t - p.t) / 1000;
    if (dt < 0.4 || dt > LIMITS.gapS) continue;
    const v = smooth[i];
    const before = smooth[i - 1];
    let side = 0;
    if (s.h !== null && p.h !== null && v > LIMITS.turnFrom && before > LIMITS.turnFrom) {
      const turn = ((s.h - p.h + 540) % 360) - 180;
      side = Math.abs(((v + before) / 2) * ((turn * Math.PI) / 180 / dt));
    }
    out.push({ t: s.t, dt, at: [s.lon, s.lat], m: ((v + before) / 2) * dt, v, a: (v - before) / dt, side });
  }
  return out;
}

const gap = (a: { lon: number; lat: number }, b: { lon: number; lat: number }) =>
  Math.hypot((b.lon - a.lon) * M_LAT * Math.cos((a.lat * Math.PI) / 180), (b.lat - a.lat) * M_LAT);
