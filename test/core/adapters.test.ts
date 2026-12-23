import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { makeGeo, orRough } from '../../core/adapters/geoplateforme.ts';
import { makeWikipedia } from '../../core/adapters/wikipedia.ts';

/** Réponses relevées sur les vrais services le 23 décembre 2026, réduites à ce que le code lit. */
const real = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = real;
});
const answers = (body: unknown, status = 200) => {
  const asked: string[] = [];
  globalThis.fetch = (async (url: string) => {
    asked.push(String(url));
    return new Response(JSON.stringify(body), { status });
  }) as typeof fetch;
  return asked;
};
const poi = (name: string, category: string[], lon: number, lat: number, score = 0.9) => ({
  geometry: { type: 'Point', coordinates: [lon, lat] },
  properties: { _type: 'poi', toponym: name, name: [name], postcode: ['75012'], city: ['Paris'], category, score },
});

test('adresses : lieux et rues dans une même liste, sans doublon, l’entrée de la gare avant sa station de métro', async () => {
  const asked = answers({
    features: [
      poi('Gare de Lyon', ['station de métro'], 2.373, 48.8449, 0.95),
      poi('Gare de Lyon', ['gare voyageurs uniquement'], 2.3743, 48.8443, 0.93),
      {
        geometry: { coordinates: [2.3712, 48.8437] },
        properties: { _type: 'address', label: 'Rue de Lyon 75012 Paris', score: 0.8 },
      },
      poi('Gare de Lyon', ['gare'], -73.98, 40.75),
      { geometry: {}, properties: {} },
    ],
  });
  const found = await makeGeo('http://service').search('gare de lyon', { lat: 48.85, lon: 2.35 });
  assert.deepEqual(
    found.map((f) => [f.label, f.lat]),
    [
      ['Gare de Lyon, 75012 Paris', 48.8443],
      ['Rue de Lyon, 75012 Paris', 48.8437],
    ],
  );
  assert.match(asked[0], /^http:\/\/service\/geocodage\/search\?q=gare%20de%20lyon&index=address,poi/);
  assert.match(asked[0], /lat=48\.8500&lon=2\.3500/);
});

test('adresses : un lieu nommé en entier passe avant une rue mieux notée', async () => {
  answers({
    features: [
      {
        geometry: { coordinates: [2.3712, 48.8437] },
        properties: { _type: 'address', label: 'Rue de Lyon 75012 Paris', score: 0.97 },
      },
      poi('Gare de Lyon', ['gare voyageurs uniquement'], 2.3743, 48.8443, 0.8),
    ],
  });
  const first = async (text: string) => (await makeGeo().search(text))[0].label;
  assert.equal(await first('Gare de Lyon Paris'), 'Gare de Lyon, 75012 Paris');
  assert.equal(await first('rue de lyon'), 'Rue de Lyon, 75012 Paris');
});

test('position : l’adresse la plus proche sert de libellé, le point exact est gardé', async () => {
  answers({
    features: [
      {
        geometry: { coordinates: [2.4, 48.84] },
        properties: { _type: 'address', label: '12 Avenue du Château 94300 Vincennes', score: 1 },
      },
    ],
  });
  assert.deepEqual(await makeGeo().reverse({ lat: 48.8432, lon: 2.4365 }), {
    label: '12 Avenue du Château, 94300 Vincennes',
    lat: 48.8432,
    lon: 2.4365,
  });
});

test('itinéraire : service en panne, réponse vide ou trajet nul donnent une erreur prévue', async () => {
  const geo = makeGeo();
  const [a, b] = [
    { lat: 48.8443, lon: 2.4386 },
    { lat: 48.8917, lon: 2.2389 },
  ];
  for (const [body, status] of [
    [{}, 503],
    [{}, 200],
    [
      {
        distance: 0,
        duration: 0,
        geometry: {
          coordinates: [
            [2, 48],
            [2, 48],
          ],
        },
      },
      200,
    ],
  ] as const) {
    answers(body, status);
    await assert.rejects(geo.route(a, b), (e: any) => e.code === 'geo_unavailable');
  }
  const warned: unknown[] = [];
  answers({}, 503);
  const rough = await orRough(geo, (e) => warned.push(e)).route(a, b);
  assert.equal(rough.estimated, true);
  assert.equal(warned.length, 1);
  answers({
    distance: 20_512.4,
    duration: 1_687.2,
    geometry: {
      coordinates: [
        [2.4386, 48.8443],
        [2.33, 48.87],
        [2.2389, 48.8917],
      ],
    },
  });
  const exact = await orRough(geo).route(a, b);
  assert.deepEqual([exact.distanceM, exact.durationS, exact.estimated], [20_512, 1_687, false]);
});

test('lieux à voir : gares et rues écartées, un lieu sans texte aussi', async () => {
  const page = (title: string, extract = 'Texte.') => ({
    title,
    extract,
    fullurl: `https://fr.wikipedia.org/wiki/${title}`,
    coordinates: [{ lat: 48.85, lon: 2.35 }],
  });
  answers({
    query: {
      pages: { 1: page('Gare de Lyon'), 2: page('Opéra Bastille'), 3: page('Rue de Rivoli'), 4: page('Colonne de Juillet', '') },
    },
  });
  const found = await makeWikipedia().around([{ lat: 48.85, lon: 2.35 }], 50_000);
  assert.deepEqual(
    found.map((f) => f.title),
    ['Opéra Bastille'],
  );
});
