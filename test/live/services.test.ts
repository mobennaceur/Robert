import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openEnergy } from '../../core/adapters/energie.ts';
import { geoplateforme } from '../../core/adapters/geoplateforme.ts';
import { osrm } from '../../core/adapters/osrm.ts';
import { photon } from '../../core/adapters/photon.ts';
import { openOutings } from '../../core/adapters/sorties.ts';
import { makeValhalla } from '../../core/adapters/valhalla.ts';
import { makeWikipedia } from '../../core/adapters/wikipedia.ts';
import { distanceM } from '../../core/domain/geo.ts';
import { RELAYS } from '../../core/live/room.ts';
import { openMqtt } from '../../web/live/state/mqtt.ts';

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

const CHATELET = { lat: 48.8583, lon: 2.347 };
test('Belib’ : des bornes autour du Châtelet, avec leur état et une heure de relevé récente', async () => {
  const spots = await openEnergy().around(CHATELET, 'electricity');
  assert.ok(spots.length > 0, 'aucune station : le champ de position ou celui de l’état a changé');
  for (const s of spots) {
    assert.ok(s.name.length > 5 && s.meters < 2_500 && (s.total ?? 0) > 0, JSON.stringify(s));
    assert.ok(Date.now() - Date.parse(s.updated ?? '') < 7 * 86_400_000, `relevé trop ancien : ${s.updated}`);
  }
});

test('Prix des carburants : des stations et des prix plausibles, pour le gazole et le SP95-E10', async () => {
  for (const carrier of ['diesel', 'e10'] as const) {
    const spots = await openEnergy().around(CHATELET, carrier);
    assert.ok(spots.length > 0, `aucune station pour ${carrier}`);
    assert.ok(
      spots.every((s) => (s.price ?? 0) > 1 && (s.price ?? 0) < 3 && s.meters < 6_000),
      JSON.stringify(spots[0]),
    );
  }
});

test('Que faire à Paris : la source répond, avec des séances datées et situées', async () => {
  // Deux jours devant soi : même un matin creux, un concert ou une pièce est à l'affiche.
  const list = await openOutings().around(CHATELET, Date.now(), 8, 48 * 3_600_000);
  assert.ok(list.length > 0, 'aucune séance : le champ des horaires ou celui des étiquettes a changé');
  assert.ok(list.every((h) => h.people === null && h.to > Date.now() && h.name.length > 3));
});

test('Valhalla : les limitations d’un boulevard et d’une rue de Paris sont documentées', async () => {
  // Serveur public d'essai de l'association FOSSGIS, réservé à cette vérification hebdomadaire.
  const { line } = await geoplateforme.route(CHATELET, { lat: 48.8443, lon: 2.3743 });
  const limits = await makeValhalla('https://valhalla1.openstreetmap.de').along(line);
  const known = limits.filter((l) => l !== null);
  assert.equal(limits.length, line.length);
  assert.ok(known.length > line.length * 0.4, `${known.length} points documentés sur ${line.length}`);
  assert.ok(known.every((l) => [10, 20, 30, 50, 70].includes(l?.kmh ?? 0)));
});

/** Un message part d'un téléphone et arrive à l'autre, à travers un relais public. Rend le délai, ou rien. */
function relayed(url: string): Promise<number | null> {
  return new Promise((ok) => {
    const topic = `robert/essai/${crypto.randomUUID()}`;
    const data = crypto.getRandomValues(new Uint8Array(200));
    let began = 0;
    const links: { close(): void }[] = [];
    const end = (v: number | null) => {
      clearTimeout(timer);
      for (const l of links) l.close();
      ok(v);
    };
    const timer = setTimeout(() => end(null), 15_000);
    const lost = () => end(null);
    links.push(
      openMqtt(url, topic, {
        open: () => {
          const other = openMqtt(url, `${topic}/retour`, {
            open: () => {
              began = performance.now();
              other.publish(topic, data);
            },
            message: () => undefined,
            lost,
          });
          links.push(other);
        },
        message: (_, got) => end(got.every((b, i) => b === data[i]) ? Math.round(performance.now() - began) : null),
        lost,
      }),
    );
  });
}
test('salon : au moins un relais public transmet un message d’un téléphone à l’autre', async () => {
  const delays = await Promise.all(RELAYS.map(relayed));
  for (const [i, url] of RELAYS.entries()) console.log(`${url} : ${delays[i] === null ? 'aucune réponse' : `${delays[i]} ms`}`);
  assert.ok(delays.some((d) => d !== null));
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
  // Les machines de GitHub partagent leurs adresses : Wikipédia les freine parfois. Trois essais, espacés de vingt secondes.
  const wikipedia = makeWikipedia('ROBERT, contrôle hebdomadaire (https://github.com/mobennaceur/Robert)');
  let sights = await wikipedia.around([{ lat: 48.8584, lon: 2.2945 }], 1_500);
  for (let i = 0; i < 2 && !sights.length; i++) {
    await new Promise((ok) => setTimeout(ok, 20_000));
    sights = await wikipedia.around([{ lat: 48.8584, lon: 2.2945 }], 1_500);
  }
  assert.ok(sights.length > 0, 'aucune réponse après trois essais');
  for (const s of sights) assert.ok(s.title && s.text && s.url.startsWith('https://fr.wikipedia.org/'));
});

test('Wikipédia : le récit de route passe à côté des drames', async () => {
  const wikipedia = makeWikipedia('ROBERT, contrôle hebdomadaire (https://github.com/mobennaceur/Robert)');
  // Notre-Dame-de-Lorette, le Bataclan et le pont de l'Alma ont chacun leur article douloureux.
  const places = [
    { lat: 48.876, lon: 2.338 },
    { lat: 48.863, lon: 2.3706 },
    { lat: 48.8643, lon: 2.3011 },
  ];
  let sights = await wikipedia.around(places, 320);
  for (let i = 0; i < 2 && !sights.length; i++) {
    await new Promise((ok) => setTimeout(ok, 20_000));
    sights = await wikipedia.around(places, 320);
  }
  assert.ok(sights.length > 0, 'aucune réponse après trois essais');
  console.log(sights.map((s) => `${s.title} : ${s.text.slice(0, 110)}`).join('\n'));
  for (const s of sights)
    assert.doesNotMatch(`${s.title}. ${s.text}`, /attentat|accident de|tuées|mort de|est une voie|station de la ligne/i);
  // Chaque endroit a son lieu, quand Wikipédia a répondu pour les trois.
  if (sights.length > 5)
    for (const p of places)
      assert.ok(
        sights.some((s) => distanceM(s, p) < 400),
        JSON.stringify(p),
      );
});
