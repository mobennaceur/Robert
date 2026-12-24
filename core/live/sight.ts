import { distanceM, type Point } from '../domain/geo.ts';
import { cellCenter, cellOf, headingOf, inTile, type LngLat, tileOf } from './grid.ts';
import {
  type ClientTile,
  type DemandCell,
  type DriverTile,
  ELECTRIC,
  type PublicCar,
  type PublicDirection,
  TAXI_FREE,
} from './protocol.ts';
import { type Driver, isLive, LIVE, remaining, type State } from './state.ts';

/** Ce que chacun voit de la ville. Aucune autre partie du code ne décide de ce qui sort. */
/** Au-delà, une tuile de six kilomètres serait illisible, et lourde pour un forfait mobile. */
const MOST = { cars: 40, directions: 20 };
/** Rayon dans lequel un chauffeur libre sert déjà un secteur. */
const ON_SPOT_M = 1_200;
export type CityTiles = {
  now: number;
  clients: Map<string, ClientTile>;
  drivers: Map<string, DriverTile>;
  /** Alvéoles où l'on cherche une voiture. Lues par chaque chauffeur libre, donc préparées une fois pour tous. */
  hot: { at: Point; searching: number; requesting: number; free: Driver[] }[];
};
export const emptyTile = (role: 'client' | 'driver', tile: string): ClientTile | DriverTile =>
  role === 'client' ? { role, tile, cars: [], directions: [], places: [] } : { role, tile, cells: [], totals: [0, 0, 0, 0] };

export function drawCity(s: State, now: number): CityTiles {
  const clients = new Map<string, ClientTile>();
  const drivers = new Map<string, DriverTile>();
  const forClients = (tile: string) => {
    const t = clients.get(tile) ?? (emptyTile('client', tile) as ClientTile);
    clients.set(tile, t);
    return t;
  };
  const forDrivers = (tile: string) => {
    const t = drivers.get(tile) ?? (emptyTile('driver', tile) as DriverTile);
    drivers.set(tile, t);
    return t;
  };
  /** Trois nombres par alvéole : simplement connectés, en recherche, avec une demande publiée. */
  const demand = new Map<string, [number, number, number]>();
  const count = (at: Point, slot: 0 | 1 | 2) => {
    const cell = cellOf(at);
    const v = demand.get(cell) ?? [0, 0, 0];
    v[slot]++;
    demand.set(cell, v);
  };
  for (const p of s.people.values()) {
    if (p.role === 'client') {
      if (p.state === 'ride') {
        const at = p.at ?? s.rides.get(p.rideId ?? '')?.from;
        if (at) forDrivers(tileOf(at)).totals[3]++;
      } else if (p.search) count(p.search.from, p.state === 'request' ? 2 : 1);
      else if (p.at) count(p.at, 0);
      continue;
    }
    if (p.state === 'off' || p.state === 'pause' || !isLive(p, now)) continue;
    const car = publicCar(s, p, now);
    if (car) {
      const { cars } = forClients(car.tile);
      if (cars.length < MOST.cars) cars.push(car.car);
    }
    const d = publicDirection(s, p);
    if (d)
      for (const t of p.direction?.tiles ?? []) {
        const { directions } = forClients(t);
        if (directions.length < MOST.directions) directions.push(d);
      }
  }
  for (const place of s.options.places ?? []) forClients(tileOf({ lon: place.at[0], lat: place.at[1] })).places.push(place);
  const hot: CityTiles['hot'] = [];
  for (const [cell, [present, searching, requesting]] of demand) {
    const at = cellCenter(cell);
    if (searching || requesting) {
      const free = s.drivers
        .around(at, ON_SPOT_M)
        .filter((d) => (d.state === 'free' || d.state === 'return') && distanceM(d.at as Point, at) < ON_SPOT_M);
      hot.push({ at, searching, requesting, free });
    }
    const t = forDrivers(tileOf(at));
    // Sous cinq personnes, un nombre pourrait désigner quelqu'un : il n'est pas publié par alvéole.
    const shown: DemandCell = [cell, present >= LIVE.minCrowd ? present : 0, searching, requesting];
    if (shown[1] || searching || requesting) t.cells.push(shown);
    t.totals[0] += present;
    t.totals[1] += searching;
    t.totals[2] += requesting;
  }
  return { now, clients, drivers, hot };
}

/**
 * Voiture telle que la ville la montre : sans nom, et avec vingt secondes de retard pour un VTC.
 * Sa place est calculée entre deux mesures, à l'instant exact du retard : elle avance donc d'un pas régulier.
 */
function publicCar(s: State, d: Driver, now: number): { tile: string; car: PublicCar } | null {
  const { display } = s.options;
  if (display === 'directions' && !d.profile.taxi) return null;
  const taxiFree = !!d.profile.taxi && (d.state === 'free' || d.state === 'return');
  const t = now - (display === 'exact' || taxiFree ? 0 : LIVE.delay * 1000);
  const { trail } = d;
  let i = trail.length - 1;
  while (i > 0 && trail[i].t > t) i--;
  const a = trail[i];
  // Un chauffeur qui vient de se connecter n'a pas encore de position assez ancienne : il n'est pas montré.
  if (!a || a.t > t) return null;
  const b = trail[i + 1];
  const k = b ? (t - a.t) / Math.max(1, b.t - a.t) : 0;
  const at = b ? { lon: a.lon + (b.lon - a.lon) * k, lat: a.lat + (b.lat - a.lat) * k } : a;
  // Une voiture ne trahit ni l'adresse de départ ni celle d'arrivée, pendant la course comme juste après.
  if (d.veil && now < d.veil.until && d.veil.ends.some((end) => distanceM(at, end) < LIVE.blurM)) return null;
  const { tile, x, y } = inTile(at);
  const toward = b && (b.lon !== a.lon || b.lat !== a.lat) ? b : aheadOf(s, d);
  const heading = headingOf([at.lon, at.lat], [toward.lon, toward.lat]);
  return { tile, car: [d.alias, x, y, heading, (d.profile.car.electric ? ELECTRIC : 0) + (taxiFree ? TAXI_FREE : 0)] };
}

function publicDirection(s: State, d: Driver): PublicDirection | null {
  const { direction } = d;
  if (!direction?.shown) return null;
  const ride = d.rideId ? s.rides.get(d.rideId) : null;
  const landing = ride && (ride.state === 'onboard' || ride.state === 'door');
  if (d.state !== 'return' && !landing) return null;
  const { shown } = direction;
  // Le début est retiré : la direction est annoncée, la position ne l'est pas.
  const done = ride ? 0 : shown.nearest([(d.at as Point).lon, (d.at as Point).lat]).meters;
  const from = done > 20 ? Math.round((done + LIVE.blurM) / 100) * 100 : 0;
  if (shown.meters - from < 300) return null;
  return {
    id: d.alias,
    line: shown.line,
    from,
    toward: direction.to.label,
    inMin: ride ? Math.round(remaining(ride)) : 0,
    electric: d.profile.car.electric,
  };
}

/** Point devant la voiture : il donne son cap. */
export function aheadOf(s: State, d: Driver): Point {
  const ride = d.rideId ? s.rides.get(d.rideId) : null;
  const track = ride?.state === 'approach' ? ride.approachTrack : ride?.state === 'onboard' ? ride.track : null;
  if (track && ride) {
    const [lon, lat]: LngLat = track.at(ride.meters + 30);
    return { lon, lat };
  }
  const [a, b] = d.trail.slice(-2);
  if (a && b && (a.lon !== b.lon || a.lat !== b.lat)) return { lon: 2 * b.lon - a.lon, lat: 2 * b.lat - a.lat };
  const at = d.at as Point;
  return { lon: at.lon, lat: at.lat + 0.0002 };
}
