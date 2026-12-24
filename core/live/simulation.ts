import { type Address, distanceM, type Line, type Point } from '../domain/geo.ts';
import { score } from '../drive/score.ts';
import { analyse, blank, type Drive, type Recording } from '../drive/session.ts';
import { Pilot, STYLES } from '../drive/style.ts';
import { energyCard, gramsPerKm } from '../green/carbon.ts';
import { greenStanding } from '../green/levels.ts';
import { SOCIAL } from '../life/costs.ts';
import { type Happening, SHARE } from '../life/position.ts';
import { WATCH } from '../safe/watch.ts';
import { limitsOn, pastOf, styleOf } from './habits.ts';
import { proposals, requestsFor } from './market.ts';
import type { Network } from './network.ts';
import { CARS, NAMES, NOTES, SPECS } from './people.ts';
import { GATES, PLACES } from './places.ts';
import type { CarCard, Display, DriverFacts, Order, Place, Profile, RouteInfo } from './protocol.ts';
import type { Client, Driver, Ride } from './state.ts';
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
  /** Conduite, de 0, très souple, à 3, très pressée. */
  mood: number;
  /** Voiture regardée par la personne : elle roule seconde par seconde, et son téléphone mesure sa conduite. */
  pilot: Pilot | null;
  log: Recording;
  /** Fraction de seconde pas encore roulée, et course à laquelle la mesure appartient. */
  spare: number;
  ride: string | null;
  /** Situation provoquée : arrêt, téléphone muet, détour. Dans un tunnel, celui du passager se tait aussi. */
  halt: number;
  mute: number;
  tunnel: boolean;
  forced: Line | null;
  /** Moment où ce conducteur répond à une vérification. */
  answerAt: number;
};
type Passenger = { id: string; think: number; tries: number; stage: string };
/** Situation que la personne provoque pour éprouver la veille de la course. */
export type Trouble = 'detour' | 'stop' | 'phone' | 'silence' | 'early';
export type Gauge = { kmh: number; limit: { kmh: number; sure: 'documented' | 'assumed' } | null };
export type SimulationOptions = {
  seed?: number;
  drivers?: number;
  clients?: number;
  start?: number;
  display?: Display;
  places?: Place[];
  happenings?: Happening[];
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
  /** Jusqu'à cette heure, le temps s'accélère : une situation provoquée se voit en quelques secondes. */
  private rush = 0;
  /** Une conduite vient d'être mesurée. L'hôte l'enregistre. */
  onDrive: (driverId: string, drive: Drive, rideId: string | null) => void = () => undefined;
  /** Vitesse de la voiture regardée, et limitation de la rue. */
  gauge: Gauge | null = null;

  constructor(network: Network, options: SimulationOptions = {}) {
    const { seed = 7, drivers = 42, clients = 150, start = Date.now(), display = 'network', places = [], happenings } = options;
    this.network = network;
    this.random = dice(seed);
    this.size = { drivers, clients };
    this.now = start - 480_000;
    this.world = new World({
      realm: 'simulation',
      display,
      places,
      happenings,
      random: this.random,
      route: (a, b, done) => done(this.route(a, b)),
      minPerKm: 3.75,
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
    this.player = { id, calm: this.quiet(6), driven: null };
    if (p?.role === 'driver') this.player.driven = this.cabs.get(id) ?? this.cab(id, p.profile.home ?? GATES[0], 1.25);
    // Un personnage repris cesse d'être virtuel.
    this.cabs.delete(id);
    this.passengers.delete(id);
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
    const ride = p.rideId ? this.world.rides.get(p.rideId) : null;
    const check = ride?.watch?.check;
    if (p.alarm && !p.alarm.duress) return 1;
    if (check && (check.stage === 'asked' || check.stage === 'again') && !(p.role === 'driver' && check.driver)) return 1;
    if (this.rush > this.now) return Math.max(this.pace, 24);
    if (p.role === 'client') {
      const waits = p.state === 'search' || p.state === 'request' || ride?.state === 'arrived' || ride?.state === 'door';
      return waits ? 1 : this.pace;
    }
    if (p.state === 'arrived') return 1;
    if ((p.state === 'free' || p.state === 'return') && requestsFor(this.world, p).length) return 1;
    // Rejoindre un secteur conseillé, puis y attendre : rien à décider, le temps passe plus vite.
    return p.going ? Math.max(this.pace, 16) : this.pace;
  }

  /** Voiture que la personne regarde : la sienne, ou celle qui vient la chercher et la conduit. */
  private get watched(): Cab | null {
    if (!this.player) return null;
    if (this.player.driven) return this.player.driven;
    const ride = this.world.rides.get(this.world.people.get(this.player.id)?.rideId ?? '');
    return ride ? (this.cabs.get(ride.driverId) ?? null) : null;
  }

  /** Provoque une situation sur la course en cours. La veille, elle, ne sait pas que c'est un essai. */
  provoke(what: Trouble): string | null {
    const c = this.watched;
    const ride = c && this.world.rides.get(this.world.people.get(c.id)?.rideId ?? '');
    if (!c || ride?.state !== 'onboard') return 'Il faut être à bord pour essayer.';
    const left = ride.track.meters - ride.meters;
    if (ride.meters < 300 || left < 600)
      return 'Trop près du départ ou de l’arrivée. Attendez un peu, ou reprenez un trajet plus long.';
    if (what === 'early') return this.send(c.id, { kind: 'finish' }) ? null : 'La course ne peut pas s’arrêter maintenant.';
    if (what === 'detour') {
      const line = this.wander(ride, c);
      if (!line) return 'Aucun détour possible ici. Attendez la prochaine rue.';
      c.forced = line;
      this.rush = this.now + 240_000;
    } else if (what === 'stop') {
      c.halt = this.now + 1_500_000;
      this.rush = this.now + (WATCH.stop.seconds + 30) * 1000;
    } else if (what === 'phone') {
      // Le chauffeur ouvre son guidage, ou son téléphone s'éteint. Celui du passager continue.
      c.mute = this.now + 1_500_000;
      this.rush = this.now + 25_000;
    } else {
      c.mute = this.now + 1_500_000;
      c.tunnel = true;
      this.rush = this.now + (WATCH.silence.seconds + 30) * 1000;
    }
    return null;
  }
  /** Un vrai détour : par un point écarté de la route, avec au moins un kilomètre de plus. */
  private wander(ride: Ride, c: Cab): Line | null {
    const at = this.world.people.get(c.id)?.at as Point;
    const left = ride.track.meters - ride.meters;
    const away = Math.atan2(ride.to.lat - at.lat, (ride.to.lon - at.lon) * 0.658);
    let best: { line: Line; extra: number } | null = null;
    for (const turn of [1.5, -1.5, 2.1, -2.1])
      for (const r of [900, 1300]) {
        const p = {
          lat: at.lat + (Math.sin(away + turn) * r) / 111_320,
          lon: at.lon + (Math.cos(away + turn) * r) / 73_200,
        };
        const [a, b] = [this.network.route(at, p), this.network.route(p, ride.to)];
        const extra = a.meters + b.meters - left;
        if (a.meters < 500 || extra < 1100 || extra > 5000 || (best && extra >= best.extra)) continue;
        best = { line: [...a.line, ...b.line.slice(1)], extra };
      }
    return best?.line ?? null;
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
    if (this.player?.driven) {
      this.move(this.player.driven, s);
      this.carry(this.player.driven, this.passengerOf(this.player.id));
    } else if (this.player) this.carry(this.watched, this.player.id);
    if (this.player) this.stage(this.player);
    for (const h of this.world.options.happenings ?? []) {
      // Une sortie de spectacle remplit la rue de gens qui veulent rentrer.
      if (this.now < h.from || this.now > h.to || !h.people) continue;
      if (this.random() < ((h.people * SHARE[h.kind]) / ((h.to - h.from) / 1000)) * s) this.welcome(this.around(h.at, 260), true);
    }
    if (this.cabs.size < this.size.drivers && this.random() < 0.08 * s) this.hire(false);
    if (this.passengers.size < this.size.clients && this.random() < 0.15 * s) this.welcome();
  }

  private passengerOf = (driverId: string) =>
    this.world.rides.get(this.world.people.get(driverId)?.rideId ?? '')?.clientId ?? null;
  /** À bord, le téléphone du passager se déplace avec la voiture, même quand celui du chauffeur se tait. */
  private carry(c: Cab | null, id: string | null) {
    const p = this.world.people.get(id ?? '');
    const ride = this.world.rides.get(p?.rideId ?? '');
    if (!p || !c || c.tunnel || (ride?.state !== 'onboard' && ride?.state !== 'door')) return;
    const at = c.track?.at(c.meters);
    const p0 = at ? { lon: at[0], lat: at[1] } : this.world.people.get(c.id)?.at;
    if (p0) this.world.position(p.id, p0, this.now);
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

  private cab = (id: string, home: Address, mood: number): Cab => ({
    id,
    home,
    mood,
    pilot: null,
    log: blank(),
    spare: 0,
    ride: null,
    halt: 0,
    mute: 0,
    tunnel: false,
    forced: null,
    answerAt: 0,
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
    const mood = this.between(0.2, 1.9) + (this.random() < 0.18 ? 0.8 : 0);
    this.world.join(
      id,
      {
        role: 'driver',
        name: NAMES.drivers[n % NAMES.drivers.length],
        car: { ...car, plate },
        home,
        note,
        facts: this.factsFor(car, mood),
      },
      this.now,
    );
    let at = this.somewhere();
    while (distanceM(at, home) < 2500) at = this.somewhere();
    this.world.position(id, at, this.now);
    this.send(id, { kind: 'online' });
    const cab = this.cab(id, home, mood);
    if (returning) this.goHome(cab);
    this.cabs.set(id, cab);
  }
  /** Ce que la carte montre d'un chauffeur virtuel : tout est calculé par les moteurs, à partir de son passé et de sa voiture. */
  private factsFor(car: Omit<CarCard, 'plate'>, mood: number): DriverFacts {
    // Un sur dix débute : trop peu de kilomètres pour afficher un score.
    const past = pastOf(mood, this.random() < 0.1 ? 60 : Math.round(this.between(140, 1_900)));
    const drive = score(past.exposure, past.events);
    const g = gramsPerKm(energyCard({ energy: car.energy ?? 'thermal', ...SPECS[car.model] }));
    const paidM = this.between(250, 3_200) * 1000;
    const emptyM = paidM * this.between(0.3, 0.85);
    const all = paidM + emptyM;
    return {
      grams: [g.direct, g.upstream],
      score: drive.provisional ? null : drive.value,
      class: drive.class,
      green: greenStanding({
        paidM,
        emptyM,
        zeroM: car.electric ? all : 0,
        grams: (g.total * all) / 1000,
        verified: true,
      }).level,
      costKm: car.electric ? 11 : 17,
      social: SOCIAL.micro,
    };
  }
  private goHome = (c: Cab) =>
    this.send(c.id, {
      kind: 'openReturn',
      to: c.home,
      discount: this.pick([0.25, 0.3, 0.3, 0.35]),
      maxDetourMin: this.pick([8, 10, 12, 15]),
    });

  /** Tracé que suit une voiture dans sa situation. */
  private path(c: Cab, d: Driver, ride: Ride | null): Line | null {
    if (ride?.state === 'approach') return ride.approach.line;
    if (ride?.state === 'onboard') return c.forced ?? ride.route.line;
    if (ride) return null;
    if (d.going && !d.going.arrivedAt && d.at) {
      // Le conseil est suivi : la voiture prend la route du secteur, une seule fois.
      const goal = d.going;
      if (this.leading?.goal !== goal) this.leading = { goal, line: this.network.route(d.at, goal.at).line };
      return this.leading.line;
    }
    return d.direction?.track?.line ?? null;
  }
  private leading: { goal: Driver['going']; line: Line } | null = null;

  /** Fait rouler une voiture sur le tracé de sa situation, ou la laisse garée. */
  private move(c: Cab, s: number): Driver | null {
    const d = this.world.people.get(c.id);
    if (d?.role !== 'driver' || !d.at) return null;
    const ride = (d.rideId && this.world.rides.get(d.rideId)) || null;
    this.sort(c, d, ride);
    if (ride) this.react(c, ride);
    const line = this.path(c, d, ride);
    if (line !== c.line) {
      c.line = line;
      c.pilot = null;
      c.track = line ? new Track(line) : null;
      c.meters = c.track ? c.track.nearest([d.at.lon, d.at.lat]).meters : 0;
    }
    const mine = c === this.watched;
    if (mine) this.gauge = c.track ? { kmh: 0, limit: null } : null;
    if (!c.track || this.now < c.halt) {
      if (this.now >= c.mute) this.world.position(c.id, d.at, this.now);
      return d;
    }
    if (mine) this.roll(c, s);
    else c.meters = Math.min(c.track.meters, c.meters + c.speed * s);
    const [lon, lat] = c.track.at(c.meters);
    if (this.now >= c.mute) this.world.position(c.id, { lon, lat }, this.now);
    return d;
  }

  /** Roule seconde par seconde et garde ce que le téléphone du chauffeur mesure. */
  private roll(c: Cab, s: number) {
    const track = c.track as Track;
    c.pilot ??= new Pilot(track.line, limitsOn(this.network, track.line), STYLES[styleOf(c.mood)], this.random, c.meters);
    c.spare += s;
    for (; c.spare >= 1 && !c.pilot.over; c.spare--) {
      c.pilot.step();
      c.log.samples.push(c.pilot.sample(this.now - Math.floor(c.spare - 1) * 1000));
      c.log.limits.push(c.pilot.limit());
      c.log.touches += c.pilot.touches;
    }
    if (c.pilot.over) {
      c.spare = 0;
      c.meters = track.meters;
    } else c.meters = c.pilot.meters;
    const limit = c.pilot.limit();
    this.gauge = { kmh: Math.round(c.pilot.v * 3.6), limit: limit && { kmh: limit.kmh, sure: limit.sure } };
  }
  /** Range la conduite mesurée quand une course se termine, ou quand le chauffeur s'arrête. */
  private sort(c: Cab, d: Driver, ride: Ride | null) {
    const id = ride?.id ?? null;
    const idle = d.state === 'off' || d.state === 'pause';
    if (c.ride === id && !idle) return;
    const ended = c.ride;
    c.ride = id;
    c.forced = null;
    c.halt = 0;
    c.mute = 0;
    c.tunnel = false;
    c.answerAt = 0;
    // Quelques secondes de manœuvre avant une course lui appartiennent.
    if (!ended && c.log.samples.length < 90 && !idle) return;
    const { log } = c;
    c.log = blank();
    if (!log.samples.length) return;
    const drive = analyse(log);
    if (drive) this.onDrive(c.id, drive, ended);
  }
  /** Le conducteur virtuel répond aux vérifications, et la situation provoquée prend fin une fois la réponse donnée. */
  private react(c: Cab, ride: Ride) {
    const check = ride.watch?.check;
    if (!check) {
      if (c.answerAt) {
        c.answerAt = 0;
        c.halt = Math.min(c.halt, this.now + 8_000);
        c.mute = 0;
        c.tunnel = false;
      }
      return;
    }
    this.rush = 0;
    if (!c.answerAt) {
      c.answerAt = this.now + this.between(9, 16) * 1000;
      // Le téléphone retrouve le réseau peu après la question.
      if (check.kind === 'silence') {
        c.mute = this.now + 6_000;
        c.tunnel = false;
      }
    }
    if (check.stage === 'silent' || check.stage === 'worried') c.halt = Math.min(c.halt, this.now + 45_000);
    if (c.answerAt > this.now || check.driver || c === this.player?.driven) return;
    const why = { detour: 'works', stop: 'jam', still: 'jam', silence: 'signal', elsewhere: 'asked' } as const;
    this.send(c.id, { kind: 'explain', check: check.id, why: why[check.kind] });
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

  /** `keen` : la personne sort d'un spectacle ou d'un train et veut une voiture tout de suite. */
  private welcome(at?: Point, keen = false): Passenger {
    const n = this.count++;
    const id = `s-cl${n}`;
    // Quatre personnes sur dix se trouvent près de quelques lieux animés.
    const from =
      at ??
      (this.random() < 0.42 ? this.around(PLACES[(Math.floor(this.random() * 6) * 7) % PLACES.length], 420) : this.somewhere());
    this.world.join(
      id,
      {
        role: 'client',
        name: NAMES.clients[n % NAMES.clients.length],
        doorCheck: this.random() < 0.3,
        trust: {
          rides: Math.floor(this.random() ** 2 * 70),
          since: new Date(this.now - this.between(20, 900) * 86_400_000).toISOString(),
        },
      },
      this.now,
    );
    this.world.position(id, from, this.now);
    const think = this.now + (keen ? this.between(5, 60) : this.between(30, 1500)) * 1000;
    const p = { id, think, tries: keen ? 9 : 0, stage: 'present' };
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
    const near = PLACES.reduce((a, b) => (distanceM(b, at) < distanceM(a, at) ? b : a));
    const from = { label: `Secteur ${near.label}`, ...at };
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
    if (requestsFor(this.world, d).length) player.calm = this.quiet(12);
    // En route vers un secteur conseillé, personne ne l'arrête. Sur place, l'attente tourne autour de celle qui était annoncée.
    if (d.going && !d.going.arrivedAt) {
      player.calm = this.now + this.between(0.5, 1.35) * Math.max(2, d.going.promised) * 60_000;
      return;
    }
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

  /** Profil de la personne qui essaie l'application comme chauffeur. */
  static driverProfile(name: string, home: Address): Profile {
    return { role: 'driver', name, home, car: { ...CARS[0], plate: 'GU-482-RB' } };
  }
}
