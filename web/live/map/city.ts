import { AttributionControl, LngLatBounds, Map as MapView, setWorkerUrl } from 'maplibre-gl';
import type { Network } from '../../../core/live/network.ts';
import { Overlay } from './overlay.ts';
import { cityStyle, type Theme } from './style.ts';

setWorkerUrl(new URL('map-worker.js#.cjs', document.baseURI).href);

export type Room = { top?: number; bottom?: number; left?: number; right?: number };

/** La carte de ROBERT : un fond, un calque vivant et une caméra. */
export class City {
  readonly map: MapView;
  readonly overlay: Overlay;
  readonly ready: Promise<void>;
  private network: Network | null;
  private online = true;
  private theme: Theme;

  constructor(
    host: HTMLElement,
    options: { theme: Theme; network: Network | null; center: [number, number]; zoom: number; pitch?: number; bearing?: number },
  ) {
    this.network = options.network;
    this.theme = options.theme;
    const ground = document.createElement('div');
    ground.className = 'sol';
    host.append(ground);
    this.map = new MapView({
      container: ground,
      style: cityStyle(this.theme, this.network, this.online),
      center: options.center,
      zoom: options.zoom,
      pitch: options.pitch ?? 0,
      bearing: options.bearing ?? 0,
      maxPitch: 70,
      attributionControl: false,
      fadeDuration: 120,
      pixelRatio: Math.min(devicePixelRatio, 2),
      locale: { 'Map.Title': 'Carte de la ville', 'AttributionControl.ToggleAttribution': 'Sources de la carte' },
    });
    this.map.addControl(new AttributionControl({ compact: true }), 'top-left');
    // Les sources restent à un geste, sans couvrir la carte.
    const fold = () => ground.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show');
    this.map.once('styledata', fold);
    this.map.once('idle', fold);
    this.overlay = new Overlay(this.map, host);
    this.overlay.night = this.theme === 'nuit';
    this.ready = new Promise((done) => {
      this.map.once('load', () => done());
      let tiles = 0;
      this.map.on('data', (e: any) => {
        if (e.sourceId === 'base' && e.tile?.state === 'loaded') tiles++;
      });
      // Aucune tuile reçue : le réseau embarqué dessine la ville à la place.
      this.map.on('error', () => {
        if (this.online && !tiles) this.fallback();
      });
    });
    let drawn = 0;
    let extra = -1;
    this.map.on('render', () => {
      drawn++;
    });
    // WebKit garde à l'écran l'avant-dernière image : une image de plus, au repos, montre la dernière.
    this.map.on('idle', () => {
      if (drawn === extra) return;
      extra = drawn + 1;
      this.map.triggerRepaint();
    });
  }
  private fallback() {
    this.online = false;
    this.map.setStyle(cityStyle(this.theme, this.network, false));
  }
  setTheme(theme: Theme) {
    if (theme === this.theme) return;
    this.theme = theme;
    this.overlay.night = theme === 'nuit';
    this.map.setStyle(cityStyle(theme, this.network, this.online));
  }
  /** Montre un ensemble de points en laissant la place aux panneaux. */
  frame(
    points: [number, number][],
    room: Room = {},
    view: { pitch?: number; bearing?: number; maxZoom?: number; ms?: number } = {},
  ) {
    const box = new LngLatBounds();
    for (const p of points) box.extend(p);
    // La marge de la vue précédente s'ajouterait à celle-ci.
    this.map.setPadding({ top: 0, bottom: 0, left: 0, right: 0 });
    this.map.fitBounds(box, {
      padding: { top: 90, bottom: 90, left: 44, right: 44, ...room },
      pitch: view.pitch ?? 0,
      bearing: view.bearing ?? 0,
      maxZoom: view.maxZoom ?? 16,
      duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : (view.ms ?? 1100),
    });
  }
  go(center: [number, number], view: { zoom: number; pitch?: number; bearing?: number; room?: Room; ms?: number }) {
    this.map.easeTo({
      center,
      zoom: view.zoom,
      pitch: view.pitch ?? 0,
      bearing: view.bearing ?? 0,
      padding: { top: 0, bottom: 0, left: 0, right: 0, ...view.room },
      duration: view.ms ?? 1100,
    });
  }
  destroy() {
    this.overlay.destroy();
    this.map.remove();
  }
}
