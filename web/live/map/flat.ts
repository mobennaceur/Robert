import type { Network } from '../../../core/live/network.ts';
import { Pace } from './pace.ts';
import { LIGHT, SEINE, type Theme } from './style.ts';

type LngLat = [number, number];
type Pad = { top: number; bottom: number; left: number; right: number };
type View = { center: LngLat; zoom: number };
type Framed = View & { pad: Pad };
const NO_PAD: Pad = { top: 0, bottom: 0, left: 0, right: 0 };
const mercator = (lat: number) => (1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2;
const latitude = (y: number) => (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI;
const ease = (k: number) => (k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2);

/**
 * Carte à plat, sans dessin accéléré. Elle prend le relais quand le téléphone refuse ou reprend sa carte graphique :
 * les rues de la zone embarquée, les rubans et les voitures restent visibles, et la carte se déplace au doigt.
 * Elle offre la partie de l'interface de MapLibre dont ROBERT se sert.
 */
export class FlatMap {
  private host: HTMLElement;
  private canvas = document.createElement('canvas');
  private ctx = this.canvas.getContext('2d')!;
  private ratio = Math.min(devicePixelRatio || 1, 2);
  private view: View;
  private pad = NO_PAD;
  private theme: Theme;
  private streets: { line: LngLat[]; axis: boolean; box: [number, number, number, number] }[];
  private listeners = new Map<string, Set<(e?: any) => void>>();
  /** Mouvement en cours. Sa place se calcule à l'heure du téléphone, jamais au nombre d'images. */
  private move: { from: Framed; to: Framed; began: number; ms: number } | null = null;
  private frame = 0;
  private dirty = 0;
  private pace = new Pace();
  private eye: ResizeObserver;

  constructor(host: HTMLElement, network: Network | null, theme: Theme, view: View) {
    this.host = host;
    this.view = { ...view };
    this.theme = theme;
    this.canvas.className = 'plan';
    host.append(this.canvas);
    this.streets = (network?.streets() ?? []).map((s) => {
      const x = s.line.map((p) => p[0]);
      const y = s.line.map((p) => p[1]);
      return { ...s, box: [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)] };
    });
    this.eye = new ResizeObserver(() => {
      this.fit();
      this.emit('resize');
    });
    this.eye.observe(host);
    this.fit();
    this.gestures();
    setTimeout(() => this.emit('load'));
  }

  on(name: string, run: (e?: any) => void) {
    const set = this.listeners.get(name) ?? new Set();
    set.add(run);
    this.listeners.set(name, set);
    return this;
  }
  off(name: string, run: (e?: any) => void) {
    this.listeners.get(name)?.delete(run);
    return this;
  }
  once(name: string, run: (e?: any) => void) {
    const wrap = () => {
      this.off(name, wrap);
      run();
    };
    return this.on(name, wrap);
  }
  private emit(name: string) {
    for (const run of [...(this.listeners.get(name) ?? [])]) run();
  }

  getContainer = () => this.host;
  getZoom = () => this.view.zoom;
  getBearing = () => 0;
  getPitch = () => 0;
  getCenter = () => ({ lng: this.view.center[0], lat: this.view.center[1] });
  setPadding(p: Pad) {
    this.pad = { ...p };
  }
  setStyle() {
    this.triggerRepaint();
  }
  setTheme(theme: Theme) {
    this.theme = theme;
    this.triggerRepaint();
  }
  remove() {
    cancelAnimationFrame(this.frame);
    cancelAnimationFrame(this.dirty);
    this.eye.disconnect();
    this.canvas.remove();
  }

  private get scale() {
    return 512 * 2 ** this.view.zoom;
  }
  private get middle(): [number, number] {
    return [
      (this.host.clientWidth + this.pad.left - this.pad.right) / 2,
      (this.host.clientHeight + this.pad.top - this.pad.bottom) / 2,
    ];
  }
  project(p: LngLat | { lng: number; lat: number }) {
    const [lon, lat] = Array.isArray(p) ? p : [p.lng, p.lat];
    const [cx, cy] = this.middle;
    return {
      x: cx + ((lon - this.view.center[0]) / 360) * this.scale,
      y: cy + (mercator(lat) - mercator(this.view.center[1])) * this.scale,
    };
  }
  unproject([x, y]: [number, number]) {
    const [cx, cy] = this.middle;
    return {
      lng: this.view.center[0] + ((x - cx) / this.scale) * 360,
      lat: latitude(mercator(this.view.center[1]) + (y - cy) / this.scale),
    };
  }

  box(): [number, number, number, number] {
    const a = this.unproject([0, this.host.clientHeight]);
    const b = this.unproject([this.host.clientWidth, 0]);
    return [a.lng, a.lat, b.lng, b.lat];
  }

  /** Place la vue là où le mouvement en cours en est à cet instant, même si le téléphone a sauté des images. */
  private advance() {
    if (!this.move) return;
    const { from, to, began, ms } = this.move;
    const k = ms ? ease(Math.max(0, Math.min(1, (performance.now() - began) / ms))) : 1;
    const mix = (a: number, b: number) => a + (b - a) * k;
    this.view = {
      center: [mix(from.center[0], to.center[0]), mix(from.center[1], to.center[1])],
      zoom: mix(from.zoom, to.zoom),
    };
    this.pad = {
      top: mix(from.pad.top, to.pad.top),
      bottom: mix(from.pad.bottom, to.pad.bottom),
      left: mix(from.pad.left, to.pad.left),
      right: mix(from.pad.right, to.pad.right),
    };
    if (k === 1) this.move = null;
  }
  easeTo(o: { center?: LngLat; zoom?: number; padding?: Pad; duration?: number }) {
    // Un mouvement interrompu repart de sa vraie place : suivre une voiture chaque seconde ne prend jamais de retard.
    this.advance();
    const from = { ...this.view, pad: this.pad };
    const to = { center: o.center ?? from.center, zoom: o.zoom ?? from.zoom, pad: o.padding ?? this.pad };
    this.move = { from, to, began: performance.now(), ms: o.duration ?? 800 };
    cancelAnimationFrame(this.frame);
    const step = () => {
      const now = performance.now();
      const { move } = this;
      // La dernière place est toujours peinte. Entre les deux, la carte n'avance qu'au rythme tenu par le téléphone.
      if (!move || now - move.began >= move.ms || this.pace.ready(now)) {
        this.advance();
        this.paint();
        this.pace.done(now);
      }
      if (this.move) this.frame = requestAnimationFrame(step);
      else this.emit('moveend');
    };
    step();
    return this;
  }
  jumpTo(o: { center?: LngLat; zoom?: number; padding?: Pad }) {
    return this.easeTo({ ...o, duration: 0 });
  }
  /** `box` : les quatre bords, dans l'ordre ouest, sud, est, nord. */
  frameBox(box: [number, number, number, number], padding: Pad, maxZoom: number, duration: number) {
    const w = Math.max(40, this.host.clientWidth - padding.left - padding.right);
    const h = Math.max(40, this.host.clientHeight - padding.top - padding.bottom);
    const dx = Math.max(1e-6, (box[2] - box[0]) / 360);
    const dy = Math.max(1e-6, mercator(box[1]) - mercator(box[3]));
    const zoom = Math.min(maxZoom, Math.log2(Math.min(w / dx, h / dy) / 512));
    const center: LngLat = [(box[0] + box[2]) / 2, latitude((mercator(box[1]) + mercator(box[3])) / 2)];
    return this.easeTo({ center, zoom, padding, duration });
  }

  private gestures() {
    const { host } = this;
    host.style.touchAction = 'none';
    const fingers = new Map<number, [number, number]>();
    let spread = 0;
    const local = (e: PointerEvent): [number, number] => {
      const b = host.getBoundingClientRect();
      return [e.clientX - b.left, e.clientY - b.top];
    };
    const zoomAt = (at: [number, number], by: number) => {
      const before = this.unproject(at);
      this.view.zoom = Math.max(4, Math.min(19, this.view.zoom + by));
      const after = this.unproject(at);
      this.view.center = [this.view.center[0] + before.lng - after.lng, this.view.center[1] + before.lat - after.lat];
    };
    host.addEventListener('pointerdown', (e) => {
      cancelAnimationFrame(this.frame);
      this.advance();
      this.move = null;
      fingers.set(e.pointerId, local(e));
      spread = 0;
      this.emit('dragstart');
    });
    host.addEventListener('pointermove', (e) => {
      const before = fingers.get(e.pointerId);
      if (!before) return;
      const at = local(e);
      fingers.set(e.pointerId, at);
      if (fingers.size === 1) {
        const a = this.unproject(before);
        const b = this.unproject(at);
        this.view.center = [this.view.center[0] + a.lng - b.lng, this.view.center[1] + a.lat - b.lat];
      } else {
        const [p, q] = [...fingers.values()];
        const now = Math.hypot(p[0] - q[0], p[1] - q[1]);
        if (spread) zoomAt([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], Math.log2(now / spread));
        spread = now;
      }
      this.triggerRepaint();
    });
    const up = (e: PointerEvent) => {
      fingers.delete(e.pointerId);
      spread = 0;
    };
    host.addEventListener('pointerup', up);
    host.addEventListener('pointercancel', up);
    host.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const b = host.getBoundingClientRect();
        zoomAt([e.clientX - b.left, e.clientY - b.top], -e.deltaY / 400);
        this.triggerRepaint();
      },
      { passive: false },
    );
  }

  private fit() {
    this.canvas.width = Math.round(this.host.clientWidth * this.ratio);
    this.canvas.height = Math.round(this.host.clientHeight * this.ratio);
    this.triggerRepaint();
  }
  triggerRepaint() {
    if (this.dirty) return;
    this.dirty = requestAnimationFrame(() => this.paint());
  }
  private paint() {
    this.dirty = 0;
    const { ctx, view } = this;
    const c = LIGHT[this.theme];
    const w = this.host.clientWidth;
    const h = this.host.clientHeight;
    ctx.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
    // Le sol est la couleur de fond de l'élément. Peint ici, il virait au noir sur iPhone quand le système reprenait la mémoire graphique.
    ctx.clearRect(0, 0, w, h);
    const a = this.unproject([-20, h + 20]);
    const b = this.unproject([w + 20, -20]);
    const path = (line: readonly (readonly number[])[]) => {
      line.forEach((p, i) => {
        const q = this.project(p as LngLat);
        if (i) ctx.lineTo(q.x, q.y);
        else ctx.moveTo(q.x, q.y);
      });
    };
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = c.water;
    ctx.lineWidth = Math.max(4, 6 * 1.95 ** (view.zoom - 11));
    ctx.beginPath();
    path(SEINE);
    ctx.stroke();
    for (const axis of [false, true]) {
      if (!axis && view.zoom < 11.2) continue;
      ctx.strokeStyle = axis ? c.major : c.minor;
      ctx.lineWidth = axis ? Math.max(1, 1.3 * 1.55 ** (view.zoom - 11)) : Math.max(0.6, 0.55 * 1.62 ** (view.zoom - 11));
      ctx.beginPath();
      for (const s of this.streets)
        if (s.axis === axis && s.box[2] > a.lng && s.box[0] < b.lng && s.box[3] > a.lat && s.box[1] < b.lat) path(s.line);
      ctx.stroke();
    }
    this.emit('render');
  }
}
