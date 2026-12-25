import { AttributionControl, LngLatBounds, Map as MapView, Marker, setWorkerUrl } from 'maplibre-gl';
import type { Line, Point } from '../../core/domain/geo.ts';
import { mapStyle } from './map-style.ts';

// La fin de l'adresse n'est lue que par MapLibre : elle lui dit que ce fichier est un script classique.
setWorkerUrl(new URL('map-worker.js#.cjs', document.baseURI).href);
/** Délai laissé au téléphone pour rendre la mémoire graphique qu'il a reprise. */
const RESTORE_MS = 4_000;
const sheet = document.createElement('link');
sheet.rel = 'stylesheet';
sheet.href = new URL('map.css', document.baseURI).href;
document.head.append(sheet);

export type MapState = { line: Line; approach: Line | null; car: Point | null; theme: 'nuit' | 'jour' };
export type MapHandle = { update(state: MapState): void; destroy(): void };

const feature = (line: Line) => ({
  type: 'Feature' as const,
  properties: {},
  geometry: { type: 'LineString' as const, coordinates: line },
});
const ramp = (colors: string[]): any => [
  'interpolate',
  ['linear'],
  ['line-progress'],
  ...colors.flatMap((c, i) => [i / (colors.length - 1), c]),
];
const WARM = ['#FFB02E', '#FE8A3C', '#FD4A8C', '#FC08C6'];
const COOL = ['#13AAF3', '#2F7BE6', '#5B3FD6'];

function dot(kind: 'depart' | 'arrivee' | 'voiture') {
  const el = document.createElement('div');
  el.className = `borne ${kind}`;
  if (kind === 'voiture')
    el.innerHTML =
      '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M3 18V13L6 6H18L21 13V18M3 13H21M3 18H21M7 18V20.5M17 18V20.5"/></svg>';
  return el;
}

const sameLine = (a: Line, b: Line) => a.length === b.length && String([a[0], a.at(-1)]) === String([b[0], b.at(-1)]);

/** Carte du trajet : ruban froid du chauffeur jusqu'au départ, ruban chaud du client jusqu'à l'arrivée. */
export function startMap(container: HTMLElement, first: MapState, onFail: () => void): MapHandle {
  let state = first;
  let loaded = false;
  let marker: Marker | null = null;
  let frame = 0;
  const map = new MapView({
    container,
    style: mapStyle(state.theme),
    center: state.line[0] ?? [2.35, 48.86],
    zoom: 11,
    attributionControl: false,
    locale: { 'Map.Title': 'Plan du trajet', 'AttributionControl.ToggleAttribution': 'Afficher les sources du plan' },
    dragRotate: false,
    pitchWithRotate: false,
    fadeDuration: 0,
    cooperativeGestures: false,
    // Au-delà de deux points par pixel, la différence ne se voit plus en roulant, mais la batterie la paie.
    pixelRatio: Math.min(devicePixelRatio, 2),
  });
  map.addControl(new AttributionControl({ compact: true }), 'bottom-left');
  map.touchZoomRotate.disableRotation();

  const bounds = () => {
    const b = new LngLatBounds();
    for (const p of [...state.line, ...(state.approach ?? [])]) b.extend(p);
    if (state.car) b.extend([state.car.lon, state.car.lat]);
    return b;
  };
  const frameAll = (animate: boolean) => {
    if (state.line.length < 2) return;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    map.fitBounds(bounds(), {
      padding: { top: 46, bottom: 46, left: 40, right: 40 },
      maxZoom: 15.5,
      duration: animate && !still ? 700 : 0,
    });
  };

  const paint = () => {
    for (const [id, line, colors] of [
      ['approche', state.approach, COOL],
      ['trajet', state.line, WARM],
    ] as const) {
      const data = feature(
        line && line.length > 1
          ? line
          : [
              [0, 0],
              [0, 0],
            ],
      );
      const source = map.getSource(id) as any;
      if (source) source.setData(data);
      else {
        map.addSource(id, { type: 'geojson', data, lineMetrics: true });
        const common = {
          type: 'line' as const,
          source: id,
          layout: { 'line-cap': 'butt' as const, 'line-join': 'round' as const },
        };
        map.addLayer({
          ...common,
          id: `${id}-bord`,
          paint: {
            'line-color': state.theme === 'jour' ? '#FFFFFF' : '#0A0D1E',
            'line-width': 13,
            'line-opacity': 0.8,
          },
        });
        map.addLayer({ ...common, id, paint: { 'line-width': 7, 'line-gradient': ramp([...colors]) } });
      }
      const show = line && line.length > 1 ? 'visible' : 'none';
      map.setLayoutProperty(id, 'visibility', show);
      map.setLayoutProperty(`${id}-bord`, 'visibility', show);
    }
  };

  const moveCar = () => {
    if (!state.car) {
      marker?.remove();
      marker = null;
      return;
    }
    const to: [number, number] = [state.car.lon, state.car.lat];
    if (!marker) {
      marker = new Marker({ element: dot('voiture') }).setLngLat(to).addTo(map);
      return;
    }
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return void marker.setLngLat(to);
    // La voiture glisse d'une position à la suivante au lieu de sauter.
    const from = marker.getLngLat();
    const began = performance.now();
    cancelAnimationFrame(frame);
    const step = () => {
      const k = Math.max(0, Math.min(1, (performance.now() - began) / 900));
      marker?.setLngLat([from.lng + (to[0] - from.lng) * k, from.lat + (to[1] - from.lat) * k]);
      if (k < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
  };

  // WebKit, le moteur de Safari, garde à l'écran l'avant-dernière image : au repos, il manquerait le trajet. Une image de plus suffit.
  let drawn = 0;
  let extra = -1;
  map.on('render', () => {
    drawn++;
  });
  map.on('idle', () => {
    if (drawn === extra) return;
    extra = drawn + 1;
    map.triggerRepaint();
  });

  let failed = false;
  map.on('error', (e) => {
    // Une tuile ou une couche manquante laisse un trou. Sans la description du fond de carte, le schéma du trajet reste affiché.
    if (loaded || failed || !('sourceId' in e) || 'tile' in e) return;
    failed = true;
    setTimeout(onFail);
  });
  // Un téléphone reprend la mémoire graphique d'une application restée derrière une autre, un guidage par exemple.
  let lost: ReturnType<typeof setTimeout> | undefined;
  map.on('webglcontextlost', () => {
    clearTimeout(lost);
    lost = setTimeout(onFail, RESTORE_MS);
  });
  map.on('webglcontextrestored', () => clearTimeout(lost));
  map.once('load', () => {
    if (failed) return;
    loaded = true;
    paint();
    if (state.line.length > 1) {
      new Marker({ element: dot('depart') }).setLngLat(state.line[0]).addTo(map);
      new Marker({ element: dot('arrivee') }).setLngLat(state.line[state.line.length - 1]).addTo(map);
    }
    moveCar();
    frameAll(false);
    container.dataset.pret = 'oui';
  });

  return {
    update(next) {
      const themed = next.theme !== state.theme;
      // Le même trajet relu n'est pas un nouveau trajet : la carte garde le cadrage choisi par la personne.
      const reframe = !sameLine(next.line, state.line) || !!next.approach !== !!state.approach;
      state = next;
      if (!loaded) return;
      if (themed) {
        map.setStyle(mapStyle(state.theme));
        map.once('styledata', paint);
      } else paint();
      moveCar();
      if (reframe) frameAll(true);
    },
    destroy() {
      clearTimeout(lost);
      cancelAnimationFrame(frame);
      delete container.dataset.pret;
      map.remove();
    },
  };
}
