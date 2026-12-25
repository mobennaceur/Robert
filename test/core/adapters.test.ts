import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { openEnergy } from '../../core/adapters/energie.ts';
import { makeGeo, orRough } from '../../core/adapters/geoplateforme.ts';
import { openOutings } from '../../core/adapters/sorties.ts';
import { makeValhalla } from '../../core/adapters/valhalla.ts';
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
  assert.match(asked[0], /lat=48\.85&lon=2\.35$/);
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

test('récit de route : ni accident, ni crime, ni deuil, et aucun lieu écarté pour un mot qui ressemble', async () => {
  const page = (title: string, extract: string) => ({
    title,
    extract,
    fullurl: `https://fr.wikipedia.org/wiki/${title}`,
    coordinates: [{ lat: 48.85, lon: 2.35 }],
  });
  const seen = async (...pages: [string, string][]) => {
    answers({ query: { pages: Object.fromEntries(pages.map(([t, x], i) => [i, page(t, x)])) } });
    return (await makeWikipedia().around([{ lat: 48.85, lon: 2.35 }], 50_000)).map((s) => s.title);
  };
  assert.deepEqual(
    await seen(
      ['Accident de métro du 30 août 2000 à Paris', 'Un train de la ligne 12 se couche dans la station.'],
      ['Mort de Lady Diana', 'Elle survient dans la nuit, sous le pont de l’Alma.'],
      ['Salle de concert', 'En 2015, 90 personnes y sont tuées lors d’un attentat.'],
      ['Hôtel des poètes', 'Un écrivain y est mort en 1900.'],
      ['Ancien couvent', 'Une maison close occupe ensuite ses murs.'],
    ),
    [],
  );
  const kept: [string, string][] = [
    ['Hôtel de Mortemart', 'Bâti pour la famille de Mortemart.'],
    ['Atelier de Viollet-le-Duc', 'L’architecte y dessine ses plans ; une façade violette donne sur la cour.'],
    ['Ministère des Affaires étrangères', 'Il occupe le quai d’Orsay.'],
    ['Hôtel de ville', 'Reconstruit après l’incendie de 1871, il est décoré de statues exécutées par cent sculpteurs.'],
  ];
  assert.deepEqual((await seen(...kept)).sort(), kept.map(([t]) => t).sort());
});

test('récit de route : tout le trajet est couvert, et chaque endroit donne son lieu le plus parlant', async () => {
  const points = [2.33, 2.34, 2.35, 2.36, 2.37, 2.38].map((lon) => ({ lat: 48.87, lon }));
  globalThis.fetch = (async (url: string) => {
    const [lat, lon] = new URL(url).searchParams.get('ggscoord')!.split('|').map(Number);
    const n = Math.round((lon - 2.33) * 100) + 1;
    const page = (title: string, extract: string, photo = false) => ({
      title,
      extract,
      fullurl: `https://fr.wikipedia.org/wiki/${title}`,
      coordinates: [{ lat, lon }],
      ...(photo && { thumbnail: { source: 'https://upload.wikimedia.org/x.jpg' } }),
    });
    const pages = {
      1: page(`Station ${n} (métro de Paris)`, 'Elle dessert la ligne 12.', true),
      2: page(`Place ${n} (Paris)`, `La place ${n} est une voie du 9e arrondissement de Paris, en France.`, true),
      3: page(`Immeuble ${n}`, 'Un immeuble de bureaux.'),
      4: page(`Théâtre ${n} (Paris)`, 'Une salle à l’italienne de six cents places, ouverte en 1880.', true),
    };
    return new Response(JSON.stringify({ query: { pages } }));
  }) as typeof fetch;
  const found = await makeWikipedia().around(points, 400);
  assert.deepEqual(
    found.map((s) => s.title),
    [1, 2, 3, 4, 5, 6].map((n) => `Théâtre ${n}`),
  );
  // Autour d'un seul endroit, la liste reste large.
  assert.deepEqual((await makeWikipedia().around([points[0]], 400)).map((s) => s.title).sort(), ['Immeuble 1', 'Théâtre 1']);
});

const CONCORDE = { lat: 48.8656, lon: 2.3212 };
test('recharge : les bornes d’une station sont réunies, une borne en panne ne compte pas, une station pleine passe après', async () => {
  const pdc = (adresse_station: string, statut_pdc: string, lon: number, last_updated = '2026-12-24T20:00:00+00:00') => ({
    adresse_station,
    statut_pdc,
    last_updated,
    coordonneesxy: { lat: 48.866, lon },
  });
  const asked = answers({
    results: [
      pdc('1 rue Royale 75008 Paris', 'Occupé (en charge)', 2.3225),
      pdc('1 rue Royale 75008 Paris', 'En maintenance', 2.3225),
      pdc('8 rue de Rivoli 75004 Paris', 'Disponible', 2.335),
      pdc('8 rue de Rivoli 75004 Paris', 'Occupé (en charge)', 2.335, '2026-12-24T20:05:00+00:00'),
      { statut_pdc: 'Disponible' },
    ],
  });
  const spots = await openEnergy('http://paris').around(CONCORDE, 'electricity');
  assert.deepEqual(
    spots.map((s) => [s.name, s.free, s.total]),
    [
      ['8 rue de Rivoli 75004 Paris', 1, 2],
      ['1 rue Royale 75008 Paris', 0, 1],
    ],
  );
  assert.equal(spots[0].updated, '2026-12-24T20:05:00+00:00');
  // Un point arrondi suffit : la position exacte du chauffeur ne part pas.
  assert.match(decodeURIComponent(asked[0].replaceAll('+', ' ')), /POINT\(2\.321 48\.866\)/);
});

test('carburant : le moins cher à deux pas passe devant, un prix absurde est écarté', async () => {
  const station = (id: number, gazole_prix: number, lon: number) => ({
    id,
    adresse: `${id} quai d’essai`,
    ville: 'Paris',
    gazole_prix,
    gazole_maj: '2026-12-24T08:00:00+00:00',
    geom: { lat: 48.866, lon },
  });
  const asked = answers({
    results: [station(1, 1.62, 2.322), station(2, 1.6, 2.38), station(3, 0.001, 2.321), station(4, 1.79, 2.3215)],
  });
  const spots = await openEnergy('http://paris', 'http://economie').around(CONCORDE, 'diesel');
  assert.deepEqual(
    spots.map((s) => s.id),
    ['1', '2', '4'],
  );
  assert.match(asked[0], /^http:\/\/economie\/api\/explore\/v2\.1\/catalog\/datasets\/prix-des-carburants/);
  assert.deepEqual(
    await openEnergy('http://paris')
      .around(CONCORDE, 'lpg')
      .then((x) => x.length),
    0,
  );
});

test('sorties : la prochaine fin de séance est retenue, une exposition d’un jour ne l’est pas, l’affluence reste inconnue', async () => {
  const now = Date.parse('2026-12-24T20:30:00+01:00');
  answers({
    results: [
      {
        id: 7,
        title: 'Concert d’essai',
        address_name: 'Salle bleue',
        lat_lon: { lat: 48.87, lon: 2.33 },
        occurrences: '2026-12-23T20:00:00+01:00_2026-12-23T22:00:00+01:00;2026-12-24T20:00:00+01:00_2026-12-24T22:00:00+01:00',
      },
      {
        id: 8,
        title: 'Exposition',
        lat_lon: { lat: 48.87, lon: 2.33 },
        occurrences: '2026-12-24T10:00:00+01:00_2026-12-24T22:00:00+01:00',
      },
      { id: 9, title: 'Sans lieu', occurrences: '2026-12-24T20:00:00+01:00_2026-12-24T21:00:00+01:00' },
    ],
  });
  const [one, ...rest] = await openOutings('http://paris').around(CONCORDE, now);
  assert.equal(rest.length, 0);
  assert.equal(one.name, 'Concert d’essai, Salle bleue');
  assert.equal(one.from, Date.parse('2026-12-24T22:00:00+01:00'));
  assert.equal(one.people, null);
});

test('limitations : une rue sans valeur, un point mal recalé ou illimité restent sans limitation', async () => {
  const sent: any[] = [];
  globalThis.fetch = (async (_: string, init: RequestInit) => {
    sent.push(JSON.parse(String(init.body)));
    return new Response(
      JSON.stringify({
        edges: [{ speed_limit: 30 }, {}, { speed_limit: 'unlimited' }, { speed_limit: 50 }],
        matched_points: [
          { type: 'matched', edge_index: 0, distance_from_trace_point: 2 },
          { type: 'interpolated', edge_index: 1, distance_from_trace_point: 1 },
          { type: 'matched', edge_index: 2, distance_from_trace_point: 1 },
          { type: 'matched', edge_index: 3, distance_from_trace_point: 40 },
          { type: 'unmatched', edge_index: 18_446_744_073_709_552_000 },
          { type: 'matched', edge_index: 3, distance_from_trace_point: 3 },
        ],
      }),
    );
  }) as typeof fetch;
  const line = Array.from({ length: 6 }, (_, i): [number, number] => [2.35 + i / 1000, 48.86]);
  const got = await makeValhalla('http://rues').along(line);
  assert.deepEqual(
    got.map((l) => l?.kmh ?? null),
    [30, null, null, null, null, 50],
  );
  assert.ok(got.every((l) => l === null || l.sure === 'documented'));
  assert.equal(sent[0].shape.length, 6);
  // Un très long trajet part en plusieurs morceaux, sans perdre ni doubler un point.
  sent.length = 0;
  const long = Array.from({ length: 4_500 }, (_, i): [number, number] => [2 + i / 1e4, 48.86]);
  assert.equal((await makeValhalla('http://rues').along(long)).length, 4_500);
  assert.deepEqual(
    sent.map((s) => s.shape.length),
    [2_000, 2_001, 501],
  );
});
