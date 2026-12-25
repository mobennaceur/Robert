import { type Line, simplify } from '../../../core/domain/geo.ts';
import { Pace } from './pace.ts';
import { cut, offset, since, trace, type XY } from './path.ts';

/** Ce que le calque attend d'une carte, quelle que soit la façon dont elle est dessinée. */
export type Ground = {
  project(p: [number, number]): { x: number; y: number };
  getZoom(): number;
  getContainer(): HTMLElement;
  on(name: string, run: (e?: any) => void): unknown;
  off(name: string, run: (e?: any) => void): unknown;
};

/** Chaud : le client. Froid : le chauffeur. Union : les deux dans la même voiture. Vert : sans échappement. Alerte : quelqu'un demande de l'aide. */
export type Tone = 'chaud' | 'froid' | 'union' | 'vert' | 'alerte';
export type Ribbon = {
  id: string;
  line: Line;
  tone: Tone;
  width?: number;
  alpha?: number;
  /** Part du trajet déjà faite. */
  from?: number;
  /** Voiture qui parcourt ce ruban : il commence exactement sous elle. */
  start?: [number, number];
  /** Départ estompé : la direction est connue, la position ne l'est pas. */
  fuzzy?: boolean;
  /** Décalage latéral, en largeurs de ruban. */
  side?: number;
  still?: boolean;
};
export type Car = { id: string; at: [number, number]; ahead: [number, number]; electric: boolean; alpha?: number };
export type Head = {
  id: string;
  at: [number, number];
  ahead?: [number, number];
  letter: string;
  tone: Tone;
  size?: number;
  electric?: boolean;
};
export type Zone = { id: string; ring: [number, number][]; center: [number, number]; level: 1 | 2 | 3; count: number };
export type Dot = { id: string; at: [number, number]; kind: 'moi' | 'depart' | 'arrivee' | 'escale' | 'lieu' };
export type Picture = {
  ribbons: Ribbon[];
  cars: Car[];
  heads: Head[];
  zones: Zone[];
  dots: Dot[];
  link?: { from: XY; to: [number, number]; tone: Tone } | null;
};

export const RAMP: Record<Tone, string[]> = {
  chaud: ['#FFB02E', '#FE8A3C', '#FD4A8C', '#FC08C6'],
  froid: ['#1FC2FF', '#2F8BF5', '#5B50E6', '#8A35DE'],
  union: ['#1FB1F8', '#7A3BE8', '#E01FD0', '#FE7C4C'],
  vert: ['#C2F23A', '#3BE07A', '#12C2A0', '#12A6D8'],
  alerte: ['#FFB02E', '#FF7A3C', '#FF4358', '#E3124A'],
};
const EMPTY: Picture = { ribbons: [], cars: [], heads: [], zones: [], dots: [], link: null };
type Shown = Ribbon & { now: number; grown: number; leaving: boolean; cache: { step: number; line: Line } | null };

/**
 * Calque vivant posé sur la carte : rubans, voitures, présences. Il se redessine seul, sans refaire le fond de carte ;
 * une ville animée coûte ainsi peu de batterie.
 */
export class Overlay {
  readonly canvas = document.createElement('canvas');
  picture: () => Picture = () => EMPTY;
  night = true;
  /** Délai voulu entre deux dessins, en ms. Trente images par seconde suffisent à des voitures. */
  rhythm = () => 30;
  /** Image arrêtée, pour les captures. */
  still = false;
  private ctx = this.canvas.getContext('2d')!;
  private shown = new Map<string, Shown>();
  private ratio = Math.min(devicePixelRatio || 1, 2);
  private frame = 0;
  private last = 0;
  private pace = new Pace();
  private sprites = new Map<string, HTMLCanvasElement>();
  private calm = matchMedia('(prefers-reduced-motion: reduce)');
  private map: Ground;

  constructor(map: Ground, host: HTMLElement) {
    this.map = map;
    this.canvas.className = 'calque';
    host.append(this.canvas);
    this.follow(map);
    this.resize();
    const loop = () => {
      this.frame = requestAnimationFrame(loop);
      const t = performance.now();
      // La carte, elle, dessine à sa cadence quand on la déplace.
      const wait = this.still ? 1500 : this.calm.matches ? 480 : this.rhythm();
      if (this.pace.ready(t, wait) && !document.hidden) this.draw(t);
    };
    this.frame = requestAnimationFrame(loop);
  }
  /** Suit une autre carte, par exemple quand la carte à plat prend le relais. */
  follow(map: Ground) {
    this.map = map;
    map.on('render', () => this.map === map && this.draw(performance.now()));
    map.on('resize', () => this.map === map && this.resize());
  }
  destroy() {
    cancelAnimationFrame(this.frame);
    this.canvas.remove();
  }
  private resize() {
    const { clientWidth: w, clientHeight: h } = this.map.getContainer();
    this.canvas.width = Math.round(w * this.ratio);
    this.canvas.height = Math.round(h * this.ratio);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
  }
  private at(p: [number, number]): XY {
    const q = this.map.project(p);
    return [q.x, q.y];
  }
  private ramp(tone: Tone, a: XY, b: XY, fuzzy: boolean, alpha = 1) {
    // Quand l'arrivée est loin hors de l'écran, le dégradé se joue sur la partie visible.
    const far = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const seen = (Math.hypot(this.canvas.width, this.canvas.height) / this.ratio) * 0.9;
    const k = far > seen ? seen / far : 1;
    const g = this.ctx.createLinearGradient(a[0], a[1], a[0] + (b[0] - a[0]) * k + 0.01, a[1] + (b[1] - a[1]) * k);
    const hex = (c: string, k: number) =>
      c +
      Math.round(255 * Math.max(0, Math.min(1, k)) * alpha)
        .toString(16)
        .padStart(2, '0');
    const colors = RAMP[tone];
    colors.forEach((c, i) => {
      g.addColorStop(i / (colors.length - 1), hex(c, fuzzy && i === 0 ? 0 : 1));
    });
    if (fuzzy) g.addColorStop(0.16, hex(colors[0], 0.85));
    return g;
  }

  private draw(t: number) {
    const dt = Math.min(0.4, (t - this.last) / 1000);
    this.last = t;
    this.pace.done(t);
    const { ctx } = this;
    const p = this.picture();
    ctx.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    for (const z of p.zones) this.zone(z, t);
    this.ribbons(p.ribbons, t, dt);
    for (const c of p.cars) this.car(c);
    for (const d of p.dots) this.dot(d, t);
    if (p.link) this.link(p.link);
    for (const h of p.heads) this.head(h);
  }

  private ribbons(list: Ribbon[], t: number, dt: number) {
    const live = new Set(list.map((r) => r.id));
    for (const r of list) {
      const s = this.shown.get(r.id);
      this.shown.set(r.id, {
        ...r,
        now: s?.now ?? 0,
        grown: s?.grown ?? 0,
        leaving: false,
        cache: s && s.line === r.line ? s.cache : null,
      });
    }
    for (const [id, s] of this.shown) {
      s.leaving = !live.has(id);
      const goal = s.leaving ? 0 : (s.alpha ?? 1);
      const k = this.calm.matches || this.still ? 1 : 1 - Math.exp(-dt * 7);
      s.now += (goal - s.now) * k;
      s.grown = this.calm.matches || this.still ? 1 : Math.min(1, s.grown + dt / 0.9);
      if (s.leaving && s.now < 0.02) this.shown.delete(id);
      else this.ribbon(s, t);
    }
  }

  private ribbon(s: Shown, t: number) {
    const { ctx } = this;
    if (s.now < 0.02 || s.line.length < 2) return;
    const zoom = Math.round(this.map.getZoom() * 2) / 2;
    if (s.cache?.step !== zoom) {
      const metersPerPixel = (78_271.5 * Math.cos((s.line[0][1] * Math.PI) / 180)) / 2 ** zoom;
      s.cache = { step: zoom, line: simplify(s.line, metersPerPixel * (zoom > 15 ? 2.2 : 5)) };
    }
    const w = s.width ?? 9;
    let pts = (s.start ? since(s.cache.line, s.start, s.from) : s.cache.line).map((q) => this.at(q));
    pts = offset(pts, (s.side ?? 0) * (w + 3));
    const ease = 1 - (1 - s.grown) ** 3;
    pts = cut(pts, s.start ? 0 : (s.from ?? 0), ease);
    if (pts.length < 2) return;
    const a = pts[0];
    const b = pts[pts.length - 1];
    const path = new Path2D();
    trace(pts, 26, path);
    ctx.save();
    ctx.globalAlpha = s.now;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'butt';
    // Lueur la nuit, liseré clair le jour : le ruban se détache toujours des rues.
    if (this.night) {
      for (const [k, light] of [
        [4.6, 0.05],
        [3, 0.07],
        [1.9, 0.12],
      ] as const) {
        ctx.strokeStyle = this.ramp(s.tone, a, b, !!s.fuzzy, light);
        ctx.lineWidth = w * k;
        ctx.stroke(path);
      }
    }
    ctx.strokeStyle = this.night ? 'rgba(7,10,28,.75)' : 'rgba(255,255,255,.9)';
    ctx.lineWidth = w + 4;
    if (!s.fuzzy) ctx.stroke(path);
    ctx.strokeStyle = this.ramp(s.tone, a, b, !!s.fuzzy);
    ctx.lineWidth = w;
    ctx.stroke(path);
    // Arrivée ronde.
    ctx.fillStyle = RAMP[s.tone][3];
    ctx.beginPath();
    ctx.arc(b[0], b[1], w / 2, 0, 7);
    ctx.fill();
    if (!s.still && !this.calm.matches && s.grown >= 1) {
      const light = ctx.createLinearGradient(a[0], a[1], b[0] + 0.01, b[1]);
      light.addColorStop(0, s.fuzzy ? 'rgba(255,255,255,0)' : 'rgba(255,255,255,.75)');
      light.addColorStop(0.3, 'rgba(255,255,255,.75)');
      ctx.strokeStyle = light;
      ctx.lineWidth = w * 0.3;
      ctx.lineCap = 'round';
      ctx.setLineDash([9, 96]);
      ctx.lineDashOffset = -((t / 1000) * 58) % 105;
      ctx.stroke(path);
    }
    ctx.restore();
  }

  /** Voiture anonyme : une tête et sa traîne, tournées dans le sens de la marche. */
  private car(c: Car) {
    const [x, y] = this.at(c.at);
    if (x < -40 || y < -40 || x > this.canvas.width || y > this.canvas.height) return;
    const [ax, ay] = this.at(c.ahead);
    const { ctx } = this;
    const s = this.sprite(c.electric ? 'electrique' : 'autre');
    ctx.save();
    ctx.globalAlpha = c.alpha ?? 1;
    ctx.translate(x, y);
    ctx.rotate(Math.atan2(ay - y, ax - x));
    ctx.drawImage(s, -36, -9, 48, 18);
    ctx.restore();
  }
  private sprite(kind: 'electrique' | 'autre') {
    const key = kind + this.night;
    let s = this.sprites.get(key);
    if (s) return s;
    s = document.createElement('canvas');
    s.width = 192;
    s.height = 72;
    const g = s.getContext('2d')!;
    g.scale(4, 4);
    const color = kind === 'electrique' ? (this.night ? '#3BE07A' : '#0A9A5E') : this.night ? '#9C93FF' : '#5B4BD0';
    const tail = g.createLinearGradient(0, 0, 36, 0);
    tail.addColorStop(0, `${color}00`);
    tail.addColorStop(1, `${color}B0`);
    g.fillStyle = tail;
    g.beginPath();
    g.moveTo(0, 9);
    g.lineTo(36, 5.4);
    g.lineTo(36, 12.6);
    g.fill();
    g.fillStyle = color;
    g.beginPath();
    g.roundRect(29, 5, 14, 8, [2, 4, 4, 2]);
    g.fill();
    g.fillStyle = '#FFFFFF';
    g.beginPath();
    g.roundRect(37.5, 6.6, 3.6, 4.8, [1, 2.4, 2.4, 1]);
    g.fill();
    this.sprites.set(key, s);
    return s;
  }

  /** Personne identifiée : une initiale dans un anneau, ouvert dans le sens de la marche. */
  private head(h: Head) {
    const { ctx } = this;
    const [x, y] = this.at(h.at);
    const r = h.size ?? 19;
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = this.night ? 'rgba(7,10,28,.45)' : 'rgba(40,32,96,.16)';
    ctx.beginPath();
    ctx.arc(0, 3, r + 5, 0, 7);
    ctx.fill();
    ctx.fillStyle = this.night ? '#0B0F24' : '#FFFFFF';
    ctx.beginPath();
    ctx.arc(0, 0, r + 4, 0, 7);
    ctx.fill();
    const g = ctx.createLinearGradient(-r, -r, r, r);
    RAMP[h.tone].forEach((c, i) => {
      g.addColorStop(i / 3, c);
    });
    ctx.strokeStyle = g;
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, 7);
    ctx.stroke();
    if (h.ahead) {
      const [ax, ay] = this.at(h.ahead);
      const angle = Math.atan2(ay - y, ax - x);
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(Math.cos(angle) * r, Math.sin(angle) * r, 4.6, 0, 7);
      ctx.fill();
    }
    ctx.fillStyle = this.night ? '#FFFFFF' : '#0B0F24';
    ctx.font = `600 ${Math.round(r * 0.92)}px "Red Hat Display", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(h.letter, 0, 1);
    ctx.restore();
  }

  private dot(d: Dot, t: number) {
    const { ctx } = this;
    const [x, y] = this.at(d.at);
    ctx.save();
    ctx.translate(x, y);
    if (d.kind === 'moi') {
      const k = this.calm.matches ? 0.5 : (t / 2400) % 1;
      ctx.fillStyle = `rgba(254,140,60,${0.34 * (1 - k)})`;
      ctx.beginPath();
      ctx.arc(0, 0, 14 + 34 * k, 0, 7);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(0, 0, 11, 0, 7);
      ctx.fill();
      ctx.fillStyle = '#FE8A3C';
      ctx.beginPath();
      ctx.arc(0, 0, 7, 0, 7);
      ctx.fill();
    } else {
      const color = { depart: '#FFB02E', arrivee: '#FC08C6', escale: '#36CBFF', lieu: '#FE7C4C' }[d.kind];
      ctx.fillStyle = this.night ? '#0B0F24' : '#FFFFFF';
      ctx.strokeStyle = color;
      ctx.lineWidth = 5;
      ctx.beginPath();
      if (d.kind === 'depart') ctx.rect(-6.5, -6.5, 13, 13);
      else ctx.arc(0, 0, 7.5, 0, 7);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  /** Demande par zone. 1 : des personnes ont l'application ouverte. 2 : elles cherchent. 3 : elles ont publié une demande. */
  private zone(z: Zone, t: number) {
    const { ctx } = this;
    const ring = z.ring.map((q) => this.at(q));
    const [cx, cy] = this.at(z.center);
    const r = Math.max(...ring.map(([x, y]) => Math.hypot(x - cx, y - cy)));
    const breath = this.calm.matches ? 1 : 0.86 + 0.14 * Math.sin(t / 700 + cx);
    ctx.save();
    ctx.beginPath();
    trace([...ring, ring[0], ring[1]], 10, ctx);
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    // Plus on cherche au même endroit, plus la zone est chaude.
    const heat = [0, 0.1, Math.min(0.5, 0.2 + z.count * 0.09), 0.66][z.level] * breath;
    g.addColorStop(0, `rgba(253,74,140,${heat})`);
    g.addColorStop(1, `rgba(255,176,46,${heat * 0.35})`);
    ctx.fillStyle = z.level === 1 ? `rgba(150,157,214,${this.night ? 0.16 : 0.22})` : g;
    ctx.fill();
    if (z.level > 1) {
      ctx.strokeStyle = z.level === 3 ? '#FE8A3C' : 'rgba(254,138,60,.65)';
      ctx.lineWidth = z.level === 3 ? 2.5 : 1.5;
      ctx.stroke();
    }
    ctx.fillStyle = z.level === 1 ? (this.night ? '#B9BEEA' : '#50558A') : this.night ? '#FFFFFF' : '#1A1030';
    ctx.font = `600 ${z.level === 1 ? 13 : 16}px "Red Hat Display", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (r > 15) ctx.fillText(String(z.count), cx, cy + 1);
    ctx.restore();
  }

  /** Relie une ligne du panneau à la voiture qu'elle décrit, par un tracé à angles arrondis. */
  private link(l: NonNullable<Picture['link']>) {
    const { ctx } = this;
    const [x1, y1] = this.at(l.to);
    const [x0, y0] = l.from;
    if (y1 > y0 - 40) return;
    const mid = y0 - 22;
    const pts: XY[] = [
      [x0, y0],
      [x0, mid],
      [x1, mid],
      [x1, y1 + 22],
    ];
    const path = new Path2D();
    trace(pts, 16, path);
    ctx.save();
    ctx.lineWidth = 7;
    ctx.strokeStyle = this.night ? 'rgba(7,10,28,.7)' : 'rgba(255,255,255,.85)';
    ctx.stroke(path);
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = this.ramp(l.tone, pts[0], pts[3], false);
    ctx.stroke(path);
    ctx.restore();
  }
}
