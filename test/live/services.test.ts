import assert from 'node:assert/strict';
import { test } from 'node:test';
import { geoplateforme } from '../../core/adapters/geoplateforme.ts';
import { osrm } from '../../core/adapters/osrm.ts';
import { photon } from '../../core/adapters/photon.ts';
import { makeWikipedia } from '../../core/adapters/wikipedia.ts';
import { distanceM } from '../../core/domain/geo.ts';

/**
 * Vrais services publics, sans imitation. Ces essais tournent une fois par semaine sur GitHub : ils avertissent si l'un d'eux
 * change de forme ou disparaît. Ils ne bloquent jamais une publication.
 */
const VINCENNES = { lat: 48.8443, lon: 2.4386 };
const DEFENSE = { lat: 48.8917, lon: 2.2389 };

test('IGN : une gare et une adresse sont trouvées, avec leur ville', async () => {
  const stations = await geoplateforme.search('gare de lyon paris', VINCENNES);
  assert.ok(stations.length > 0);
  assert.match(stations[0].label, /^Gare de Lyon, 75012 Paris$/, JSON.stringify(stations.map((s) => s.label)));
  assert.ok(distanceM(stations[0], { lat: 48.8443, lon: 2.3743 }) < 800, JSON.stringify(stations[0]));
  const [address] = await geoplateforme.search('10 rue de bercy paris');
  assert.match(address.label, /Bercy.*75012 Paris/i);
});

test('IGN : une position devient une adresse', async () => {
  const found = await geoplateforme.reverse(VINCENNES);
  assert.match(found?.label ?? '', /94300 Vincennes|75012 Paris|Vincennes/);
});

test('IGN : un itinéraire donne une distance, une durée et un tracé', async () => {
  const r = await geoplateforme.route(VINCENNES, DEFENSE);
  assert.ok(r.distanceM > 15_000 && r.distanceM < 30_000, String(r.distanceM));
  assert.ok(r.durationS > 900 && r.durationS < 5_400, String(r.durationS));
  assert.ok(r.line.length > 10 && r.line.length < 2_000, String(r.line.length));
  assert.equal(r.estimated, false);
});

test('Photon : le service d’adresses de secours répond', async () => {
  const [station] = await photon.search('gare de lyon paris', VINCENNES);
  assert.ok(distanceM(station, { lat: 48.8443, lon: 2.3743 }) < 900, JSON.stringify(station));
  assert.match((await photon.reverse(VINCENNES))?.label ?? '', /Vincennes|Paris/);
});

test('OSRM : le service d’itinéraires de secours répond', async () => {
  const r = await osrm.route(VINCENNES, DEFENSE);
  assert.ok(r.distanceM > 15_000 && r.distanceM < 30_000, String(r.distanceM));
  assert.ok(r.line.length > 10);
});

/** Le site publié, puis l'application iPhone, dont les pages ont une adresse à elles. */
for (const origin of ['https://mobennaceur.github.io', 'capacitor://localhost'])
  for (const [what, path] of [
    ['recherche', '/geocodage/search?q=gare%20de%20lyon%20paris&index=address,poi&limit=10&lat=48.8443&lon=2.4386'],
    ['adresse d’une position', '/geocodage/reverse?lon=2.4386&lat=48.8443&index=address&limit=1'],
    [
      'itinéraire',
      '/navigation/itineraire?resource=bdtopo-osrm&start=2.4386,48.8443&end=2.2389,48.8917&profile=car&geometryFormat=geojson',
    ],
  ])
    test(`IGN : ${what} acceptée depuis ${origin}`, async () => {
      const r = await fetch(`https://data.geopf.fr${path}`, { headers: { origin } });
      assert.equal(r.status, 200);
      const allowed = r.headers.get('access-control-allow-origin');
      assert.ok(allowed === '*' || allowed === origin, `réponse : ${allowed}`);
    });

test('OpenFreeMap : la source de la carte et les polices répondent', async () => {
  const source = (await (await fetch('https://tiles.openfreemap.org/planet')).json()) as {
    tiles: string[];
    maxzoom: number;
    vector_layers: { id: string }[];
  };
  assert.ok(source.tiles[0].startsWith('https://tiles.openfreemap.org/'));
  const layers = source.vector_layers.map((l) => l.id);
  for (const id of ['water', 'transportation', 'building', 'place', 'park']) assert.ok(layers.includes(id), id);
  const tile = await fetch(source.tiles[0].replace('{z}', '11').replace('{x}', '1037').replace('{y}', '704'));
  assert.equal(tile.status, 200);
  assert.equal((await fetch('https://tiles.openfreemap.org/fonts/Noto%20Sans%20Regular/0-255.pbf')).status, 200);
});

test('Wikipédia : des lieux à voir autour d’un trajet', async () => {
  const sights = await makeWikipedia('ROBERT, contrôle hebdomadaire (https://github.com/mobennaceur/Robert)').around(
    [{ lat: 48.8584, lon: 2.2945 }],
    1_500,
  );
  assert.ok(sights.length > 0);
  for (const s of sights) assert.ok(s.title && s.text && s.url.startsWith('https://fr.wikipedia.org/'));
});
