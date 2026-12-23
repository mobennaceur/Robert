import type { StyleSpecification } from 'maplibre-gl';

const TILES = 'https://tiles.openfreemap.org';

type Palette = Record<
  | 'land'
  | 'water'
  | 'green'
  | 'built'
  | 'building'
  | 'minor'
  | 'middle'
  | 'major'
  | 'highway'
  | 'rail'
  | 'border'
  | 'street'
  | 'place'
  | 'halo',
  string
>;
const NIGHT: Palette = {
  land: '#0A0D1E',
  water: '#0B1A3D',
  green: '#0C1A22',
  built: '#0C1024',
  building: '#141935',
  minor: '#191E3E',
  middle: '#222950',
  major: '#2C3464',
  highway: '#3A437F',
  rail: '#171B36',
  border: '#2B315C',
  street: '#8087B2',
  place: '#C3C6DA',
  halo: '#0A0D1E',
};
const DAY: Palette = {
  land: '#E8E9F3',
  water: '#BFD6F0',
  green: '#D5E6D6',
  built: '#E3E5F1',
  building: '#D6D9EA',
  minor: '#F7F7FC',
  middle: '#FFFFFF',
  major: '#FFFFFF',
  highway: '#FFFFFF',
  rail: '#D0D3E6',
  border: '#B4B8D2',
  street: '#565B7E',
  place: '#1F2446',
  halo: '#F4F4FA',
};

/** Fond de carte propre à ROBERT, sur les tuiles libres d'OpenFreeMap (schéma OpenMapTiles). Peu de détails : le trajet doit primer. */
export function mapStyle(theme: 'nuit' | 'jour'): StyleSpecification {
  const c = theme === 'jour' ? DAY : NIGHT;
  const road = (id: string, classes: string[], color: string, width: [number, number, number], minzoom = 0): any => ({
    id,
    type: 'line',
    source: 'base',
    'source-layer': 'transportation',
    minzoom,
    filter: ['match', ['get', 'class'], classes, true, false],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-color': color,
      'line-width': ['interpolate', ['exponential', 1.5], ['zoom'], 8, width[0], 13, width[1], 17, width[2]],
    },
  });
  const fill = (id: string, layer: string, color: string, filter?: any, minzoom = 0): any => ({
    id,
    type: 'fill',
    source: 'base',
    'source-layer': layer,
    minzoom,
    ...(filter ? { filter } : {}),
    paint: { 'fill-color': color, 'fill-antialias': false },
  });
  const name = ['coalesce', ['get', 'name:fr'], ['get', 'name:latin'], ['get', 'name']];
  return {
    version: 8,
    glyphs: `${TILES}/fonts/{fontstack}/{range}.pbf`,
    sources: {
      base: {
        type: 'vector',
        url: `${TILES}/planet`,
        attribution:
          '<a href="https://openfreemap.org">OpenFreeMap</a> © <a href="https://www.openmaptiles.org/">OpenMapTiles</a> Data from <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      },
    },
    layers: [
      { id: 'land', type: 'background', paint: { 'background-color': c.land } },
      fill('built', 'landuse', c.built, [
        'match',
        ['get', 'class'],
        ['residential', 'suburb', 'neighbourhood', 'commercial', 'industrial'],
        true,
        false,
      ]),
      fill('green', 'landcover', c.green, ['match', ['get', 'class'], ['wood', 'grass'], true, false]),
      fill('park', 'park', c.green),
      fill('water', 'water', c.water),
      fill('runway', 'aeroway', c.building, ['==', ['geometry-type'], 'Polygon'], 11),
      fill('building', 'building', c.building, undefined, 14),
      road('rail', ['rail', 'transit'], c.rail, [0.4, 1, 3], 11),
      road('minor', ['minor', 'service', 'track'], c.minor, [0.2, 1.4, 12], 12),
      road('middle', ['secondary', 'tertiary'], c.middle, [0.4, 2.2, 17], 9),
      road('major', ['primary', 'trunk'], c.major, [0.8, 3, 20]),
      road('highway', ['motorway'], c.highway, [1.1, 3.8, 22]),
      {
        id: 'border',
        type: 'line',
        source: 'base',
        'source-layer': 'boundary',
        filter: ['<=', ['get', 'admin_level'], 4],
        paint: { 'line-color': c.border, 'line-width': 1, 'line-dasharray': [3, 3] },
      },
      {
        id: 'street-name',
        type: 'symbol',
        source: 'base',
        'source-layer': 'transportation_name',
        minzoom: 13.5,
        layout: { 'symbol-placement': 'line', 'text-field': name as any, 'text-font': ['Noto Sans Regular'], 'text-size': 11.5 },
        paint: { 'text-color': c.street, 'text-halo-color': c.halo, 'text-halo-width': 1.4 },
      },
      {
        id: 'quarter-name',
        type: 'symbol',
        source: 'base',
        'source-layer': 'place',
        minzoom: 12,
        filter: ['match', ['get', 'class'], ['suburb', 'quarter', 'neighbourhood'], true, false],
        layout: { 'text-field': name as any, 'text-font': ['Noto Sans Regular'], 'text-size': 11.5, 'text-max-width': 7 },
        paint: { 'text-color': c.street, 'text-halo-color': c.halo, 'text-halo-width': 1.4 },
      },
      {
        id: 'city-name',
        type: 'symbol',
        source: 'base',
        'source-layer': 'place',
        filter: ['match', ['get', 'class'], ['city', 'town', 'village'], true, false],
        layout: {
          'text-field': name as any,
          'text-font': [
            'match',
            ['get', 'class'],
            'city',
            ['literal', ['Noto Sans Bold']],
            ['literal', ['Noto Sans Regular']],
          ] as any,
          'text-size': ['match', ['get', 'class'], 'city', 15, 'town', 12.5, 11.5] as any,
          'text-max-width': 7,
        },
        paint: { 'text-color': c.place, 'text-halo-color': c.halo, 'text-halo-width': 1.6 },
      },
    ],
  };
}
