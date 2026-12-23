import { type Address, distanceM, type Line, type Point } from '../domain/geo.ts';
import { PARAMS, type Tariff } from '../domain/params.ts';
import { price as fullPrice, sectorFloor, takeRate } from '../domain/pricing.ts';
import { cellCenter, cellOf, type LngLat, tileOf } from './grid.ts';
import type {
  CityTile,
  ClientView,
  DemandCell,
  Display,
  DriverRequest,
  DriverView,
  Me,
  Order,
  Place,
  Profile,
  Proposal,
  Realm,
  Reply,
  RideState,
  RideView,
  RouteInfo,
  Sponsor,
} from './protocol.ts';
import { Track } from './track.ts';

/** Durées et seuils du temps réel, en secondes sauf mention contraire. */
export const LIVE = {
  answer: 30,
  openRequest: 600,
  search: 600,
  door: 120,
  presence: 60,
  /** Âge au-delà duquel une position n'est plus proposée ni montrée. */
  stale: 45,
  late: 15,
  delay: 20,
  maxWaitMin: 15,
  proposals: 3,
  minCrowd: 5,
  /** Distance cachée au début d'une direction, et autour des adresses d'une course en cours. */
  blurM: 280,
  meetM: 150,
  costPerKm: 18,
} as const;

type Fix = { t: number; lon: number; lat: number };
type Person = {
  id: string;
  joined: number;
  seen: number;
  at: Point | null;
  fixT: number;
  heading: number | null;
  notice: { id: number; text: string } | null;
};
type Client = Person & {
  role: 'client';
  profile: Extract<Profile, { role: 'client' }>;
  state: ClientView['state'];
  search: { from: Address; to: Address; route: RouteInfo; since: number; sponsor: Sponsor | null; refused: Set<string> } | null;
  requestId: string | null;
  rideId: string | null;
};
type Driver = Person & {
  role: 'driver';
  profile: Extract<Profile, { role: 'driver' }>;
  state: DriverView['state'];
  direction: { to: Address; discount: number; maxDetourMin: number; line: Line | null } | null;
  rideId: string | null;
  alias: string;
  trail: Fix[];
  passed: Set<string>;
  day: DriverView['day'];
};
type Request = {
  id: string;
  clientId: string;
  driverId: string | null;
  proposal: Proposal | null;
  from: Address;
  to: Address;
  route: RouteInfo;
  price: number;
  sponsor: Sponsor | null;
  expiresAt: number;
};
type Ride = {
  id: string;
  clientId: string;
  driverId: string;
  kind: 'return' | 'direct';
  state: RideState;
  from: Address;
  to: Address;
  route: RouteInfo;
  track: Track;
  approach: RouteInfo | null;
  approachTrack: Track | null;
  price: number;
  sponsor: Sponsor | null;
  signal: number;
  meters: number;
  at: Partial<Record<RideState, number>>;
  doorUntil: number | null;
};
export type Finished = {
  ride: Pick<Ride, 'id' | 'clientId' | 'driverId' | 'kind' | 'from' | 'to' | 'price' | 'sponsor' | 'at'>;
  meters: number;
};

export type WorldOptions = {
  realm: Realm;
  display: Display;
  /** Trajet d'approche : calculé par le réseau embarqué en simulation, par un service en réel. */
  route: (a: Point, b: Point) => RouteInfo;
  /** Durée rapide entre deux points, pour comparer des dizaines de chauffeurs. */
  minutes?: (a: Point, b: Point) => number;
  random?: () => number;
  places?: Place[];
  /** Personnes déjà conduites par un chauffeur : elles le retrouvent en tête. */
  knows?: (clientId: string, driverId: string) => boolean;
  onFinish?: (f: Finished) => void;
};

const TAKE = takeRate('robert');
/** Vingt kilomètres à l'heure sur un trajet rallongé d'un tiers par les rues. */
const roughMinutes = (a: Point, b: Point) => (distanceM(a, b) * 1.35) / 333;
const half = (cents: number) => Math.ceil(cents / 50) * 50;
const ll = (p: Point): LngLat => [Number(p.lon.toFixed(5)), Number(p.lat.toFixed(5))];

/**
 * Le monde temps réel. Il reçoit des ordres, applique les règles et donne à chaque personne la vue qui lui revient.
 * Il ne connaît ni le réseau ni l'écran : le même code tourne sur le serveur, dans la simulation et chez l'organisateur d'un essai.
 */
export class World {
  readonly options: WorldOptions;
  private people = new Map<string, Client | Driver>();
  private requests = new Map<string, Request>();
  private rides = new Map<string, Ride>();
  private changed = new Set<string>();
  private counter = 0;
  private spent = new Map<string, number>();
  private random: () => number;
  private minutes: (a: Point, b: Point) => number;
  private shared: { now: number; clients: Map<string, CityTile>; drivers: Map<string, CityTile> } = {
    now: -1,
    clients: new Map(),
    drivers: new Map(),
  };

  constructor(options: WorldOptions) {
    this.options = options;
    this.random = options.random ?? Math.random;
    this.minutes = options.minutes ?? roughMinutes;
  }

  // Présence

  /** Un identifiant porte la marque de son monde : une simulation ne peut pas entrer dans le réel. */
  join(id: string, profile: Profile, now: number): void {
    if (id.startsWith('s-') !== (this.options.realm === 'simulation')) throw new Error('Identifiant étranger à ce monde');
    const known = this.people.get(id);
    if (known && known.role === profile.role) {
      known.seen = now;
      known.profile = profile as never;
      this.touch(id);
      return;
    }
    const person = { id, joined: now, seen: now, at: null, fixT: 0, heading: null, notice: null };
    if (profile.role === 'client')
      this.people.set(id, { ...person, role: 'client', profile, state: 'present', search: null, requestId: null, rideId: null });
    else
      this.people.set(id, {
        ...person,
        role: 'driver',
        profile,
        state: 'off',
        direction: null,
        rideId: null,
        alias: this.alias(),
        trail: [],
        passed: new Set(),
        day: { net: 0, rides: 0, returns: 0, onlineS: 0, emptyM: 0, paidM: 0 },
      });
    this.touch(id);
  }
  has = (id: string) => this.people.has(id);
  get size() {
    return this.people.size;
  }

  /** Départ volontaire ou connexion perdue trop longtemps. Une course en cours garde la personne. */
  leave(id: string): void {
    const p = this.people.get(id);
    if (!p || p.rideId) return;
    if (p.role === 'client') this.dropRequest(p);
    else this.freeRequests(id);
    this.people.delete(id);
    this.changed.delete(id);
  }

  alive(id: string, now: number): void {
    const p = this.people.get(id);
    if (p) p.seen = now;
  }

  position(id: string, at: Point, now: number, heading: number | null = null): boolean {
    const p = this.people.get(id);
    if (!p) return false;
    // Plus de 200 km/h entre deux mesures : la position est fausse, ou falsifiée.
    const limit = this.options.realm === 'simulation' ? 600 : 56;
    if (p.at && p.fixT && distanceM(p.at, at) > 150 + limit * Math.max(1, (now - p.fixT) / 1000)) return false;
    if (p.role === 'driver' && p.at) {
      const m = distanceM(p.at, at);
      const ride = p.rideId ? this.rides.get(p.rideId) : null;
      if (p.state !== 'off' && p.state !== 'pause') {
        if (ride?.state === 'onboard') p.day.paidM += m;
        else p.day.emptyM += m;
      }
    }
    p.at = { lat: at.lat, lon: at.lon };
    p.heading = heading;
    p.fixT = now;
    p.seen = now;
    if (p.role === 'driver') {
      p.trail.push({ t: now, lon: at.lon, lat: at.lat });
      while (p.trail.length > 2 && p.trail[1].t < now - LIVE.delay * 1000 - 5000) p.trail.shift();
    }
    const ride = p.rideId ? this.rides.get(p.rideId) : null;
    if (ride) this.advance(ride, p, now);
    return true;
  }

  // Ordres

  apply(id: string, order: Order, now: number): Reply {
    const p = this.people.get(id);
    if (!p) return no('Votre session a expiré. Rouvrez l’application.');
    p.seen = now;
    const reply = p.role === 'client' ? this.clientOrder(p, order, now) : this.driverOrder(p, order, now);
    if (reply.ok) this.touch(id);
    return reply;
  }

  private clientOrder(c: Client, o: Order, now: number): Reply {
    switch (o.kind) {
      case 'search': {
        if (c.state === 'ride') return no('Une course est déjà en cours.');
        this.dropRequest(c);
        c.search = {
          from: o.from,
          to: o.to,
          route: o.route,
          since: now,
          sponsor: this.sponsorFor(c.id, o.to),
          refused: new Set(),
        };
        c.state = 'search';
        return yes;
      }
      case 'forget': {
        if (c.state === 'ride') return no('Une course est déjà en cours.');
        this.dropRequest(c);
        c.search = null;
        c.state = 'present';
        return yes;
      }
      case 'request': {
        if (c.state !== 'search' || !c.search) return no('Choisissez d’abord une destination.');
        const proposal = o.driverId ? this.proposals(c, now, 12).find((x) => x.driverId === o.driverId) : null;
        if (o.driverId && !proposal) {
          this.touch(c.id);
          return no('Cette voiture vient de prendre quelqu’un d’autre.');
        }
        const { from, to, route, sponsor } = c.search;
        const r: Request = {
          id: this.id('d'),
          clientId: c.id,
          driverId: o.driverId ?? null,
          proposal: proposal ?? null,
          from,
          to,
          route,
          sponsor,
          price:
            proposal?.price !== undefined ? proposal.price + (sponsor?.amount ?? 0) : this.fare(PARAMS.defaultTariff, route, now),
          expiresAt: now + (o.driverId ? LIVE.answer : LIVE.openRequest) * 1000,
        };
        this.requests.set(r.id, r);
        c.requestId = r.id;
        c.state = 'request';
        this.warn(r);
        return yes;
      }
      case 'cancel': {
        if (c.state === 'request') {
          this.dropRequest(c);
          c.state = 'search';
          return yes;
        }
        const ride = c.rideId ? this.rides.get(c.rideId) : null;
        if (!ride || (ride.state !== 'approach' && ride.state !== 'arrived')) return no('Il n’y a rien à annuler.');
        this.tell(ride.driverId, `${c.profile.name} a annulé.`);
        this.close(ride, 'cancelled', now);
        return yes;
      }
      case 'aboard': {
        const ride = c.rideId ? this.rides.get(c.rideId) : null;
        if (ride?.state !== 'arrived') return no('La voiture n’est pas encore là.');
        this.board(ride, now);
        return yes;
      }
      case 'home': {
        const ride = c.rideId ? this.rides.get(c.rideId) : null;
        if (ride?.state !== 'door') return no('La course n’est pas terminée.');
        this.tell(ride.driverId, `${c.profile.name} est à l’intérieur.`);
        this.close(ride, 'done', now);
        return yes;
      }
      default:
        return no('Cette action appartient au chauffeur.');
    }
  }

  private driverOrder(d: Driver, o: Order, now: number): Reply {
    const ride = d.rideId ? this.rides.get(d.rideId) : null;
    switch (o.kind) {
      case 'online':
        if (ride) return no('Une course est en cours.');
        d.state = d.direction ? 'return' : 'free';
        return yes;
      case 'offline':
      case 'pause':
        if (ride) return no('Terminez d’abord la course en cours.');
        this.freeRequests(d.id);
        d.state = o.kind === 'pause' ? 'pause' : 'off';
        d.direction = null;
        return yes;
      case 'openReturn':
        d.direction = {
          to: o.to,
          discount: Math.min(0.5, Math.max(0, o.discount)),
          maxDetourMin: Math.min(30, Math.max(0, o.maxDetourMin)),
          line: o.line && o.line.length > 1 ? o.line : null,
        };
        if (!ride) d.state = 'return';
        this.refreshSearches();
        return yes;
      case 'closeReturn':
        d.direction = null;
        if (d.state === 'return') d.state = 'free';
        this.refreshSearches();
        return yes;
      case 'take': {
        const r = this.requests.get(o.requestId);
        if (!r || (r.driverId && r.driverId !== d.id)) return no('Un confrère vient de la prendre, ou le client a annulé.');
        if (ride || (d.state !== 'free' && d.state !== 'return')) return no('Passez en ligne pour prendre une course.');
        const c = this.people.get(r.clientId) as Client | undefined;
        if (!c || !d.at) return no('Votre position est inconnue.');
        this.begin(r, c, d, now);
        return yes;
      }
      case 'pass': {
        const r = this.requests.get(o.requestId);
        if (!r) return yes;
        d.passed.add(r.id);
        if (r.driverId === d.id) this.unanswered(r, now);
        return yes;
      }
      case 'here':
        if (ride?.state !== 'approach') return no('Aucune approche en cours.');
        this.reach(ride, now);
        return yes;
      case 'start':
        if (ride?.state !== 'arrived') return no('Signalez d’abord votre arrivée.');
        this.board(ride, now);
        return yes;
      case 'finish':
        if (ride?.state !== 'onboard') return no('Aucun client à bord.');
        this.land(ride, now);
        return yes;
      default:
        return no('Cette action appartient au client.');
    }
  }

  // Temps qui passe

  /** À appeler chaque seconde. */
  tick(now: number, elapsedS = 1): void {
    for (const p of this.people.values()) {
      if (p.role === 'driver') {
        if (p.state !== 'off' && p.state !== 'pause') p.day.onlineS += elapsedS;
      } else if (p.state === 'search' && p.search && now - p.search.since > LIVE.search * 1000) {
        p.search = null;
        p.state = 'present';
        this.touch(p.id);
      }
      if (now - p.seen > LIVE.presence * 1000 && !p.rideId) this.leave(p.id);
      else if (p.role === 'driver' ? p.state !== 'off' : p.state !== 'present') this.touch(p.id);
    }
    for (const r of [...this.requests.values()]) if (now >= r.expiresAt) this.unanswered(r, now);
    for (const r of this.rides.values()) if (r.state === 'door' && r.doorUntil && now >= r.doorUntil) this.doorTimeout(r, now);
  }

  /** Personnes dont la vue a changé depuis le dernier appel. */
  drain(): string[] {
    const list = [...this.changed];
    this.changed.clear();
    return list;
  }

  // Vues

  me(id: string, now: number): Me | null {
    const p = this.people.get(id);
    if (!p) return null;
    const ride = p.rideId ? this.rides.get(p.rideId) : null;
    if (p.role === 'client') {
      const s = p.search;
      const r = p.requestId ? this.requests.get(p.requestId) : null;
      const proposals = p.state === 'search' ? this.proposals(p, now) : [];
      return {
        role: 'client',
        state: p.state,
        search: s && {
          from: s.from,
          to: s.to,
          route: s.route,
          sponsor: s.sponsor,
          proposals,
          fromPrice: Math.max(0, this.fare(PARAMS.defaultTariff, s.route, now) - (s.sponsor?.amount ?? 0)),
        },
        request: r
          ? { proposal: r.proposal, expiresAt: r.expiresAt, seenBy: r.driverId ? 1 : this.near(r.from, now).length }
          : null,
        ride: ride ? this.rideView(ride, 'client', now) : null,
        notice: p.notice,
      };
    }
    return {
      role: 'driver',
      state: p.state,
      direction: p.direction && { ...p.direction, seenBy: this.lookingAlong(p, now) },
      requests: p.state === 'free' || p.state === 'return' ? this.requestsFor(p) : [],
      ride: ride ? this.rideView(ride, 'driver', now) : null,
      day: { ...p.day },
      notice: p.notice,
    };
  }

  /** Vue partagée d'une tuile. Calculée une fois par seconde, quel que soit le nombre de téléphones qui la regardent. */
  city(role: 'client' | 'driver', tile: string, now: number): CityTile {
    if (this.shared.now !== now) this.share(now);
    const set = role === 'client' ? this.shared.clients : this.shared.drivers;
    return (
      set.get(tile) ??
      (role === 'client' ? { role, tile, cars: [], directions: [], places: [] } : { role, tile, cells: [], totals: [0, 0, 0, 0] })
    );
  }

  private share(now: number): void {
    const clients = new Map<string, CityTile>();
    const drivers = new Map<string, CityTile>();
    const forClients = (tile: string) => {
      let t = clients.get(tile);
      if (!t) {
        t = { role: 'client', tile, cars: [], directions: [], places: [] };
        clients.set(tile, t);
      }
      return t as Extract<CityTile, { role: 'client' }>;
    };
    const demand = new Map<string, [number, number, number]>();
    const riding = new Map<string, number>();
    const count = (at: Point, slot: 0 | 1 | 2) => {
      const c = cellOf(at);
      const v = demand.get(c) ?? [0, 0, 0];
      v[slot]++;
      demand.set(c, v);
    };
    for (const p of this.people.values()) {
      if (p.role === 'client') {
        if (p.state === 'search' && p.search) count(p.search.from, 1);
        else if (p.state === 'request' && p.search) count(p.search.from, 2);
        else if (p.state === 'ride') {
          const at = p.at ?? (p.rideId ? this.rides.get(p.rideId)?.from : null);
          if (at) riding.set(tileOf(at), (riding.get(tileOf(at)) ?? 0) + 1);
        } else if (p.at) count(p.at, 0);
        continue;
      }
      if (p.state === 'off' || p.state === 'pause' || !p.at || now - p.fixT > LIVE.stale * 1000) continue;
      const free = !!p.profile.taxi && (p.state === 'free' || p.state === 'return');
      const car = this.publicCar(p, now, free);
      if (car) forClients(tileOf({ lon: car[1], lat: car[2] })).cars.push(car);
      const d = this.publicDirection(p, now);
      if (d) for (const t of new Set(d.line.map(([lon, lat]) => tileOf({ lon, lat })))) forClients(t).directions.push(d);
    }
    for (const place of this.options.places ?? []) forClients(tileOf({ lon: place.at[0], lat: place.at[1] })).places.push(place);
    for (const [cell, [present, searching, requesting]] of demand) {
      // Sous cinq personnes, un nombre pourrait désigner quelqu'un : il n'est pas publié.
      const shown: DemandCell = [cell, present >= LIVE.minCrowd ? present : 0, searching, requesting];
      const tile = tileOf(cellCenter(cell));
      let t = drivers.get(tile) as Extract<CityTile, { role: 'driver' }> | undefined;
      if (!t) {
        t = { role: 'driver', tile, cells: [], totals: [0, 0, 0, 0] };
        drivers.set(tile, t);
      }
      if (shown[1] || searching || requesting) t.cells.push(shown);
      t.totals[0] += present;
      t.totals[1] += searching;
      t.totals[2] += requesting;
    }
    for (const [tile, n] of riding) {
      let t = drivers.get(tile) as Extract<CityTile, { role: 'driver' }> | undefined;
      if (!t) {
        t = { role: 'driver', tile, cells: [], totals: [0, 0, 0, 0] };
        drivers.set(tile, t);
      }
      t.totals[3] += n;
    }
    this.shared = { now, clients, drivers };
  }

  private publicCar(d: Driver, now: number, free: boolean) {
    const { display } = this.options;
    if (display === 'directions' && !d.profile.taxi) return null;
    const ride = d.rideId ? this.rides.get(d.rideId) : null;
    // Une voiture qui transporte quelqu'un ne trahit ni l'adresse de départ ni celle d'arrivée.
    if (ride && d.at && (distanceM(d.at, ride.from) < LIVE.blurM || distanceM(d.at, ride.to) < LIVE.blurM)) return null;
    const late = display === 'exact' || free ? 0 : LIVE.delay * 1000;
    const { trail } = d;
    let i = trail.length - 1;
    while (i > 0 && trail[i].t > now - late) i--;
    const a = trail[i];
    if (!a) return null;
    const b = trail[i + 1] ?? this.aheadOf(d);
    return [d.alias, ...ll(a), ...ll(b), d.profile.car.electric ? 1 : 0, free ? 1 : 0] as [
      string,
      number,
      number,
      number,
      number,
      0 | 1,
      0 | 1,
    ];
  }

  private publicDirection(d: Driver, now: number) {
    if (!d.direction?.line) return null;
    const ride = d.rideId ? this.rides.get(d.rideId) : null;
    if (d.state !== 'return' && !(ride && (ride.state === 'onboard' || ride.state === 'door'))) return null;
    const track = new Track(d.direction.line);
    let from = 0;
    if (!ride && d.at) from = track.nearest([d.at.lon, d.at.lat]).meters;
    const line = track.slice(from + LIVE.blurM, track.meters);
    if (line.length < 2) return null;
    return {
      id: d.alias,
      line,
      toward: d.direction.to.label,
      inMin: ride ? this.remaining(ride, now) : 0,
      electric: d.profile.car.electric,
    };
  }

  // Propositions

  private near(from: Point, now: number): Driver[] {
    const out: Driver[] = [];
    for (const p of this.people.values()) {
      if (p.role !== 'driver' || !p.at || now - p.fixT > LIVE.stale * 1000) continue;
      if ((p.state === 'free' || p.state === 'return') && this.minutes(p.at, from) <= LIVE.maxWaitMin) out.push(p);
    }
    return out;
  }

  private fare(tariff: Tariff, route: RouteInfo, now: number) {
    return fullPrice({
      tariff,
      distanceM: route.meters,
      durationS: route.seconds,
      pickupAt: new Date(now).toISOString(),
      takeRate: TAKE,
    }).total;
  }
  /** Prix d'un retour : la remise du chauffeur, sans descendre sous les minimums du secteur. */
  private returnFare(full: number, discount: number, route: RouteInfo) {
    return Math.min(full, half(Math.max(full * (1 - discount), sectorFloor(route.meters, route.seconds, TAKE))));
  }

  proposals(c: Client, now: number, max: number = LIVE.proposals): Proposal[] {
    const s = c.search;
    if (!s) return [];
    const full = this.fare(PARAMS.defaultTariff, s.route, now);
    const help = s.sponsor?.amount ?? 0;
    const list: (Proposal & { rank: number })[] = [];
    for (const p of this.people.values()) {
      if (p.role !== 'driver' || !p.at || s.refused.has(p.id) || now - p.fixT > LIVE.stale * 1000) continue;
      const ride = p.rideId ? this.rides.get(p.rideId) : null;
      // Un chauffeur qui dépose quelqu'un bientôt peut déjà être proposé, s'il a ouvert son retour.
      const soon = ride && p.direction && (ride.state === 'onboard' || ride.state === 'door') ? this.remaining(ride, now) : null;
      if (soon === null && p.state !== 'free' && p.state !== 'return') continue;
      const start = soon === null ? p.at : ride!.to;
      const approach = (soon ?? 0) + this.minutes(start, s.from);
      if (approach > LIVE.maxWaitMin) continue;
      let kind: Proposal['kind'] = 'direct';
      let price = full;
      if (p.direction) {
        const empty = this.minutes(start, s.from) + this.minutes(s.to, p.direction.to) - this.minutes(start, p.direction.to);
        if (empty <= p.direction.maxDetourMin) {
          kind = 'return';
          price = this.returnFare(full, p.direction.discount, s.route);
        } else continue;
      }
      if (soon !== null && kind !== 'return') continue;
      const known = this.options.knows?.(c.id, p.id) ?? false;
      const { plate: _, ...car } = p.profile.car;
      list.push({
        driverId: p.id,
        name: p.profile.name,
        kind,
        price: Math.max(0, price - help),
        full,
        waitMin: Math.max(1, Math.round(approach)),
        toward: kind === 'return' ? p.direction!.to.label : null,
        car,
        note: p.profile.note ?? null,
        known,
        rank: price / 100 + approach * 0.6 - (known ? 4 : 0),
      });
    }
    list.sort((a, b) => a.rank - b.rank);
    // Au moins une voiture qui vient exprès, s'il y en a une : le client garde le choix entre prix et délai.
    const top = list.slice(0, max);
    const direct = list.find((x) => x.kind === 'direct');
    if (direct && max > 1 && !top.includes(direct)) top[top.length - 1] = direct;
    return top.map(({ rank: _, ...p }) => p);
  }

  private lookingAlong(d: Driver, now: number): number {
    let n = 0;
    for (const p of this.people.values())
      if (p.role === 'client' && p.state === 'search' && p.search && d.at && d.direction) {
        const s = p.search;
        if (
          now - s.since < LIVE.search * 1000 &&
          this.minutes(d.at, s.from) + this.minutes(s.to, d.direction.to) - this.minutes(d.at, d.direction.to) <=
            d.direction.maxDetourMin
        )
          n++;
      }
    return n;
  }

  private requestsFor(d: Driver): DriverRequest[] {
    if (!d.at) return [];
    const list: DriverRequest[] = [];
    for (const r of this.requests.values()) {
      const mine = r.driverId === d.id;
      if ((r.driverId && !mine) || d.passed.has(r.id)) continue;
      const approach = this.minutes(d.at, r.from);
      if (!mine && approach > LIVE.maxWaitMin) continue;
      const home = d.direction?.to ?? d.profile.home ?? null;
      const rideMin = r.route.seconds / 60;
      const tail = home ? this.minutes(r.to, home) : 8;
      const alone = home ? this.minutes(d.at, home) : 8;
      const net = Math.round(r.price * (1 - TAKE));
      const cost = ((approach + rideMin + tail - alone) / 60) * 20 * LIVE.costPerKm;
      const c = this.people.get(r.clientId);
      const hours = d.day.onlineS / 3600;
      const track = new Track(r.route.line);
      list.push({
        id: r.id,
        mine,
        kind: r.proposal?.kind ?? 'direct',
        name: c?.profile.name ?? 'Client',
        cell: cellOf(r.from),
        to: { ...r.to },
        line: track.slice(Math.min(LIVE.blurM, track.meters / 4), track.meters),
        meters: r.route.meters,
        price: r.price,
        net,
        approachMin: Math.max(1, Math.round(approach)),
        rideMin: Math.max(1, Math.round(rideMin)),
        extraMin: Math.round(approach + tail - alone),
        hourBefore: Math.round(d.day.net / Math.max(0.25, hours + alone / 60)),
        hourAfter: Math.round((d.day.net + net - cost) / Math.max(0.25, hours + (approach + rideMin + tail) / 60)),
        expiresAt: r.expiresAt,
      });
    }
    return list.sort((a, b) => Number(b.mine) - Number(a.mine) || b.hourAfter - a.hourAfter).slice(0, 8);
  }

  // Course

  private begin(r: Request, c: Client, d: Driver, now: number): void {
    this.requests.delete(r.id);
    const approach = this.options.route(d.at!, r.from);
    const ride: Ride = {
      id: this.id('c'),
      clientId: c.id,
      driverId: d.id,
      kind: r.proposal?.kind ?? 'direct',
      state: 'approach',
      from: r.from,
      to: r.to,
      route: r.route,
      track: new Track(r.route.line),
      approach,
      approachTrack: new Track(approach.line),
      price: r.price,
      sponsor: r.sponsor,
      signal: Math.floor(this.random() * 6),
      meters: 0,
      at: { approach: now },
      doorUntil: null,
    };
    this.rides.set(ride.id, ride);
    c.requestId = null;
    c.rideId = ride.id;
    c.state = 'ride';
    d.rideId = ride.id;
    d.state = 'approach';
    this.freeRequests(d.id);
    this.tell(c.id, `${d.profile.name} arrive.`);
    this.touch(c.id);
    this.touch(d.id);
    this.refreshSearches();
  }

  private advance(ride: Ride, who: Client | Driver, now: number): void {
    if (who.role !== 'driver' || !who.at) return;
    const track = ride.state === 'approach' ? ride.approachTrack : ride.state === 'onboard' ? ride.track : null;
    if (track) {
      const hit = track.nearest([who.at.lon, who.at.lat]);
      if (hit.offM > 90 && ride.state === 'approach') {
        // La voiture a pris un autre chemin : l'approche est recalculée depuis sa position.
        ride.approach = this.options.route(who.at, ride.from);
        ride.approachTrack = new Track(ride.approach.line);
        ride.meters = 0;
      } else ride.meters = hit.meters;
    }
    if (ride.state === 'approach' && distanceM(who.at, ride.from) < 35) this.reach(ride, now);
    else if (ride.state === 'onboard' && distanceM(who.at, ride.to) < 35 && ride.track.meters - ride.meters < 120)
      this.land(ride, now);
    this.touch(ride.clientId);
    this.touch(ride.driverId);
  }
  private reach(ride: Ride, now: number): void {
    ride.state = 'arrived';
    ride.at.arrived = now;
    (this.people.get(ride.driverId) as Driver).state = 'arrived';
    this.tell(ride.clientId, `${this.people.get(ride.driverId)!.profile.name} est là.`);
    this.touch(ride.driverId);
  }
  private board(ride: Ride, now: number): void {
    ride.state = 'onboard';
    ride.at.onboard = now;
    ride.meters = 0;
    (this.people.get(ride.driverId) as Driver).state = 'ride';
    this.touch(ride.clientId);
    this.touch(ride.driverId);
  }
  private land(ride: Ride, now: number): void {
    const c = this.people.get(ride.clientId) as Client | undefined;
    ride.at.door = now;
    ride.meters = ride.track.meters;
    if (ride.sponsor) this.spent.set(`${ride.sponsor.id}|${ride.clientId}|${new Date(now).toISOString().slice(0, 10)}`, now);
    if (c?.profile.doorCheck) {
      ride.state = 'door';
      ride.doorUntil = now + LIVE.door * 1000;
      this.touch(ride.clientId);
      this.touch(ride.driverId);
    } else this.close(ride, 'done', now);
  }
  private doorTimeout(ride: Ride, now: number): void {
    const c = this.people.get(ride.clientId) as Client | undefined;
    if (c)
      this.tell(c.id, c.profile.trusted ? `Sans réponse, ${c.profile.trusted} est prévenu.` : 'Votre chauffeur est reparti.');
    this.close(ride, 'done', now);
  }
  private close(ride: Ride, state: 'done' | 'cancelled', now: number): void {
    ride.state = state;
    ride.at[state] = now;
    const c = this.people.get(ride.clientId) as Client | undefined;
    const d = this.people.get(ride.driverId) as Driver | undefined;
    if (d) {
      if (state === 'done') {
        d.day.net += Math.round(ride.price * (1 - TAKE));
        d.day.rides++;
        if (ride.kind === 'return') d.day.returns++;
      }
      d.rideId = null;
      d.state = d.direction ? 'return' : 'free';
      this.touch(d.id);
    }
    if (c) {
      c.rideId = null;
      c.search = null;
      c.state = 'present';
      this.touch(c.id);
    }
    this.rides.delete(ride.id);
    if (state === 'done') this.options.onFinish?.({ ride, meters: ride.route.meters });
  }

  private remaining(ride: Ride, _now: number): number {
    if (ride.state === 'approach' && ride.approach && ride.approachTrack)
      return (ride.approach.seconds * Math.max(0, 1 - ride.meters / Math.max(1, ride.approachTrack.meters))) / 60;
    if (ride.state === 'onboard')
      return (ride.route.seconds * Math.max(0, 1 - ride.meters / Math.max(1, ride.track.meters))) / 60;
    if (ride.state === 'arrived') return ride.route.seconds / 60;
    return 0;
  }

  private rideView(ride: Ride, viewer: 'client' | 'driver', now: number): RideView {
    const c = this.people.get(ride.clientId) as Client | undefined;
    const d = this.people.get(ride.driverId) as Driver;
    const other = viewer === 'client' ? d : c;
    const close = ride.state === 'arrived' || (ride.state === 'approach' && !!d.at && distanceM(d.at, ride.from) < LIVE.meetM);
    const ahead = this.aheadOf(d);
    return {
      id: ride.id,
      state: ride.state,
      kind: ride.kind,
      price: ride.price,
      clientPays: Math.max(0, ride.price - (ride.sponsor?.amount ?? 0)),
      sponsor: ride.sponsor,
      from: ride.from,
      to: ride.to,
      route: ride.route,
      approach: ride.state === 'approach' ? ride.approach : null,
      car: d.at && {
        at: ll(d.at),
        ahead: ll(ahead),
        ageS: Math.max(0, Math.round((now - d.fixT) / 1000)),
        meters: Math.round(ride.meters),
      },
      minutes: Math.max(ride.state === 'approach' || ride.state === 'onboard' ? 1 : 0, Math.round(this.remaining(ride, now))),
      signal: ride.signal,
      other: {
        name: other?.profile.name ?? '',
        phone: other?.profile.phone ?? null,
        // La position du client n'est partagée que dans les derniers mètres, le temps de se trouver.
        at: viewer === 'driver' && close && c?.at ? ll(c.at) : null,
        car: viewer === 'client' ? d.profile.car : null,
      },
      doorUntil: ride.doorUntil,
      net: viewer === 'driver' ? Math.round(ride.price * (1 - TAKE)) : null,
    };
  }

  private aheadOf(d: Driver): Point {
    const ride = d.rideId ? this.rides.get(d.rideId) : null;
    const track = ride?.state === 'approach' ? ride.approachTrack : ride?.state === 'onboard' ? ride.track : null;
    if (track && ride) {
      const [lon, lat] = track.at(ride.meters + 30);
      return { lon, lat };
    }
    const [a, b] = d.trail.slice(-2);
    if (a && b && (a.lon !== b.lon || a.lat !== b.lat)) return { lon: b.lon + (b.lon - a.lon), lat: b.lat + (b.lat - a.lat) };
    return { lon: d.at!.lon, lat: d.at!.lat + 0.0002 };
  }

  // Outils

  private sponsorFor(clientId: string, to: Point): Sponsor | null {
    for (const p of this.options.places ?? []) {
      if (distanceM(to, { lon: p.at[0], lat: p.at[1] }) > 120) continue;
      const today = [...this.spent.keys()].some((k) => k.startsWith(`${p.id}|${clientId}|`));
      if (!today) return { id: p.id, name: p.name, amount: p.amount };
    }
    return null;
  }
  private dropRequest(c: Client): void {
    if (!c.requestId) return;
    const r = this.requests.get(c.requestId);
    this.requests.delete(c.requestId);
    c.requestId = null;
    if (r?.driverId) this.touch(r.driverId);
  }
  /** Le chauffeur n'est plus libre : ceux qui l'attendaient choisissent à nouveau. */
  private freeRequests(driverId: string): void {
    for (const r of [...this.requests.values()]) if (r.driverId === driverId) this.unanswered(r, 0);
  }
  private unanswered(r: Request, _now: number): void {
    this.requests.delete(r.id);
    const c = this.people.get(r.clientId) as Client | undefined;
    if (!c) return;
    c.requestId = null;
    c.state = 'search';
    if (r.driverId) {
      c.search?.refused.add(r.driverId);
      this.tell(c.id, `${r.proposal?.name ?? 'Ce chauffeur'} n’est pas disponible.`);
      this.touch(r.driverId);
    } else this.tell(c.id, 'Personne n’a répondu. Votre recherche continue.');
  }
  private warn(r: Request): void {
    if (r.driverId) this.touch(r.driverId);
    else
      for (const p of this.people.values())
        if (p.role === 'driver' && (p.state === 'free' || p.state === 'return')) this.touch(p.id);
  }
  private refreshSearches(): void {
    for (const p of this.people.values()) if (p.role === 'client' && p.state === 'search') this.touch(p.id);
  }
  private tell(id: string, text: string): void {
    const p = this.people.get(id);
    if (!p) return;
    p.notice = { id: ++this.counter, text };
    this.touch(id);
  }
  private touch(id: string): void {
    this.changed.add(id);
  }
  private id(prefix: string) {
    return `${this.options.realm === 'simulation' ? 's-' : ''}${prefix}${(++this.counter).toString(36)}${Math.floor(this.random() * 2 ** 40).toString(36)}`;
  }
  private alias() {
    return Math.floor(this.random() * 2 ** 40).toString(36);
  }
}
const yes: Reply = { ok: true };
const no = (reason: string): Reply => ({ ok: false, reason });
