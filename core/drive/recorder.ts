import type { Line } from '../domain/geo.ts';
import { Track } from '../live/track.ts';
import type { Limit } from './limits.ts';
import { analyse, blank, type Drive, type Recording } from './session.ts';
import type { Sample } from './trace.ts';

/** Au-delà de cette distance du trajet, la voiture est peut-être dans une autre rue : la limitation n'est plus connue. */
const ON_ROAD_M = 22;
/** Une conduite de plus de quatre heures sans arrêt n'existe pas : la mémoire du téléphone reste bornée. */
const MOST = 14_400;
/** Sous dix kilomètres à l'heure, toucher l'écran n'est pas compté : la voiture manœuvre ou attend. */
const ROLLING = 2.8;
/** Lissage du capteur de mouvement, en secondes : une vibration du moteur n'est pas un freinage. */
const SMOOTH_S = 0.25;

/**
 * Heure d'une mesure. Un navigateur peut la donner dans une autre unité ou figée dans le passé : toutes les durées seraient fausses.
 * L'heure de réception la remplace alors.
 */
export const timeOf = (stamp: number, now: number): number => (Math.abs(stamp - now) < 60_000 ? stamp : now);

type Vector = { x: number; y: number; z: number };
const dot = (a: Vector, b: Vector) => a.x * b.x + a.y * b.y + a.z * b.z;

/**
 * Enregistreur d'une conduite réelle. Il reçoit ce que mesure le téléphone du chauffeur, rend un résumé à l'arrivée,
 * puis oublie tout : la trace ne quitte jamais l'appareil et n'y reste pas.
 */
export class Recorder {
  private r: Recording = blank();
  private road: { track: Track; limits: (Limit | null)[] } | null = null;
  private pull = { t: 0, x: 0, y: 0, z: 0 };
  /** Vitesse et limitation du moment, pour l'écran. */
  kmh: number | null = null;
  limit: Limit | null = null;

  /** Limitations du trajet prévu, un segment à la fois. Hors de ce trajet, rien n'est supposé. */
  along(line: Line, limits: (Limit | null)[]): void {
    this.road = line.length > 1 && limits.some(Boolean) ? { track: new Track(line), limits } : null;
  }
  sample(s: Sample): void {
    const { samples, limits } = this.r;
    const last = samples[samples.length - 1];
    // Le téléphone répète parfois une mesure : elle ne compte qu'une fois.
    if (last && s.t - last.t < 400) return;
    this.limit = null;
    if (this.road) {
      const hit = this.road.track.nearest([s.lon, s.lat]);
      if (hit.offM <= ON_ROAD_M) this.limit = this.road.limits[this.road.track.segment(hit.meters)] ?? null;
    }
    this.kmh = s.v === null ? null : Math.round(s.v * 3.6);
    if (samples.length >= MOST) return;
    samples.push(s);
    limits.push(this.limit);
  }
  /**
   * Mesure du capteur de mouvement. `pure` est l'accélération sans la pesanteur, `whole` avec : leur différence donne la verticale,
   * et seule la part horizontale compte, quelle que soit la position du téléphone sur son support.
   */
  shake(t: number, pure: Vector, whole: Vector): void {
    const up = { x: whole.x - pure.x, y: whole.y - pure.y, z: whole.z - pure.z };
    const g = Math.sqrt(dot(up, up));
    if (g < 5) return;
    const along = dot(pure, up) / g;
    const flat = { x: pure.x - (along * up.x) / g, y: pure.y - (along * up.y) / g, z: pure.z - (along * up.z) / g };
    const k = this.pull.t ? Math.min(1, (t - this.pull.t) / 1000 / SMOOTH_S) : 1;
    this.pull = {
      t,
      x: this.pull.x + (flat.x - this.pull.x) * k,
      y: this.pull.y + (flat.y - this.pull.y) * k,
      z: this.pull.z + (flat.z - this.pull.z) * k,
    };
    const force = Math.sqrt(dot(this.pull, this.pull));
    if (force < 1.5) return;
    // Une valeur par seconde suffit : la plus forte.
    const { shakes } = this.r;
    const last = shakes[shakes.length - 1];
    if (last && t - last.t < 1000) last.g = Math.max(last.g, force);
    else if (shakes.length < MOST) shakes.push({ t, g: force });
  }
  touch(t: number): void {
    const last = this.r.samples[this.r.samples.length - 1];
    if (last && t - last.t < 4_000 && (last.v ?? 0) > ROLLING) this.r.touches++;
  }
  get seconds(): number {
    const { samples } = this.r;
    return samples.length ? (samples[samples.length - 1].t - samples[0].t) / 1000 : 0;
  }
  /** Résumé de la conduite, ou rien si elle est trop courte pour être jugée. La trace est effacée dans les deux cas. */
  finish(): Drive | null {
    const drive = analyse(this.r);
    this.r = blank();
    this.road = null;
    this.pull = { t: 0, x: 0, y: 0, z: 0 };
    this.kmh = null;
    this.limit = null;
    return drive;
  }
}
