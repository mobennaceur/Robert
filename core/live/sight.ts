import { distanceM, type Point } from '../domain/geo.ts';
import { cellCenter, cellOf, type LngLat, tileOf } from './grid.ts';
import type { ClientTile, DemandCell, DriverTile, PublicCar, PublicDirection } from './protocol.ts';
import { type Driver, isLive, LIVE, ll, remaining, type State } from './state.ts';

/** Ce que chacun voit de la ville. Aucune autre partie du code ne décide de ce qui sort. */
/** Au-delà, une tuile serait illisible et lourde à transmettre. */
const MOST_CARS = 80;
export type CityTiles = { now: number; clients: Map<string, ClientTile>; drivers: Map<string, DriverTile> };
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
      const { cars } = forClients(tileOf({ lon: car[1], lat: car[2] }));
      if (cars.length < MOST_CARS) cars.push(car);
    }
    const d = publicDirection(s, p);
    if (d) for (const t of new Set(d.line.map(([lon, lat]) => tileOf({ lon, lat })))) forClients(t).directions.push(d);
  }
  for (const place of s.options.places ?? []) forClients(tileOf({ lon: place.at[0], lat: place.at[1] })).places.push(place);
  for (const [cell, [present, searching, requesting]] of demand) {
    const t = forDrivers(tileOf(cellCenter(cell)));
    // Sous cinq personnes, un nombre pourrait désigner quelqu'un : il n'est pas publié par alvéole.
    const shown: DemandCell = [cell, present >= LIVE.minCrowd ? present : 0, searching, requesting];
    if (shown[1] || searching || requesting) t.cells.push(shown);
    t.totals[0] += present;
    t.totals[1] += searching;
    t.totals[2] += requesting;
  }
  return { now, clients, drivers };
}

function publicCar(s: State, d: Driver, now: number): PublicCar | null {
  const { display } = s.options;
  if (display === 'directions' && !d.profile.taxi) return null;
  const ride = d.rideId ? s.rides.get(d.rideId) : null;
  const at = d.at as Point;
  // Une voiture en course ne trahit ni l'adresse de départ ni celle d'arrivée.
  if (ride && (distanceM(at, ride.from) < LIVE.blurM || distanceM(at, ride.to) < LIVE.blurM)) return null;
  const taxiFree = !!d.profile.taxi && (d.state === 'free' || d.state === 'return');
  const late = display === 'exact' || taxiFree ? 0 : LIVE.delay * 1000;
  const { trail } = d;
  let i = trail.length - 1;
  while (i > 0 && trail[i].t > now - late) i--;
  if (!trail[i]) return null;
  const next = trail[i + 1] ?? aheadOf(s, d);
  return [d.alias, ...ll(trail[i]), ...ll(next), d.profile.car.electric ? 1 : 0, taxiFree ? 1 : 0];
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
