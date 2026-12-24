import { AttributionControl, Map as MapView, setWorkerUrl } from 'maplibre-gl';
import type { Network } from '../../../core/live/network.ts';
import { FlatMap } from './flat.ts';
import { type Ground, Overlay } from './overlay.ts';
import { cityStyle, type Theme } from './style.ts';

setWorkerUrl(new URL('map-worker.js#.cjs', document.baseURI).href);

export type Room = { top?: number; bottom?: number; left?: number; right?: number };
export type Angle = { pitch?: number; bearing?: number; maxZoom?: number; ms?: number };
const steady = (k: number) => k;
type Start = { theme: Theme; network: Network | null; center: [number, number]; zoom: number; pitch?: number; bearing?: number };
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** La carte de ROBERT : un fond, un calque vivant et une caméra. */
export class City {
  readonly overlay: Overlay;
  readonly ready: Promise<void>;
  /** Carte en relief, absente quand le téléphone refuse le dessin accéléré. */
  private deep: MapView | null = null;
  private flat: FlatMap | null = null;
  private ground = document.createElement('div');
  private host: HTMLElement;
  private network: Network | null;
  private online = true;
  private theme: Theme;
  private watchers = new Set<() => void>();

  constructor(host: HTMLElement, start: Start) {
    this.host = host;
    this.network = start.network;
    this.theme = start.theme;
    this.ground.className = 'sol';
    host.append(this.ground);
    let done = () => {};
    this.ready = new Promise((ok) => {
      done = ok;
    });
    try {
      this.deep = this.open(start, done);
    } catch {
      this.flatten(start);
      done();
    }
    this.overlay = new Overlay(this.map, host);
    this.overlay.night = this.theme === 'nuit';
    this.map.on('render', this.moved);
  }

  get map(): Ground {
    return (this.deep ?? this.flat) as unknown as Ground;
  }
  get zoom() {
    return this.map.getZoom();
  }
  /** Prévient quand la carte a bougé : les étiquettes suivent leur lieu. */
  onMove(run: () => void) {
    this.watchers.add(run);
    return () => {
      this.watchers.delete(run);
    };
  }
  private moved = () => {
    for (const run of this.watchers) run();
  };
  project(p: [number, number]) {
    return this.map.project(p);
  }

  /** Rectangle visible : ouest, sud, est, nord. */
  box(): [number, number, number, number] {
    if (this.flat) return this.flat.box();
    const b = (this.deep as MapView).getBounds();
    return [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()];
  }
  /** Coordonnées d'un point de l'écran, pour choisir un lieu du doigt. */
  unproject([x, y]: [number, number]): [number, number] {
    if (this.flat) {
      const p = this.flat.unproject([x, y]);
      return [p.lng, p.lat];
    }
    const p = (this.deep as MapView).unproject([x, y]);
    return [p.lng, p.lat];
  }

  private open(start: Start, done: () => void) {
    const { ground } = this;
    const map = new MapView({
      container: ground,
      style: cityStyle(this.theme, this.network, this.online),
      center: start.center,
      zoom: start.zoom,
      pitch: start.pitch ?? 0,
      bearing: start.bearing ?? 0,
      maxPitch: 70,
      attributionControl: false,
      fadeDuration: 120,
      pixelRatio: Math.min(devicePixelRatio, 2),
      locale: { 'Map.Title': 'Carte de la ville', 'AttributionControl.ToggleAttribution': 'Sources de la carte' },
    });
    map.addControl(new AttributionControl({ compact: true }), 'top-left');
    // Les sources restent à un geste, sans couvrir la carte.
    const fold = () => ground.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show');
    map.once('styledata', fold);
    map.once('idle', fold);
    map.once('load', done);
    let tiles = 0;
    map.on('data', (e: any) => {
      if (e.sourceId !== 'base' || e.tile?.state !== 'loaded') return;
      tiles++;
      // Origine du fond, lue par les essais : tuiles en ligne, rues embarquées ou plan sans relief.
      this.host.dataset.fond = 'tuiles';
    });
    // Aucune tuile reçue : le réseau embarqué dessine la ville à la place.
    map.on('error', () => {
      if (!this.online || tiles) return;
      this.online = false;
      this.host.dataset.fond = 'rues';
      map.setStyle(cityStyle(this.theme, this.network, false));
    });
    // Le téléphone reprend sa carte graphique, souvent au retour d'une autre application : la carte à plat continue.
    map.getCanvas().addEventListener('webglcontextlost', () => {
      const c = map.getCenter();
      const view = { ...start, center: [c.lng, c.lat] as [number, number], zoom: map.getZoom() };
      this.deep = null;
      map.remove();
      this.flatten(view);
      this.overlay.follow(this.map);
      this.map.on('render', this.moved);
      done();
    });
    let drawn = 0;
    let extra = -1;
    map.on('render', () => {
      drawn++;
    });
    // WebKit garde à l'écran l'avant-dernière image : une image de plus, au repos, montre la dernière.
    map.on('idle', () => {
      if (drawn === extra) return;
      extra = drawn + 1;
      map.triggerRepaint();
    });
    return map;
  }
  private flatten(view: Start) {
    this.ground.replaceChildren();
    this.host.dataset.fond = 'plan';
    this.flat = new FlatMap(this.ground, this.network, this.theme, view);
  }

  setTheme(theme: Theme) {
    if (theme === this.theme) return;
    this.theme = theme;
    this.overlay.night = theme === 'nuit';
    this.deep?.setStyle(cityStyle(theme, this.network, this.online));
    this.flat?.setTheme(theme);
  }

  /** Montre un ensemble de points en laissant la place aux panneaux. */
  frame(points: [number, number][], room: Room = {}, view: Angle = {}) {
    const lon = points.map((p) => p[0]);
    const lat = points.map((p) => p[1]);
    const box: [number, number, number, number] = [Math.min(...lon), Math.min(...lat), Math.max(...lon), Math.max(...lat)];
    const padding = { top: 90, bottom: 90, left: 44, right: 44, ...room };
    const ms = calm() ? 0 : (view.ms ?? 1100);
    const maxZoom = view.maxZoom ?? 16;
    if (this.flat) return void this.flat.frameBox(box, padding, maxZoom, ms);
    // La marge de la vue précédente s'ajouterait à celle-ci.
    this.deep?.setPadding({ top: 0, bottom: 0, left: 0, right: 0 });
    this.deep?.fitBounds(box, { padding, pitch: view.pitch ?? 0, bearing: view.bearing ?? 0, maxZoom, duration: ms });
  }
  /** `ahead` : hauteur gardée devant une voiture suivie. Une carte à plat ne tourne pas, la route peut y partir vers le bas : elle l'ignore. */
  go(
    center: [number, number],
    view: { zoom: number; pitch?: number; bearing?: number; room?: Room; ms?: number; steady?: boolean; ahead?: number },
  ) {
    const padding = { top: this.flat ? 0 : (view.ahead ?? 0), bottom: 0, left: 0, right: 0, ...view.room };
    const move = { center, zoom: view.zoom, padding, duration: calm() ? 0 : (view.ms ?? 1100) };
    this.flat?.easeTo(move);
    // Pour suivre une voiture, le mouvement garde la même allure d'un pas à l'autre.
    this.deep?.easeTo({
      ...move,
      pitch: view.pitch ?? 0,
      bearing: view.bearing ?? 0,
      ...(view.steady ? { easing: steady } : {}),
    });
  }
  destroy() {
    this.overlay.destroy();
    this.deep?.remove();
    this.flat?.remove();
  }
}
