import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type Address, distanceM, type Point } from '../../core/domain/geo.ts';
import { cellCenter, cellOf, fromTile, headingOf, inTile, tileOf, tilesIn } from '../../core/live/grid.ts';
import { Nearby } from '../../core/live/nearby.ts';
import {
  type CityTile,
  type ClientView,
  type DriverView,
  type Order,
  type Place,
  type Profile,
  type Proposal,
  type RouteInfo,
  TAXI_FREE,
} from '../../core/live/protocol.ts';
import { Track } from '../../core/live/track.ts';
import { LIVE, World, type WorldOptions } from '../../core/live/world.ts';

const T0 = Date.parse('2026-12-23T18:00:00Z');
const MARTYRS: Address = { label: 'Rue des Martyrs', lat: 48.8799, lon: 2.3402 };
const ITALIE: Address = { label: 'Place d’Italie', lat: 48.8313, lon: 2.3556 };
const IVRY: Address = { label: 'Ivry', lat: 48.8197, lon: 2.3672 };
const NORD: Address = { label: 'Gare du Nord', lat: 48.8809, lon: 2.3553 };
const CLICHY: Address = { label: 'Clichy', lat: 48.9, lon: 2.306 };
const straight = (a: Point, b: Point): RouteInfo => {
  const meters = distanceM(a, b) * 1.35;
  return {
    line: [
      [a.lon, a.lat],
      [(a.lon + b.lon) / 2, (a.lat + b.lat) / 2],
      [b.lon, b.lat],
    ],
    meters,
    seconds: meters / 5.5,
  };
};
const car = { model: 'Mégane', color: 'bleue', plate: 'GK-482-RB', electric: true, seats: 4 };
const nadia: Profile = { role: 'driver', name: 'Nadia', car, home: IVRY, phone: '0600000001' };
const camille: Profile = { role: 'client', name: 'Camille', phone: '0600000002' };

function city(options: Partial<WorldOptions> = {}) {
  let seed = 1;
  const world = new World({
    realm: 'real',
    display: 'network',
    route: (a, b, done) => done(straight(a, b)),
    random: () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    },
    ...options,
  });
  let now = T0;
  const w = {
    world,
    get now() {
      return now;
    },
    client: (id: string, at: Point | null = MARTYRS, profile = camille) => {
      world.join(id, profile, now);
      if (at) world.position(id, at, now);
    },
    driver: (id: string, at: Point, profile: Profile = nadia, go: Order | null = { kind: 'online' }) => {
      world.join(id, profile, now);
      world.position(id, at, now);
      if (go) w.ok(id, go);
    },
    order: (id: string, order: Order) => world.apply(id, order, now),
    ok: (id: string, order: Order) => assert.deepEqual(world.apply(id, order, now), { ok: true }),
    no: (id: string, order: Order, reason: RegExp) => {
      const r = world.apply(id, order, now);
      assert.equal(r.ok, false);
      assert.match((r as { reason: string }).reason, reason);
    },
    search: (id: string, from = MARTYRS, to = ITALIE) =>
      assert.deepEqual(world.apply(id, { kind: 'search', from, to }, now, straight(from, to)), { ok: true }),
    c: (id: string) => world.me(id, now) as ClientView,
    d: (id: string) => world.me(id, now) as DriverView,
    pass: (seconds: number, keep: Record<string, Point> = {}) => {
      for (let i = 0; i < seconds; i++) {
        now += 1000;
        for (const [id, at] of Object.entries(keep)) world.position(id, at, now);
        world.tick(now);
      }
    },
    /** Fait rouler une voiture le long d'un tracé. */
    drive: (id: string, route: RouteInfo, step = 60) => {
      const t = new Track(route.line);
      for (let m = 0; m <= t.meters + step; m += step) {
        now += 4000;
        const [lon, lat] = t.at(m);
        assert.equal(world.position(id, { lon, lat }, now), true);
      }
    },
  };
  return w;
}
const returning: Order = { kind: 'openReturn', to: IVRY, discount: 0.3, maxDetourMin: 12 };
const tiles = (w: ReturnType<typeof city>, role: 'client' | 'driver', around: Point) =>
  tilesIn([around.lon - 0.12, around.lat - 0.06, around.lon + 0.12, around.lat + 0.06], 40).map((t) =>
    w.world.city(role, t, w.now),
  );
/** Voitures montrées aux clients autour d'un point, avec leurs coordonnées relues comme le fait un téléphone. */
const carsNear = (w: ReturnType<typeof city>, around: Point) =>
  (tiles(w, 'client', around) as Extract<CityTile, { role: 'client' }>[]).flatMap((t) =>
    t.cars.map(([id, x, y, heading, marks]) => {
      const [lon, lat] = fromTile(t.tile, x, y);
      return { id, lon, lat, heading, marks };
    }),
  );

test('une position écrite dans sa tuile se relit à deux mètres près, et le cap suit la route', () => {
  for (const p of [MARTYRS, ITALIE, { lon: 5.3745, lat: 43.2951 }, { lon: -4.4861, lat: 48.3904 }]) {
    const { tile, x, y } = inTile(p);
    assert.equal(tile, tileOf(p));
    const [lon, lat] = fromTile(tile, x, y);
    assert.ok(distanceM(p, { lon, lat }) < 2);
  }
  assert.equal(headingOf([2.35, 48.85], [2.35, 48.86]), 0);
  assert.equal(headingOf([2.35, 48.85], [2.36, 48.85]), 90);
  assert.equal(headingOf([2.35, 48.85], [2.34, 48.85]), 270);
});

test('la recherche par voisinage trouve exactement les mêmes personnes qu’un parcours complet', () => {
  let seed = 9;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const book = new Nearby<{ lon: number; lat: number }>();
  const all = Array.from({ length: 800 }, () => ({ lon: 2.1 + random() * 0.5, lat: 48.7 + random() * 0.3 }));
  for (const p of all) book.put(p, p);
  // Un quart se déplace, un quart part.
  for (const [i, p] of all.entries())
    if (i % 4 === 0) {
      p.lon += 0.05;
      book.put(p, p);
    } else if (i % 4 === 1) book.remove(p);
  const left = all.filter((_, i) => i % 4 !== 1);
  assert.equal(book.size, left.length);
  for (let k = 0; k < 40; k++) {
    const from = { lon: 2.1 + random() * 0.5, lat: 48.7 + random() * 0.3 };
    const near = (list: Point[]) => new Set(list.filter((p) => distanceM(p, from) <= 3_700));
    assert.deepEqual(near(book.around(from, 3_700)), near(left));
  }
});

test('une alvéole ne permet pas de retrouver un point, et deux points voisins la partagent', () => {
  const c = cellOf(MARTYRS);
  assert.ok(distanceM(MARTYRS, cellCenter(c)) < 560);
  assert.equal(cellOf(cellCenter(c)), c);
  assert.notEqual(cellOf(ITALIE), c);
  assert.equal(tilesIn([2.2, 48.8, 2.5, 48.92]).length <= 9, true);
  assert.ok(tilesIn([2.33, 48.87, 2.35, 48.89]).includes(tileOf(MARTYRS)));
});

test('un tracé se lit dans les deux sens', () => {
  const t = new Track(straight(MARTYRS, ITALIE).line);
  const p = t.at(2000);
  assert.ok(Math.abs(t.nearest(p).meters - 2000) < 1);
  assert.ok(t.nearest([p[0] + 0.01, p[1]]).offM > 500);
  assert.ok(Math.abs(new Track(t.slice(500, 1500)).meters - 1000) < 1);
});

test('être connecté, chercher, demander et rouler sont quatre états distincts', () => {
  const w = city();
  for (let i = 0; i < 6; i++) w.client(`p${i}`);
  w.client('c1');
  w.driver('d1', NORD);
  const totals = () =>
    (tiles(w, 'driver', MARTYRS) as Extract<CityTile, { role: 'driver' }>[]).reduce(
      (s, t) => s.map((v, i) => v + t.totals[i]) as typeof s,
      [0, 0, 0, 0] as [number, number, number, number],
    );
  assert.deepEqual(totals(), [7, 0, 0, 0]);
  w.search('c1');
  w.pass(1);
  assert.deepEqual(totals(), [6, 1, 0, 0]);
  w.ok('c1', { kind: 'request', driverId: 'd1' });
  w.pass(1);
  assert.deepEqual(totals(), [6, 0, 1, 0]);
  w.ok('d1', { kind: 'take', requestId: w.d('d1').requests[0].id });
  w.pass(1);
  assert.deepEqual(totals(), [6, 0, 0, 1]);
});

test('sous cinq personnes connectées, aucun nombre n’est publié', () => {
  const w = city();
  for (let i = 0; i < 4; i++) w.client(`p${i}`);
  const cells = () => (tiles(w, 'driver', MARTYRS) as Extract<CityTile, { role: 'driver' }>[]).flatMap((t) => t.cells);
  assert.deepEqual(cells(), []);
  w.client('p4');
  w.pass(1);
  assert.equal(cells().length, 1);
  assert.equal(cells()[0][1], 5);
});

test('la position d’un client ne sort jamais du monde avant l’acceptation', () => {
  const w = city();
  w.driver('d1', NORD);
  w.client('c1');
  w.search('c1');
  w.ok('c1', { kind: 'request', driverId: 'd1' });
  const seen = JSON.stringify([w.d('d1'), tiles(w, 'driver', MARTYRS)]);
  assert.equal(seen.includes('48.8799'), false);
  assert.equal(seen.includes('Rue des Martyrs'), false);
  assert.equal(seen.includes('0600000002'), false);
  const [r] = w.d('d1').requests;
  assert.ok(distanceM({ lon: r.line[0][0], lat: r.line[0][1] }, MARTYRS) > 200);
  w.ok('d1', { kind: 'take', requestId: r.id });
  const ride = w.d('d1').ride!;
  assert.equal(ride.from.label, 'Rue des Martyrs');
  assert.equal(ride.other.phone, '0600000002');
  // Le point exact est donné, la position vivante du client seulement dans les derniers mètres.
  assert.equal(ride.other.at, null);
});

test('les émissions annoncées au moment du choix sont répétées à l’identique pendant l’approche', () => {
  const w = city();
  w.driver('d1', NORD, { ...nadia, car: { ...car, electric: false } });
  w.client('c1');
  w.search('c1');
  const [p] = w.c('c1').search!.proposals;
  w.ok('c1', { kind: 'request', driverId: 'd1', price: p.price });
  // La voiture a roulé pendant que le chauffeur répondait.
  w.pass(12, { d1: { lat: NORD.lat + 0.004, lon: NORD.lon + 0.01 }, c1: MARTYRS });
  w.ok('d1', { kind: 'take', requestId: w.d('d1').requests[0].id });
  assert.ok(p.carbon.total > 100);
  assert.deepEqual(w.c('c1').ride!.carbon, p.carbon);
});

test('avant une réservation, une voiture n’a ni nom, ni disponibilité, ni position récente', () => {
  const w = city();
  w.driver('d1', NORD);
  w.client('c1');
  w.search('c1');
  const [p] = w.c('c1').search!.proposals;
  assert.equal(p.name, 'Nadia');
  assert.equal('at' in p || 'plate' in p.car, false);
  const far = { lon: NORD.lon + 0.004, lat: NORD.lat };
  w.pass(30, { d1: NORD, c1: MARTYRS });
  w.pass(5, { d1: far, c1: MARTYRS });
  const cars = carsNear(w, NORD);
  assert.equal(cars.length, 1);
  assert.notEqual(cars[0].id, 'd1');
  assert.ok(distanceM(cars[0], NORD) < 5, 'la position publiée a vingt secondes de retard');
  assert.equal(cars[0].marks & TAXI_FREE, 0, 'sa disponibilité n’est pas dite');
});

test('un chauffeur qui vient de se connecter n’est montré qu’après vingt secondes', () => {
  const w = city();
  w.driver('d1', NORD);
  assert.equal(carsNear(w, NORD).length, 0);
  w.pass(19, { d1: NORD });
  assert.equal(carsNear(w, NORD).length, 0);
  w.pass(2, { d1: NORD });
  assert.equal(carsNear(w, NORD).length, 1);
});

test('une voiture publiée avance d’un pas régulier entre deux mesures espacées', () => {
  const w = city();
  w.driver('d1', NORD);
  const step = 0.0006;
  // Une mesure toutes les cinq secondes, comme un téléphone qui ménage sa batterie.
  for (let i = 1; i <= 8; i++) {
    w.pass(5);
    w.world.position('d1', { lon: NORD.lon + step * i, lat: NORD.lat }, w.now);
  }
  const seen: number[] = [];
  for (let i = 0; i < 5; i++) {
    w.pass(1);
    seen.push(carsNear(w, NORD)[0].lon);
  }
  const gaps = seen.slice(1).map((lon, i) => lon - seen[i]);
  for (const g of gaps) assert.ok(Math.abs(g - step / 5) < 3e-5, `pas de ${g}`);
});

test('le réglage « directions » ne montre aucune voiture, sauf un taxi libre', () => {
  const w = city({ display: 'directions' });
  w.driver('d1', NORD, nadia, returning);
  w.driver('d2', NORD, { ...nadia, name: 'Sam', taxi: true } as Profile);
  const all = tiles(w, 'client', NORD) as Extract<CityTile, { role: 'client' }>[];
  assert.deepEqual(
    all.flatMap((t) => t.cars).map((c) => c[4] & TAXI_FREE),
    [TAXI_FREE],
  );
  const lines = all.flatMap((t) => t.directions);
  assert.ok(lines.length >= 1);
  assert.equal(lines[0].toward, 'Ivry');
  assert.ok(distanceM({ lon: lines[0].line[0][0], lat: lines[0].line[0][1] }, NORD) > 250, 'le départ est caché');
});

test('un retour coûte moins cher, sans descendre sous les minimums du secteur', () => {
  const w = city();
  w.driver('d1', NORD, nadia, returning);
  w.driver('d2', NORD, { ...nadia, name: 'Karim' } as Profile);
  w.client('c1');
  w.search('c1');
  const list = w.c('c1').search!.proposals;
  const back = list.find((p) => p.kind === 'return')!;
  const direct = list.find((p) => p.kind === 'direct')!;
  assert.equal(back.name, 'Nadia');
  assert.equal(back.toward, 'Ivry');
  assert.ok(back.price < direct.price * 0.75 && back.price > direct.price * 0.65);
  assert.equal(back.full, direct.price);
  // Trajet très court : la remise s'arrête au minimum net de 9 euros.
  w.client('c2');
  w.search('c2', MARTYRS, { label: 'Pigalle', lat: 48.876, lon: 2.341 });
  for (const p of w.c('c2').search!.proposals) assert.ok(p.price * 0.8 >= 900);
});

test('une direction opposée n’est pas proposée comme un retour', () => {
  const w = city();
  w.driver('d1', NORD, nadia, { kind: 'openReturn', to: CLICHY, discount: 0.3, maxDetourMin: 8 });
  w.client('c1');
  w.search('c1');
  assert.deepEqual(w.c('c1').search!.proposals, []);
});

test('une course complète, de la recherche à la porte fermée', () => {
  const w = city();
  w.driver('d1', NORD, nadia, returning);
  w.client('c1', MARTYRS, { ...camille, doorCheck: true } as Profile);
  w.search('c1');
  const [p] = w.c('c1').search!.proposals;
  w.ok('c1', { kind: 'request', driverId: p.driverId });
  assert.equal(w.c('c1').state, 'request');
  const [r] = w.d('d1').requests;
  assert.equal(r.mine, true);
  assert.equal(r.net, Math.round(r.price * 0.8));
  assert.ok(r.hourAfter > r.hourBefore);
  w.ok('d1', { kind: 'take', requestId: r.id });
  assert.equal(w.c('c1').ride!.state, 'approach');
  assert.equal(w.c('c1').ride!.other.car!.plate, 'GK-482-RB');
  const first = w.c('c1').ride!.minutes;
  w.drive('d1', straight(NORD, { lon: 2.345, lat: 48.8803 }));
  assert.ok(w.c('c1').ride!.minutes < first);
  w.drive('d1', straight({ lon: 2.345, lat: 48.8803 }, MARTYRS));
  assert.equal(w.c('c1').ride!.state, 'arrived');
  assert.ok(w.d('d1').ride!.other.at, 'les derniers mètres se font à deux');
  assert.equal(w.c('c1').ride!.signal, w.d('d1').ride!.signal);
  w.ok('c1', { kind: 'aboard' });
  w.drive('d1', straight(MARTYRS, ITALIE), 200);
  assert.equal(w.c('c1').ride!.state, 'door');
  assert.deepEqual(
    w.world.journal().map((s) => s.state),
    ['approach', 'arrived', 'onboard', 'door'],
  );
  w.ok('c1', { kind: 'home' });
  assert.deepEqual(
    w.world.journal().map((s) => [s.state, s.kind, s.price]),
    [['done', 'return', r.price]],
  );
  assert.equal(w.c('c1').state, 'present');
  const d = w.d('d1');
  assert.equal(d.state, 'return');
  assert.deepEqual([d.day.rides, d.day.returns, d.day.net], [1, 1, r.net]);
  assert.match(d.notice!.text, /à l’intérieur/);
});

test('la ponctualité, les réponses aux vérifications et la porte refermée comptent pour les deux', () => {
  const w = city();
  w.driver('d1', NORD);
  w.client('c1', MARTYRS, { ...camille, doorCheck: true } as Profile);
  w.search('c1');
  w.ok('c1', { kind: 'request', driverId: 'd1' });
  w.ok('d1', { kind: 'take', requestId: w.d('d1').requests[0].id });
  w.drive('d1', straight(NORD, MARTYRS));
  w.ok('c1', { kind: 'aboard' });
  w.drive('d1', straight(MARTYRS, { lat: 48.872, lon: 2.3 }));
  const check = w.c('c1').ride?.safe.check?.id as string;
  w.ok('d1', { kind: 'explain', check, why: 'works' });
  w.ok('c1', { kind: 'answer', check, says: 'fine' });
  w.ok('d1', { kind: 'finish' });
  w.ok('c1', { kind: 'home' });
  assert.deepEqual(w.world.journal().find((s) => s.state === 'done')?.care, {
    onTime: true,
    ready: true,
    answered: { client: true, driver: true },
    home: true,
  });
  const points = (view: { last: { points: { reason: string; points: number }[] } | null }) =>
    (view.last?.points ?? []).filter((p) => p.reason === 'service' || p.reason === 'safety').map((p) => p.points);
  assert.deepEqual(points(w.d('d1')), [2, 3]);
  assert.deepEqual(points(w.c('c1')), [1, 3]);
});

test('un retard à l’approche et un client qui se fait attendre ne donnent pas de point de service', () => {
  const w = city();
  w.driver('d1', NORD);
  w.client('c1');
  w.search('c1');
  w.ok('c1', { kind: 'request', driverId: 'd1' });
  w.ok('d1', { kind: 'take', requestId: w.d('d1').requests[0].id });
  w.pass(1_200, { d1: NORD, c1: MARTYRS });
  w.drive('d1', straight(NORD, MARTYRS));
  w.pass(240, { d1: MARTYRS, c1: MARTYRS });
  w.ok('d1', { kind: 'start' });
  w.drive('d1', straight(MARTYRS, ITALIE), 200);
  const care = w.world.journal().find((s) => s.state === 'done')?.care;
  assert.deepEqual([care?.onTime, care?.ready, care?.home], [false, false, false]);
});

test('sans confirmation à la porte, le chauffeur est averti avant de repartir', () => {
  const w = city();
  w.driver('d1', MARTYRS);
  w.client('c1', MARTYRS, { ...camille, doorCheck: true } as Profile);
  w.search('c1');
  w.ok('c1', { kind: 'request', driverId: 'd1' });
  w.ok('d1', { kind: 'take', requestId: w.d('d1').requests[0].id });
  w.ok('d1', { kind: 'here' });
  w.ok('d1', { kind: 'start' });
  w.ok('d1', { kind: 'finish' });
  w.pass(LIVE.door, { d1: ITALIE });
  assert.match(w.d('d1').notice!.text, /Camille n’a pas confirmé/);
  assert.equal(w.d('d1').ride, null);
});

test('deux chauffeurs ne prennent pas la même demande', () => {
  const w = city();
  w.driver('d1', NORD);
  w.driver('d2', NORD, { ...nadia, name: 'Karim' } as Profile);
  w.client('c1');
  w.search('c1');
  w.ok('c1', { kind: 'request' });
  const id = w.d('d1').requests[0].id;
  assert.equal(w.d('d2').requests[0].id, id);
  w.ok('d2', { kind: 'take', requestId: id });
  w.no('d1', { kind: 'take', requestId: id }, /confrère/);
  assert.equal(w.c('c1').ride!.other.name, 'Karim');
});

test('un chauffeur silencieux ou qui passe rend le choix au client, sans changer de prix à sa place', () => {
  const w = city();
  w.driver('d1', NORD, nadia, returning);
  w.driver('d2', NORD, { ...nadia, name: 'Karim' } as Profile);
  w.client('c1');
  w.search('c1');
  w.ok('c1', { kind: 'request', driverId: 'd1' });
  w.pass(LIVE.answer + 1, { d1: NORD, d2: NORD, c1: MARTYRS });
  assert.equal(w.c('c1').state, 'search');
  assert.match(w.c('c1').notice!.text, /Nadia n’est pas disponible/);
  assert.deepEqual(
    w.c('c1').search!.proposals.map((p) => p.name),
    ['Karim'],
  );
  w.ok('c1', { kind: 'request', driverId: 'd2' });
  w.ok('d2', { kind: 'pass', requestId: w.d('d2').requests[0].id });
  assert.equal(w.c('c1').state, 'search');
  assert.deepEqual(w.c('c1').search!.proposals, []);
});

test('une position ancienne retire la voiture des propositions, pas une course en cours', () => {
  const w = city();
  w.driver('d1', NORD);
  w.client('c1');
  w.search('c1');
  w.pass(LIVE.stale + 2, { c1: MARTYRS });
  w.world.alive('d1', w.now);
  assert.deepEqual(w.c('c1').search!.proposals, []);
  w.world.position('d1', NORD, w.now);
  w.ok('c1', { kind: 'request', driverId: 'd1' });
  w.ok('d1', { kind: 'take', requestId: w.d('d1').requests[0].id });
  w.pass(LIVE.presence + 30, { c1: MARTYRS });
  assert.equal(w.c('c1').ride!.state, 'approach');
  assert.ok(w.c('c1').ride!.car!.ageS > LIVE.stale);
});

test('une présence sans nouvelle disparaît en une minute', () => {
  const w = city();
  w.client('c1');
  w.pass(LIVE.presence + 1);
  assert.equal(w.world.has('c1'), false);
});

test('un lieu partenaire paie une part, une fois par jour, sans toucher au revenu du chauffeur', () => {
  const places: Place[] = [
    { id: 'halle', name: 'La Halle', what: 'restaurant', at: [ITALIE.lon, ITALIE.lat], amount: 800, label: '' },
  ];
  const w = city({ places });
  w.driver('d1', MARTYRS);
  w.client('c1');
  const go = () => {
    w.search('c1');
    w.ok('c1', { kind: 'request', driverId: 'd1' });
    const net = w.d('d1').requests[0].net;
    w.ok('d1', { kind: 'take', requestId: w.d('d1').requests[0].id });
    const pays = w.c('c1').ride!.clientPays;
    for (const kind of ['here', 'start', 'finish'] as const) w.ok('d1', { kind });
    return { net, pays };
  };
  const helped = go();
  const normal = go();
  assert.equal(helped.net, normal.net);
  assert.equal(normal.pays - helped.pays, 800);
});

test('un identifiant de simulation est refusé dans le monde réel, et l’inverse', () => {
  assert.throws(() => city().world.join('s-1', camille, T0), /étranger/);
  assert.throws(() => city({ realm: 'simulation' }).world.join('c1', camille, T0), /étranger/);
});

test('un saut de position impossible est ignoré', () => {
  const w = city();
  w.driver('d1', NORD);
  w.pass(1);
  assert.equal(w.world.position('d1', ITALIE, w.now), false);
});

test('chaque ordre hors de propos est refusé avec une phrase', () => {
  const w = city();
  w.client('c1');
  w.driver('d1', NORD, nadia, null);
  w.no('c1', { kind: 'request' }, /destination/);
  w.no('c1', { kind: 'aboard' }, /pas encore là/);
  w.no('c1', { kind: 'home' }, /pas terminée/);
  w.no('c1', { kind: 'cancel' }, /rien à annuler/);
  w.no('c1', { kind: 'online' }, /chauffeur/);
  w.no('d1', { kind: 'search', from: MARTYRS, to: ITALIE }, /client/);
  w.no('d1', { kind: 'finish' }, /Aucun client/);
  w.no('inconnu', { kind: 'forget' }, /expiré/);
  w.search('c1');
  w.no('c1', { kind: 'request', driverId: 'd1' }, /quelqu’un d’autre/);
});

test('quand le client annule pendant l’approche, le chauffeur est prévenu et redevient libre', () => {
  const w = city();
  w.driver('d1', NORD);
  w.client('c1');
  w.search('c1');
  w.ok('c1', { kind: 'request', driverId: 'd1' });
  w.ok('d1', { kind: 'take', requestId: w.d('d1').requests[0].id });
  w.ok('c1', { kind: 'cancel' });
  assert.equal(w.d('d1').state, 'free');
  assert.match(w.d('d1').notice!.text, /Camille a annulé/);
  assert.equal(w.d('d1').day.net, 0);
});

test('une voiture en course disparaît près des adresses de son client', () => {
  const w = city({ display: 'exact' });
  w.driver('d1', MARTYRS);
  w.client('c1');
  w.search('c1');
  w.ok('c1', { kind: 'request', driverId: 'd1' });
  w.ok('d1', { kind: 'take', requestId: w.d('d1').requests[0].id });
  w.ok('d1', { kind: 'here' });
  w.ok('d1', { kind: 'start' });
  const cars = () => carsNear(w, MARTYRS).length;
  w.pass(1, { d1: MARTYRS });
  assert.equal(cars(), 0);
  const middle = { lon: (MARTYRS.lon + ITALIE.lon) / 2, lat: (MARTYRS.lat + ITALIE.lat) / 2 };
  w.pass(90);
  w.world.position('d1', middle, w.now);
  w.pass(1);
  assert.equal(cars(), 1);
});

test('après la dépose, la voiture reste cachée tant qu’elle est devant l’adresse', () => {
  const w = city({ display: 'exact' });
  w.driver('d1', MARTYRS);
  w.client('c1');
  w.search('c1');
  w.ok('c1', { kind: 'request', driverId: 'd1' });
  w.ok('d1', { kind: 'take', requestId: w.d('d1').requests[0].id });
  for (const kind of ['here', 'start', 'finish'] as const) w.ok('d1', { kind });
  w.pass(200, { d1: ITALIE, c1: ITALIE });
  assert.equal(carsNear(w, ITALIE).length, 1, 'le voile est levé après trois minutes');

  w.ok('c1', { kind: 'search', from: ITALIE, to: MARTYRS });
  w.ok('c1', { kind: 'request', driverId: 'd1' });
  w.ok('d1', { kind: 'take', requestId: w.d('d1').requests[0].id });
  for (const kind of ['here', 'start', 'finish'] as const) w.ok('d1', { kind });
  w.pass(1);
  assert.equal(w.d('d1').state, 'free');
  assert.equal(carsNear(w, ITALIE).length, 0, 'la course est finie, l’adresse reste cachée');
});

test('une demande publiée survit à l’écran verrouillé si une notification peut porter la réponse', () => {
  for (const reachable of [true, false]) {
    const w = city();
    w.driver('d1', NORD);
    w.client('c1', MARTYRS, { ...camille, reachable } as Profile);
    w.search('c1');
    w.ok('c1', { kind: 'request' });
    assert.equal(w.c('c1').request?.pushed, reachable);
    w.pass(120, { d1: NORD });
    assert.equal(w.world.has('c1'), reachable);
    assert.equal(w.d('d1').requests.length, reachable ? 1 : 0);
    if (!reachable) continue;
    w.ok('d1', { kind: 'take', requestId: w.d('d1').requests[0].id });
    assert.equal(w.c('c1').ride?.state, 'approach');
  }
});

/** Plusieurs personnes cherchent, puis demandent une voiture au même endroit. */
const crowd = (w: ReturnType<typeof city>, at: Point, n: number, tag = 'x') => {
  for (let i = 0; i < n; i++) {
    w.client(`${tag}${i}`, at);
    w.search(`${tag}${i}`, { label: 'Départ', ...at }, CLICHY);
  }
};

test('le conseil de position compare deux secteurs, confrères déjà sur place compris, et donne ses raisons', () => {
  const w = city();
  const spot = { lat: 48.86, lon: 2.35 };
  const east = { ...spot, lon: spot.lon + 0.024 };
  const west = { ...spot, lon: spot.lon - 0.024 };
  w.driver('d1', spot);
  crowd(w, east, 18, 'e');
  crowd(w, west, 18, 'o');
  w.driver('d2', east, { ...nadia, name: 'Karim' } as Profile);
  w.driver('d3', east, { ...nadia, name: 'Sam' } as Profile);
  w.pass(1);
  const { advice } = w.d('d1');
  assert.ok(advice?.move && advice.best.at[0] < spot.lon, 'le secteur sans voiture est proposé');
  assert.deepEqual([advice.best.looks, advice.best.free], [18, 0]);
  assert.ok(advice.gain >= 200 && advice.best.perHour > advice.stay.perHour);
  assert.ok(
    advice.others.some((o) => o.free === 2),
    'l’autre secteur est montré avec ses confrères',
  );
});

test('une recherche isolée ne fait bouger personne, une sortie de spectacle si', () => {
  const spot = { lat: 48.86, lon: 2.35 };
  const hall = { ...spot, lon: spot.lon + 0.026 };
  const w = city();
  w.driver('d1', spot);
  crowd(w, hall, 1);
  w.pass(1);
  assert.equal(w.d('d1').advice?.move, false);
  const show = {
    id: 'v1',
    kind: 'show' as const,
    name: 'Concert',
    at: hall,
    from: T0 + 5 * 60_000,
    to: T0 + 35 * 60_000,
    people: 1_500,
    source: 'essai',
  };
  const v = city({ happenings: [show] });
  v.driver('d1', spot);
  v.pass(1);
  const { advice } = v.d('d1');
  assert.ok(advice?.move);
  assert.equal(advice.best.happening?.name, 'Concert');
  // Le conseil suivi est jugé : l'attente annoncée, puis celle qui a été constatée.
  v.ok('d1', { kind: 'follow' });
  assert.equal(v.d('d1').going?.arrived, false);
  v.drive('d1', straight(spot, hall));
  assert.equal(v.d('d1').going?.arrived, true);
  v.pass(240, { d1: hall });
  v.client('c1', hall);
  v.search('c1', { label: 'Sortie', ...hall }, CLICHY);
  v.ok('c1', { kind: 'request', driverId: 'd1' });
  assert.equal(v.d('d1').going, null);
  v.ok('c1', { kind: 'cancel' });
  v.pass(50, { d1: hall });
  const { record } = v.d('d1').advice ?? {};
  assert.deepEqual([record?.followed, record?.promised], [1, advice.best.waitMin]);
  assert.ok(record && record.found >= 4 && record.found <= 5, `${record?.found} minutes constatées`);
});

const greener = (name: string, grams: [number, number], score: number | null): Profile => ({
  ...(nadia as Extract<Profile, { role: 'driver' }>),
  name,
  car: { ...car, electric: grams[0] === 0 },
  facts: { grams, score, class: score && score > 85 ? 'expert' : null, green: 'gold', costKm: 12, social: 0.2 },
});

test('le client trie par prix, par émissions ou par conduite, et chaque proposition porte les trois', () => {
  const w = city();
  w.client('c1');
  w.driver('d1', { lat: 48.8785, lon: 2.341 }, greener('Diesel proche', [150, 40], 95));
  w.driver('d2', { lat: 48.872, lon: 2.352 }, greener('Électrique', [0, 10], 62));
  w.search('c1');
  const first = (by: 'price' | 'green' | 'smooth') => {
    w.ok('c1', { kind: 'sort', by });
    assert.equal(w.c('c1').search?.by, by);
    return w.c('c1').search?.proposals[0].name;
  };
  assert.deepEqual([first('price'), first('green'), first('smooth')], ['Diesel proche', 'Électrique', 'Diesel proche']);
  const [a, b] = [...(w.c('c1').search?.proposals ?? [])].sort((x, y) => x.carbon.total - y.carbon.total);
  assert.equal(a.carbon.direct, 0);
  assert.ok(b.carbon.total > 10 * a.carbon.total && a.points > b.points);
  assert.equal(a.drive?.value, 62);
  assert.ok(!JSON.stringify(w.c('c1')).includes('GK-482-RB'), 'la plaque attend la réservation');
});

test('chaque tri suit la valeur affichée ; à égalité, le moins cher passe devant', () => {
  const w = city();
  w.client('c1');
  const spots = [
    [48.8785, 2.341],
    [48.872, 2.352],
    [48.885, 2.335],
    [48.876, 2.36],
    [48.869, 2.343],
    [48.8835, 2.3505],
  ];
  const cars: [[number, number], number | null][] = [
    [[0, 9], 88],
    [[150, 40], 96],
    [[0, 13], 95],
    [[90, 24], null],
    [[0, 11], 95],
    [[180, 46], 71],
  ];
  cars.forEach(([grams, score], i) => {
    w.driver(`d${i}`, { lat: spots[i][0], lon: spots[i][1] }, greener(`Voiture ${i}`, grams, score));
    // La moitié des voitures rentre, avec des remises différentes. L'électrique la plus sobre, elle, vient au plein tarif.
    if ([2, 3, 5].includes(i)) w.ok(`d${i}`, { kind: 'openReturn', to: CLICHY, discount: 0.1 * i, maxDetourMin: 40 });
  });
  w.search('c1', undefined, CLICHY);
  const shown = (by: 'price' | 'green' | 'smooth') => {
    w.ok('c1', { kind: 'sort', by });
    return w.c('c1').search?.proposals ?? [];
  };
  const worth = {
    price: (p: Proposal) => p.price,
    green: (p: Proposal) => Math.round(p.carbon.total / 100),
    smooth: (p: Proposal) => -(p.drive?.value ?? -1),
  };
  for (const by of ['price', 'green', 'smooth'] as const) {
    const list = shown(by);
    assert.equal(list.length, 3, by);
    for (const [i, p] of list.entries()) {
      const next = list[i + 1];
      if (!next) break;
      const gap = worth[by](next) - worth[by](p);
      assert.ok(gap > 0 || (gap === 0 && next.price >= p.price), `${by} : ${p.name} avant ${next.name}`);
    }
  }
  // Trois électriques à quelques grammes près : la prévision ne prétend pas les distinguer, le prix décide.
  assert.ok(shown('green').every((p) => p.carbon.direct === 0));
  assert.equal(shown('smooth')[0].drive?.value, 96);
});

test('la note de conduite ne change ni l’ordre par défaut, ni les demandes reçues, ni leur prix', () => {
  const seen = (score: number | null) => {
    const w = city();
    w.client('c1');
    w.driver('d1', { lat: 48.8785, lon: 2.341 }, greener('Noté', [0, 10], score));
    w.driver('d2', { lat: 48.872, lon: 2.352 }, greener('Voisin', [0, 10], 80));
    w.search('c1');
    const order = w.c('c1').search?.proposals.map((p) => [p.name, p.price]);
    w.ok('c1', { kind: 'request' });
    return { order, received: w.d('d1').requests.map((r) => [r.price, r.net]) };
  };
  const good = seen(98);
  assert.equal(good.received.length, 1);
  // Une note basse, ou aucune note : même place, même demande, même prix.
  assert.deepEqual(seen(12), good);
  assert.deepEqual(seen(null), good);
});

/** Met Camille à bord de la voiture de Nadia, prête à rouler vers la place d'Italie. */
function aboard(options: Partial<WorldOptions> = {}) {
  const w = city(options);
  w.client('c1');
  w.driver('d1', { lat: 48.8785, lon: 2.341 });
  w.search('c1');
  w.ok('c1', { kind: 'request', driverId: 'd1' });
  w.ok('d1', { kind: 'take', requestId: w.d('d1').requests[0].id });
  w.drive('d1', straight({ lat: 48.8785, lon: 2.341 }, MARTYRS), 20);
  w.ok('c1', { kind: 'aboard' });
  return w;
}

test('à bord, le téléphone du passager prend le relais quand celui du chauffeur se tait', () => {
  const w = aboard();
  const t = new Track(straight(MARTYRS, ITALIE).line);
  const along = (part: number) => {
    const [lon, lat] = t.at(t.meters * part);
    return { lon, lat };
  };
  w.pass(4, { d1: along(0.05), c1: along(0.05) });
  assert.equal(w.c('c1').ride?.car?.by, 'driver', 'tant qu’il parle, le téléphone du chauffeur fait foi');
  // Il ouvre son guidage : plus aucune position. Celles du passager suffisent, pendant quatre minutes de route.
  for (let k = 1; k <= 48; k++) w.pass(5, { c1: along(0.05 + k * 0.012) });
  const car = w.c('c1').ride?.car;
  assert.equal(car?.by, 'client');
  assert.ok((car?.ageS ?? 99) <= 5 && (car?.meters ?? 0) > t.meters * 0.55);
  assert.equal(w.c('c1').ride?.safe.check, null, 'aucune question : la voiture avance comme prévu');
  assert.equal(w.d('d1').ride?.car?.by, 'client', 'le chauffeur retrouve sa course à jour en rouvrant l’application');
  // Il revient : son téléphone fait foi à nouveau.
  w.pass(5, { d1: along(0.65) });
  assert.equal(w.c('c1').ride?.car?.by, 'driver');
  // Les deux se taisent : là seulement, la question se pose.
  w.pass(130);
  assert.equal(w.c('c1').ride?.safe.check?.kind, 'silence');
  // Le passager arrive avec son seul téléphone : la course le sait.
  for (let k = 0; k <= 20; k++) w.pass(5, { c1: along(Math.min(1, 0.65 + k * 0.0175)) });
  assert.equal(w.c('c1').last?.state, 'done');
  assert.equal(w.c('c1').last?.awayM, 0);
});

test('un détour est vu, chiffré et recalculé ; le prix ne change pas', () => {
  const w = aboard();
  const price = w.c('c1').ride?.price;
  const west = { lat: 48.872, lon: 2.3 };
  w.drive('d1', straight(MARTYRS, west));
  const ride = w.c('c1').ride;
  assert.ok(ride?.guide, 'un nouvel itinéraire part de la position de la voiture');
  assert.ok((ride?.safe.extraM ?? 0) > 1_000, `${ride?.safe.extraM} m de plus`);
  assert.equal(ride?.safe.check?.kind, 'detour');
  assert.equal(ride?.price, price);
  // Le chauffeur explique, le passager lit et confirme.
  const check = ride?.safe.check?.id as string;
  w.ok('d1', { kind: 'explain', check, why: 'works' });
  assert.equal(w.c('c1').ride?.safe.check?.driver, 'works');
  w.no('d1', { kind: 'answer', check, says: 'fine' }, /objet/);
  w.ok('c1', { kind: 'answer', check, says: 'fine' });
  assert.equal(w.c('c1').ride?.safe.check, null);
});

test('l’inquiétude du passager et son alerte ne se voient jamais sur l’écran du chauffeur', () => {
  const w = aboard();
  const half = { lat: 48.86, lon: 2.3465 };
  w.drive('d1', straight(MARTYRS, half));
  w.pass(LIVE.stale + 260, { d1: half });
  const check = w.c('c1').ride?.safe.check;
  assert.equal(check?.kind, 'stop');
  w.ok('c1', { kind: 'answer', check: check?.id as string, says: 'worried' });
  assert.equal(w.c('c1').ride?.safe.check?.stage, 'worried');
  assert.equal(w.d('d1').ride?.safe.check?.stage, 'asked');
  w.ok('c1', { kind: 'alarm', level: 'danger' });
  assert.equal(w.c('c1').alarm?.level, 'danger');
  assert.equal(w.d('d1').alarm, null);
  assert.ok(!/worried|danger/.test(JSON.stringify(w.d('d1'))));
  const [signal] = w.world.signals();
  assert.ok(signal.t === 'alarm' && signal.rideId && signal.place, 'la position part avec l’alerte');
  // Le proche répond depuis son téléphone ; la réponse n'est comptée qu'une fois.
  w.ok('c1', { kind: 'noted', name: 'Sofia' });
  w.ok('c1', { kind: 'noted', name: 'Sofia' });
  assert.deepEqual(
    w.c('c1').alarm?.seen.map((s) => s.name),
    ['Sofia'],
  );
  assert.equal(w.world.signals().filter((s) => s.t === 'noted').length, 1);
  // Sous contrainte, l'écran se referme mais l'alerte reste ouverte pour les proches.
  w.ok('c1', { kind: 'calm', how: 'duress' });
  assert.equal(w.c('c1').alarm, null);
  assert.equal(w.world.people.get('c1')?.alarm?.duress, true);
});

test('une descente loin de la destination est notée au bilan, avec les vérifications de la course', () => {
  const w = aboard();
  w.drive('d1', straight(MARTYRS, { lat: 48.862, lon: 2.346 }));
  w.world.journal();
  w.ok('d1', { kind: 'finish' });
  const end = w.c('c1').last;
  assert.ok((end?.awayM ?? 0) > 3_000, `${end?.awayM} m`);
  assert.ok(end?.carbon && end.carbon.emptyM > 0 && end.carbon.direct === 0);
  assert.ok(end.points.some((p) => p.reason === 'zero'));
  const done = w.world.journal().find((s) => s.state === 'done');
  assert.equal(done?.safety?.awayM, end.awayM);
  assert.ok((done?.emptyM ?? 0) > 0);
});

test('deux personnes séparées par un incident ne se rencontrent plus', () => {
  const w = city();
  w.world.apart.add('c1|d1');
  w.client('c1');
  w.driver('d1', { lat: 48.8785, lon: 2.341 });
  w.search('c1');
  assert.equal(w.c('c1').search?.proposals.length, 0);
  w.ok('c1', { kind: 'request' });
  assert.equal(w.d('d1').requests.length, 0);
});

test('le service terminé rejoint le carnet de bord, et une vraie pause efface la fatigue', () => {
  const w = city();
  const at = { lat: 48.8785, lon: 2.341 };
  w.driver('d1', at);
  w.pass(900, { d1: at });
  assert.equal(w.d('d1').day.streakS, 900);
  w.ok('d1', { kind: 'pause' });
  const shifts = w.world.signals().filter((s) => s.t === 'shift');
  assert.equal(
    shifts.reduce((t, s) => t + s.onlineS, 0),
    900,
  );
  assert.equal(Math.max(...shifts.map((s) => s.longestS)), 900);
  const rest = (minutes: number) => {
    for (let i = 0; i < minutes * 2; i++) {
      w.world.alive('d1', w.now);
      w.pass(30);
    }
  };
  rest(10);
  assert.equal(w.d('d1').day.streakS, 900, 'dix minutes ne reposent pas');
  rest(6);
  assert.equal(w.d('d1').day.streakS, 0);
});

test('une annulation dit qui l’a décidée, pour prévenir l’autre', () => {
  for (const [who, by] of [
    ['c1', 'client'],
    ['d1', 'driver'],
  ] as const) {
    const w = city();
    w.driver('d1', NORD);
    w.client('c1');
    w.search('c1');
    w.ok('c1', { kind: 'request', driverId: 'd1' });
    w.ok('d1', { kind: 'take', requestId: w.d('d1').requests[0].id });
    w.ok(who, { kind: 'cancel' });
    assert.equal(w.world.journal().at(-1)?.by, by);
  }
});

test('un chauffeur qui rend la course relance la recherche du client, sans lui', () => {
  const w = city();
  w.driver('d1', NORD);
  w.driver('d2', NORD, { ...nadia, name: 'Karim' } as Profile);
  w.client('c1');
  w.search('c1');
  w.ok('c1', { kind: 'request', driverId: 'd1' });
  w.ok('d1', { kind: 'take', requestId: w.d('d1').requests[0].id });
  w.ok('d1', { kind: 'cancel' });
  assert.equal(w.c('c1').state, 'search');
  assert.deepEqual(
    w.c('c1').search!.proposals.map((p) => p.name),
    ['Karim'],
  );
  assert.equal(w.d('d1').state, 'free');
});

test('le prix confirmé est celui que le client a vu', () => {
  const w = city();
  w.driver('d1', NORD, nadia, returning);
  w.client('c1');
  w.search('c1');
  const seen = w.c('c1').search!.proposals[0].price;
  w.ok('d1', { kind: 'openReturn', to: IVRY, discount: 0, maxDetourMin: 12 });
  w.no('c1', { kind: 'request', driverId: 'd1', price: seen }, /prix vient de changer/);
  w.ok('c1', { kind: 'request', driverId: 'd1', price: w.c('c1').search!.proposals[0].price });
});

test('un client déjà conduit retrouve son chauffeur en tête', () => {
  const w = city();
  w.driver('d1', { lat: NORD.lat, lon: NORD.lon + 0.01 });
  w.driver('d2', NORD, { ...nadia, name: 'Karim' } as Profile);
  w.client('c1');
  w.search('c1');
  assert.equal(w.c('c1').search!.proposals[0].name, 'Karim');
  w.world.met.add('c1|d1');
  assert.deepEqual(
    w.c('c1').search!.proposals.map((p) => [p.name, p.known]),
    [
      ['Nadia', true],
      ['Karim', false],
    ],
  );
});

test('une course survit au redémarrage de l’hôte', () => {
  const w = city();
  w.driver('d1', NORD);
  w.client('c1');
  w.search('c1');
  w.ok('c1', { kind: 'request', driverId: 'd1' });
  w.ok('d1', { kind: 'take', requestId: w.d('d1').requests[0].id });
  const [saved] = w.world.journal();
  const again = city();
  again.world.resume(JSON.parse(JSON.stringify(saved)), camille, nadia, again.now);
  assert.equal(again.c('c1').ride!.price, saved.price);
  assert.equal(again.d('d1').state, 'approach');
  again.world.position('d1', NORD, again.now);
  again.ok('d1', { kind: 'here' });
  assert.equal(again.c('c1').ride!.state, 'arrived');
});

test('un retour est annoncé avant la fin de la course en cours', () => {
  const w = city();
  w.driver('d1', MARTYRS);
  w.client('c1');
  w.search('c1', MARTYRS, NORD);
  w.ok('c1', { kind: 'request', driverId: 'd1' });
  w.ok('d1', { kind: 'take', requestId: w.d('d1').requests[0].id });
  w.ok('d1', { kind: 'here' });
  w.ok('d1', { kind: 'start' });
  w.ok('d1', returning);
  const lines = (tiles(w, 'client', NORD) as Extract<CityTile, { role: 'client' }>[]).flatMap((t) => t.directions);
  assert.ok(lines[0].inMin > 1);
  w.client('c2', { lat: 48.879, lon: 2.356 });
  w.search('c2', { label: 'Gare de l’Est', lat: 48.8768, lon: 2.3592 }, ITALIE);
  const [p] = w.c('c2').search!.proposals;
  assert.equal(p.kind, 'return');
  assert.ok(p.waitMin > 1);
});
