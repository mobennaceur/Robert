import { type Address, distanceM, type Point } from '../domain/geo.ts';
import { proposals, requestsFor } from './market.ts';
import type { Network } from './network.ts';
import { CARS, NAMES, NOTES } from './people.ts';
import { GATES, PLACES } from './places.ts';
import type { Display, Order, Place, Profile, RouteInfo } from './protocol.ts';
import type { Client, Driver } from './state.ts';
import { Track } from './track.ts';
import { World } from './world.ts';

/** Tirage reproductible : la même ville à chaque ouverture, et des essais qui se rejouent à l'identique. */
export function dice(seed: number) {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Conducteur virtuel. Il lit sa situation comme un téléphone et envoie les mêmes ordres. */
type Cab = {
  id: string;
  home: Address;
  speed: number;
  /** Prochaine décision, à l'heure du monde. */
  think: number;
  line: unknown;
  track: Track | null;
  meters: number;
  answers: Map<string, number>;
};
type Passenger = { id: string; think: number; tries: number; stage: string };
export type SimulationOptions = {
  seed?: number;
  drivers?: number;
  clients?: number;
  start?: number;
  display?: Display;
  places?: Place[];
};

/**
 * Ville de simulation : des clients et des chauffeurs virtuels qui utilisent le vrai moteur et de vraies rues.
 * Elle porte ses propres identifiants et n'a aucun lien avec un serveur : rien de ce qu'elle produit ne peut entrer dans les données réelles.
 */
export class Simulation {
  readonly world: World;
  readonly network: Network;
  /** Accélération du temps. Elle s'arrête d'elle-même quand la personne doit décider. */
  pace = 6;
  now: number;
  private cabs = new Map<string, Cab>();
  private passengers = new Map<string, Passenger>();
  private player: { id: string; driven: Cab | null; calm: number } | null = null;
  private random: () => number;
  private count = 0;
  private size: { drivers: number; clients: number };

  constructor(network: Network, options: SimulationOptions = {}) {
    const { seed = 7, drivers = 42, clients = 150, start = Date.now(), display = 'network', places = [] } = options;
    this.network = network;
    this.random = dice(seed);
    this.size = { drivers, clients };
    this.now = start - 480_000;
    this.world = new World({
      realm: 'simulation',
      display,
      places,
      random: this.random,
      route: (a, b, done) => done(this.route(a, b)),
      minutes: (a, b) => (distanceM(a, b) / 1000) * 3.75,
    });
    for (let i = 0; i < drivers; i++) this.hire(i % 3 === 0);
    for (let i = 0; i < clients; i++) this.welcome();
    // La ville a déjà vécu huit minutes quand elle s'affiche : des courses sont en cours, des retours sont ouverts.
    for (let i = 0; i < 96; i++) this.advance(5);
    this.now = start;
  }

  route = (a: Point, b: Point): RouteInfo => {
    const r = this.network.route(a, b);
    return { line: r.line, meters: Math.max(1, r.meters), seconds: Math.max(30, r.seconds) };
  };

  /** La personne qui tient le téléphone. Si elle joue un chauffeur, sa voiture roule seule ; ses décisions restent les siennes. */
  adopt(id: string) {
    this.hand();
    const p = this.world.people.get(id);
    this.player = { id, calm: this.quiet(4), driven: null };
    if (p?.role === 'driver') this.player.driven = this.cab(id, p.profile.home ?? GATES[0]);
  }

  /** Le personnage quitté continue sa vie : il redevient virtuel, et sa course se termine normalement. */
  private hand() {
    const { player } = this;
    if (!player) return;
    if (player.driven) this.cabs.set(player.id, player.driven);
    else if (this.world.has(player.id)) this.passengers.set(player.id, { id: player.id, think: this.now, tries: 9, stage: '' });
    this.player = null;
  }

  /** Vitesse du moment : le temps reprend son cours normal quand une décision est attendue. */
  get speed(): number {
    const p = this.player && this.world.people.get(this.player.id);
    if (!p) return this.pace;
    if (p.role === 'client') {
      const ride = p.rideId ? this.world.rides.get(p.rideId) : null;
      const waits = p.state === 'search' || p.state === 'request' || ride?.state === 'arrived' || ride?.state === 'door';
      return waits ? 1 : this.pace;
    }
    if (p.state === 'arrived') return 1;
    return (p.state === 'free' || p.state === 'return') && requestsFor(this.world, p).length ? 1 : this.pace;
  }

  /** Avance de quelques secondes réelles. Rend le temps écoulé dans la simulation. */
  step(realS: number): number {
    const s = realS * this.speed;
    this.advance(s);
    return s;
  }
  private advance(s: number) {
    this.now += s * 1000;
    for (const c of [...this.cabs.values()]) this.drive(c, s);
    for (const p of [...this.passengers.values()]) this.live(p);
    if (this.player?.driven) this.move(this.player.driven, s);
    else if (this.player) this.carry(this.player.id);
    if (this.player) this.stage(this.player);
    if (this.cabs.size < this.size.drivers && this.random() < 0.08 * s) this.hire(false);
    if (this.passengers.size < this.size.clients && this.random() < 0.15 * s) this.welcome();
  }

  /** À bord, le téléphone du client se déplace avec la voiture. */
  private carry(id: string) {
    const ride = this.world.rides.get(this.world.people.get(id)?.rideId ?? '');
    const at = ride?.state === 'onboard' || ride?.state === 'door' ? this.world.people.get(ride.driverId)?.at : null;
    if (at) this.world.position(id, at, this.now);
  }

  // Tirages

  private between = (a: number, b: number) => a + (b - a) * this.random();
  private pick = <T>(list: readonly T[]): T => list[Math.floor(this.random() * list.length)];
  private somewhere = () => this.network.point(Math.floor(this.random() * this.network.size));
  private around(center: Point, radiusM: number): Point {
    const a = this.between(0, 2 * Math.PI);
    const r = radiusM * Math.sqrt(this.random());
    const p = { lat: center.lat + (Math.sin(a) * r) / 111_320, lon: center.lon + (Math.cos(a) * r) / 73_200 };
    return this.network.point(this.network.nearest(p));
  }
  private send = (id: string, order: Order, route?: RouteInfo) => this.world.apply(id, order, this.now, route).ok;

  // Chauffeurs

  private cab = (id: string, home: Address): Cab => ({
    id,
    home,
    speed: this.between(5.4, 7.6),
    think: this.now + this.between(60, 900) * 1000,
    line: null,
    track: null,
    meters: 0,
    answers: new Map(),
  });
  private hire(returning: boolean) {
    const n = this.count++;
    const id = `s-ch${n}`;
    const home = GATES[n % GATES.length];
    const car = CARS[n % CARS.length];
    const letters = 'ABCDEFGHJKLMNPQRSTVWXYZ';
    const two = () => letters[Math.floor(this.random() * 23)];
    // La lettre U n'est jamais attribuée en France : ces plaques ne peuvent appartenir à personne.
    const plate = `${two()}U-${Math.floor(this.between(100, 999))}-${two()}${two()}`;
    const note = this.random() < 0.6 ? this.pick(NOTES) : undefined;
    this.world.join(
      id,
      { role: 'driver', name: NAMES.drivers[n % NAMES.drivers.length], car: { ...car, plate }, home, note },
      this.now,
    );
    let at = this.somewhere();
    while (distanceM(at, home) < 2500) at = this.somewhere();
    this.world.position(id, at, this.now);
    this.send(id, { kind: 'online' });
    const cab = this.cab(id, home);
    if (returning) this.goHome(cab);
    this.cabs.set(id, cab);
  }
  private goHome = (c: Cab) =>
    this.send(c.id, {
      kind: 'openReturn',
      to: c.home,
      discount: this.pick([0.25, 0.3, 0.3, 0.35]),
      maxDetourMin: this.pick([8, 10, 12, 15]),
    });

  /** Fait rouler une voiture sur le tracé de sa situation, ou la laisse garée. */
  private move(c: Cab, s: number): Driver | null {
    const d = this.world.people.get(c.id);
    if (d?.role !== 'driver' || !d.at) return null;
    const ride = d.rideId ? this.world.rides.get(d.rideId) : null;
    const line =
      ride?.state === 'approach'
        ? ride.approach.line
        : ride?.state === 'onboard'
          ? ride.route.line
          : ride
            ? null
            : d.direction?.line;
    if (line !== c.line) {
      c.line = line;
      c.track = line ? new Track(line) : null;
      c.meters = c.track ? c.track.nearest([d.at.lon, d.at.lat]).meters : 0;
    }
    if (!c.track) {
      this.world.position(c.id, d.at, this.now);
      return d;
    }
    c.meters = Math.min(c.track.meters, c.meters + c.speed * s);
    const [lon, lat] = c.track.at(c.meters);
    this.world.position(c.id, { lon, lat }, this.now);
    return d;
  }

  private drive(c: Cab, s: number) {
    const before = this.world.people.get(c.id) as Driver | undefined;
    const wasReturning = before?.state === 'return';
    const d = this.move(c, s);
    if (!d) return void this.cabs.delete(c.id);
    if (wasReturning && d.state === 'free') {
      // Rentré chez lui : sa journée est finie, un autre chauffeur prendra la route.
      this.send(c.id, { kind: 'offline' });
      this.world.leave(c.id);
      this.cabs.delete(c.id);
      return;
    }
    if (d.state === 'arrived') {
      const ride = this.world.rides.get(d.rideId ?? '');
      if (ride && this.now - (ride.at.arrived ?? 0) > 75_000) this.send(c.id, { kind: 'start' });
      return;
    }
    // La moitié des chauffeurs annoncent leur retour avant d'avoir déposé leur client.
    if (d.state === 'ride' && !d.direction && c.think < this.now) {
      c.think = this.now + 600_000;
      if (this.random() < 0.5) this.goHome(c);
    }
    if (d.state !== 'free' && d.state !== 'return') return;
    for (const r of requestsFor(this.world, d)) {
      const at = c.answers.get(r.id);
      if (at === undefined) c.answers.set(r.id, this.now + this.between(3, 9) * 1000);
      else if (at < this.now) {
        c.answers.clear();
        const yes = this.random() < (r.kind === 'return' ? 0.92 : 0.84);
        if (this.send(c.id, yes ? { kind: 'take', requestId: r.id } : { kind: 'pass', requestId: r.id }) && yes)
          c.think = this.now + this.between(200, 900) * 1000;
        return;
      }
    }
    if (d.state === 'free' && c.think < this.now) this.goHome(c);
  }

  // Clients

  private welcome(at?: Point): Passenger {
    const n = this.count++;
    const id = `s-cl${n}`;
    // Quatre personnes sur dix se trouvent près de quelques lieux animés.
    const from =
      at ??
      (this.random() < 0.42 ? this.around(PLACES[(Math.floor(this.random() * 6) * 7) % PLACES.length], 420) : this.somewhere());
    this.world.join(
      id,
      { role: 'client', name: NAMES.clients[n % NAMES.clients.length], doorCheck: this.random() < 0.3 },
      this.now,
    );
    this.world.position(id, from, this.now);
    const p = { id, think: this.now + this.between(30, 1500) * 1000, tries: 0, stage: 'present' };
    this.passengers.set(id, p);
    return p;
  }

  private destination(from: Point, min = 1800, max = 8500): Address {
    for (;;) {
      const to = this.random() < 0.3 ? this.pick(GATES) : this.pick(PLACES);
      const d = distanceM(from, to);
      if (d > min && d < max) return to;
    }
  }
  private search(id: string, to: Address) {
    const at = this.world.people.get(id)?.at as Point;
    const near = PLACES.find((x) => distanceM(x, at) < 900);
    const from = { label: near ? `Secteur ${near.label}` : 'Point de départ', ...at };
    return this.send(id, { kind: 'search', from, to }, this.route(from, to));
  }

  private live(p: Passenger) {
    const c = this.world.people.get(p.id) as Client | undefined;
    if (!c) return void this.passengers.delete(p.id);
    this.world.alive(p.id, this.now);
    const ride = c.rideId ? this.world.rides.get(c.rideId) : null;
    const stage = ride ? ride.state : c.state;
    if (stage !== p.stage) {
      const ended = stage === 'present' && p.stage !== 'search' && p.stage !== 'request';
      p.stage = stage;
      p.think =
        this.now +
        (stage === 'present' ? this.between(60, 1500) : stage === 'search' ? this.between(30, 200) : this.between(3, 14)) * 1000;
      if (ended) {
        this.world.leave(p.id);
        this.passengers.delete(p.id);
        return;
      }
    }
    if (p.think > this.now) return;
    p.think = this.now + this.between(6, 16) * 1000;
    if (stage === 'present') this.search(p.id, this.destination(c.at as Point));
    else if (stage === 'arrived') this.send(p.id, { kind: 'aboard' });
    else if (stage === 'door') this.send(p.id, { kind: 'home' });
    else if (stage === 'search') this.decide(p, c);
  }
  /** Beaucoup regardent, peu réservent : une recherche sur huit devient une demande. */
  private decide(p: Passenger, c: Client) {
    p.tries++;
    const list = proposals(this.world, c, this.now).filter((x) => x.driverId !== this.player?.id);
    if (this.random() > 0.13 && p.tries < 9) {
      this.send(p.id, { kind: 'forget' });
      return;
    }
    p.tries = 10;
    if (list.length) this.send(p.id, { kind: 'request', driverId: list[this.random() < 0.7 ? 0 : list.length - 1].driverId });
    else this.send(p.id, this.random() < 0.6 ? { kind: 'request' } : { kind: 'forget' });
  }

  // Mise en situation de la personne qui joue

  /** Un répit compté en secondes réelles : même en temps accéléré, la personne a le temps de lire son écran. */
  private quiet = (realS: number) => this.now + realS * 1000 * this.pace;

  /** Un chauffeur qui essaie l'application reçoit une demande plausible au bout de quelques secondes, dans le sens de son retour s'il en a un. */
  private stage(player: { id: string; calm: number }) {
    const d = this.world.people.get(player.id);
    if (d?.role !== 'driver' || !d.at || (d.state !== 'free' && d.state !== 'return')) {
      player.calm = this.quiet(9);
      return;
    }
    if (requestsFor(this.world, d).length) player.calm = this.quiet(9);
    if (player.calm > this.now) return;
    player.calm = this.quiet(5);
    const p = this.welcome(this.around(d.at, 900));
    const from = this.world.people.get(p.id)?.at as Point;
    const home = d.direction?.to;
    const near = home && [...PLACES].filter((x) => distanceM(from, x) > 1500 && distanceM(x, home) < distanceM(from, home) * 0.6);
    this.search(p.id, near?.length ? this.pick(near) : this.destination(from, 2500, 6500));
    p.stage = 'search';
    if (this.send(p.id, { kind: 'request', driverId: player.id })) p.stage = 'request';
  }

  /** Profil tiré au hasard, pour la personne qui essaie l'application comme chauffeur. */
  static driverProfile(name: string, home: Address): Profile {
    return {
      role: 'driver',
      name,
      home,
      car: { model: 'Renault Mégane', color: 'bleue', plate: 'GU-482-RB', electric: true, seats: 4 },
    };
  }
}
