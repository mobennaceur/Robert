import type { StyleSpecification } from 'maplibre-gl';
import type { Network } from '../../../core/live/network.ts';

const TILES = 'https://tiles.openfreemap.org';
export type Theme = 'nuit' | 'jour';

/** Deux lumières pour la même ville. La nuit suit l'image de référence, le jour garde les rubans au premier plan sous le soleil. */
export const LIGHT = {
  nuit: {
    land: '#0B0F24',
    water: '#0C2A63',
    green: '#0D2431',
    built: '#0E132B',
    wall: '#1A2049',
    roof: '#242B5C',
    minor: '#1B2147',
    middle: '#262E5E',
    major: '#333D7A',
    highway: '#3D488C',
    rail: '#1A1F42',
    street: '#8A91C2',
    place: '#D3D6EA',
    halo: '#0B0F24',
    river: '#4F7FD0',
  },
  jour: {
    land: '#EBEAF6',
    water: '#A9CFF8',
    green: '#CBE8D8',
    built: '#E4E2F2',
    wall: '#D2CFE8',
    roof: '#DEDBF0',
    minor: '#FBFAFF',
    middle: '#FFFFFF',
    major: '#FFFFFF',
    highway: '#FFFFFF',
    rail: '#CFCBE4',
    street: '#6A6E98',
    place: '#23274B',
    halo: '#F3F2FA',
    river: '#3C6DB4',
  },
} as const;

const FONT = 'Figtree';

/** Fond de carte de ROBERT, dessiné sur les données ouvertes d'OpenStreetMap servies par OpenFreeMap. */
export function cityStyle(theme: Theme, network: Network | null, online: boolean): StyleSpecification {
  const c = LIGHT[theme];
  const layers: any[] = [{ id: 'land', type: 'background', paint: { 'background-color': c.land } }];
  const sources: any = {};
  const road = (id: string, classes: string[], color: string, w: [number, number, number, number], minzoom = 0) => ({
    id,
    type: 'line',
    source: 'base',
    'source-layer': 'transportation',
    minzoom,
    filter: ['match', ['get', 'class'], classes, true, false],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-color': color,
      'line-width': ['interpolate', ['exponential', 1.6], ['zoom'], 9, w[0], 13, w[1], 16, w[2], 19, w[3]],
    },
  });
  const fill = (id: string, layer: string, color: string, filter?: any, minzoom = 0) => ({
    id,
    type: 'fill',
    source: 'base',
    'source-layer': layer,
    minzoom,
    ...(filter ? { filter } : {}),
    paint: { 'fill-color': color },
  });
  if (online) {
    sources.base = {
      type: 'vector',
      url: `${TILES}/planet`,
      attribution:
        '<a href="https://openfreemap.org">OpenFreeMap</a> © <a href="https://www.openmaptiles.org/">OpenMapTiles</a> <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    };
    const name = ['coalesce', ['get', 'name:fr'], ['get', 'name:latin'], ['get', 'name']];
    const text = (color: string, width = 1.6) => ({ 'text-color': color, 'text-halo-color': c.halo, 'text-halo-width': width });
    layers.push(
      fill('built', 'landuse', c.built, [
        'match',
        ['get', 'class'],
        ['residential', 'suburb', 'neighbourhood', 'commercial', 'industrial', 'retail'],
        true,
        false,
      ]),
      fill('green', 'landcover', c.green, ['match', ['get', 'class'], ['wood', 'grass'], true, false]),
      fill('park', 'park', c.green),
      fill('water', 'water', c.water),
      road('rail', ['rail', 'transit'], c.rail, [0.3, 0.9, 2.4, 6], 11),
      road('minor', ['minor', 'service', 'track'], c.minor, [0.1, 1.1, 5.5, 26], 12.2),
      road('middle', ['secondary', 'tertiary'], c.middle, [0.3, 1.9, 8.5, 38], 9),
      road('major', ['primary', 'trunk'], c.major, [0.6, 2.7, 11, 48]),
      road('highway', ['motorway'], c.highway, [0.9, 3.4, 13, 54]),
      {
        id: 'building',
        type: 'fill-extrusion',
        source: 'base',
        'source-layer': 'building',
        minzoom: 13.4,
        filter: ['!=', ['get', 'hide_3d'], true],
        paint: {
          'fill-extrusion-color': ['interpolate', ['linear'], ['coalesce', ['get', 'render_height'], 12], 0, c.wall, 60, c.roof],
          'fill-extrusion-height': [
            'interpolate',
            ['linear'],
            ['zoom'],
            13.4,
            0,
            14.6,
            ['coalesce', ['get', 'render_height'], 12],
          ],
          'fill-extrusion-base': [
            'interpolate',
            ['linear'],
            ['zoom'],
            13.4,
            0,
            14.6,
            ['coalesce', ['get', 'render_min_height'], 0],
          ],
          'fill-extrusion-opacity': theme === 'nuit' ? 0.92 : 0.85,
          'fill-extrusion-vertical-gradient': true,
        },
      },
      {
        id: 'river-name',
        type: 'symbol',
        source: 'base',
        'source-layer': 'waterway',
        minzoom: 12,
        layout: {
          'symbol-placement': 'line',
          'text-field': name,
          'text-font': [FONT],
          'text-size': 13,
          'text-letter-spacing': 0.12,
        },
        paint: text(c.river, 0),
      },
      {
        id: 'street-name',
        type: 'symbol',
        source: 'base',
        'source-layer': 'transportation_name',
        minzoom: 14.2,
        layout: {
          'symbol-placement': 'line',
          'text-field': name,
          'text-font': [FONT],
          'text-size': ['interpolate', ['linear'], ['zoom'], 14, 11, 18, 15],
        },
        paint: text(c.street),
      },
      {
        id: 'quarter-name',
        type: 'symbol',
        source: 'base',
        'source-layer': 'place',
        minzoom: 11.6,
        maxzoom: 15,
        filter: ['match', ['get', 'class'], ['suburb', 'quarter', 'neighbourhood'], true, false],
        layout: {
          'text-field': name,
          'text-font': [FONT],
          'text-size': ['interpolate', ['linear'], ['zoom'], 11, 11, 15, 15],
          'text-max-width': 7,
        },
        paint: text(c.street),
      },
      {
        id: 'city-name',
        type: 'symbol',
        source: 'base',
        'source-layer': 'place',
        maxzoom: 13.5,
        filter: ['match', ['get', 'class'], ['city', 'town', 'village'], true, false],
        layout: { 'text-field': name, 'text-font': [FONT], 'text-size': ['match', ['get', 'class'], 'city', 17, 13] },
        paint: text(c.place),
      },
    );
  } else if (network) {
    // Sans réseau : les rues embarquées de la zone de simulation et le cours approché de la Seine.
    const line = (coordinates: any, properties = {}) => ({
      type: 'Feature',
      properties,
      geometry: { type: 'LineString', coordinates },
    });
    sources.seine = { type: 'geojson', data: line(SEINE) };
    sources.rues = {
      type: 'geojson',
      attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      data: { type: 'FeatureCollection', features: network.streets().map((s) => line(s.line, { axis: s.axis })) },
    };
    const w = (a: number, b: number) => ['interpolate', ['exponential', 1.7], ['zoom'], 11, a, 16, b];
    layers.push(
      {
        id: 'seine',
        type: 'line',
        source: 'seine',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': c.water, 'line-width': ['interpolate', ['exponential', 2], ['zoom'], 11, 6, 16, 150] },
      },
      {
        id: 'rues',
        type: 'line',
        source: 'rues',
        filter: ['!', ['get', 'axis']],
        paint: { 'line-color': c.minor, 'line-width': w(0.5, 7) },
      },
      {
        id: 'axes',
        type: 'line',
        source: 'rues',
        filter: ['get', 'axis'],
        layout: { 'line-cap': 'round' },
        paint: { 'line-color': c.major, 'line-width': w(1.3, 13) },
      },
    );
  }
  return {
    version: 8,
    'font-faces': { [FONT]: new URL('fonts/figtree.woff2', document.baseURI).href } as any,
    glyphs: `${TILES}/fonts/{fontstack}/{range}.pbf`,
    light: {
      anchor: 'map',
      position: [1.3, 210, 38],
      intensity: theme === 'nuit' ? 0.32 : 0.22,
      color: theme === 'nuit' ? '#AFC2FF' : '#FFFFFF',
    },
    sky:
      theme === 'nuit'
        ? {
            'sky-color': '#070A1C',
            'horizon-color': '#3A2B63',
            'fog-color': '#0B0F24',
            'sky-horizon-blend': 0.7,
            'horizon-fog-blend': 0.6,
            'fog-ground-blend': 0.75,
          }
        : {
            'sky-color': '#BFD9FB',
            'horizon-color': '#FCE3D6',
            'fog-color': '#EBEAF6',
            'sky-horizon-blend': 0.7,
            'horizon-fog-blend': 0.6,
            'fog-ground-blend': 0.75,
          },
    sources,
    layers,
  } as StyleSpecification;
}

/** Cours approché de la Seine dans Paris, pour les cartes dessinées sans réseau. */
export const SEINE = [
  [2.4215, 48.8085],
  [2.4103, 48.8167],
  [2.3905, 48.8262],
  [2.3846, 48.8286],
  [2.38, 48.8327],
  [2.3745, 48.8383],
  [2.3683, 48.8421],
  [2.3652, 48.8442],
  [2.3595, 48.85],
  [2.3535, 48.8538],
  [2.3487, 48.8562],
  [2.3415, 48.8576],
  [2.3375, 48.8585],
  [2.333, 48.8598],
  [2.3247, 48.8618],
  [2.3196, 48.8635],
  [2.3136, 48.8641],
  [2.3016, 48.8636],
  [2.2969, 48.8626],
  [2.2922, 48.8597],
  [2.2877, 48.8557],
  [2.28, 48.8503],
  [2.2757, 48.8466],
  [2.2689, 48.8389],
  [2.2648, 48.8352],
  [2.255, 48.829],
  [2.2425, 48.8235],
];
