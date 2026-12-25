import { distanceM, type Point, roughRoute } from '../domain/geo.ts';
import { Pulse } from '../life/pulse.ts';
import { REST } from '../life/rest.ts';
import type { Alarm } from '../safe/alarm.ts';
import { WATCH } from '../safe/watch.ts';
import { coach, followed, judge } from './coach.ts';
import {
  current,
  escort,
  factsOf,
  forecast,
  leavesOf,
  lookAfter,
  pointsFor,
  receipt,
  reroute,
  safeView,
  watchOver,
} from './escort.ts';
import { tileOf } from './grid.ts';
import { fare, lookingAlong, near, netOf, proposals, requestsFor } from './market.ts';
import { Nearby } from './nearby.ts';
import type {
  AlarmView,
  CityTile,
  ClientView,
  DriverView,
  Me,
  Order,
  Place,
  Profile,
  Reply,
  RideEnd,
  RideState,
  RideView,
  Role,
  RouteInfo,
  Sponsor,
} from './protocol.ts';
import { aheadOf, type CityTiles, drawCity, emptyTile } from './sight.ts';
import {
  type Client,
  careOf,
  type Driver,
  LIVE,
  lastSeen,
  ll,
  type Request,
  type Ride,
  type RideStep,
  remaining,
  type Signal,
  type State,
  type WorldOptions,
} from './state.ts';
import { Track } from './track.ts';

export { LIVE, type WorldOptions } from './state.ts';

/** Vingt kilomètres à l'heure sur un trajet rallongé d'un tiers par les rues. */
const MIN_PER_KM = 1.35 * 3;
const rough = (a: Point, b: Point): RouteInfo => {
  const r = roughRoute(a, b);
  return { line: r.line, meters: Math.max(1, r.distanceM), seconds: Math.max(1, r.durationS), estimated: true };
};
const yes: Reply = { ok: true };
const no = (reason: string): Reply => ({ ok: false, reason });

/**
 * Le monde temps réel. Il reçoit des ordres, applique les règles et donne à chaque personne la vue qui lui revient.
 * Il ne connaît ni le réseau ni l'écran : le même code tourne sur le serveur, dans la simulation et chez l'organisateur d'un essai.
 */
export class World implements State {
  readonly options: WorldOptions;
  readonly people = new Map<string, Client | Driver>();
  readonly requests = new Map<string, Request>();
  readonly rides = new Map<string, Ride>();
  /** Paires « client|chauffeur » qui ont déjà fait une course ensemble. */
  readonly met = new Set<string>();
  readonly drivers = new Nearby<Driver>();
  readonly seekers = new Nearby<Client>();
  readonly reachM: number;
  private minPerKm: number;
  private changed = new Set<string>();
  /** Personnes à mettre à jour au prochain battement : dix événements dans la même seconde ne coûtent qu'un calcul. */
  private soon = new Set<string>();
  private beats = 0;
  private steps: RideStep[] = [];
  private events: Signal[] = [];
  /** Recherches et demandes de la dernière heure, par secteur. */
  readonly pulse = new Pulse();
  /** Paires séparées après un incident : elles ne se rencontrent plus. */
  readonly apart = new Set<string>();
  private counter = 0;
  /** Aides de lieux déjà utilisées : « lieu|client » et le jour. */
  private spent = new Map<string, string>();
  private random: () => number;
  private drawn: CityTiles | null = null;

  constructor(options: WorldOptions) {
    this.options = options;
    this.random = options.random ?? Math.random;
    this.minPerKm = options.minPerKm ?? MIN_PER_KM;
    this.reachM = (LIVE.maxWaitMin / this.minPerKm) * 1000;
  }
  minutes = (a: Point, b: Point) => (distanceM(a, b) / 1000) * this.minPerKm;

  // Présence

  /** Un identifiant porte la marque de son monde : une simulation ne peut pas entrer dans le réel. */
  join(id: string, profile: Profile, now: number): void {
    if (id.startsWith('s-') !== (this.options.realm === 'simulation')) throw new Error('Identifiant étranger à ce monde');
    const known = this.people.get(id);
    if (known && (known.role === profile.role || known.rideId)) {
      known.seen = now;
      if (known.role === profile.role) known.profile = profile as never;
      this.touch(id);
      return;
    }
    if (known) this.leave(id);
    const person = {
      id,
      joined: now,
      seen: now,
      at: null,
      fixT: 0,
      heading: null,
      notice: null,
      last: null,
      alarm: null,
      rideId: null,
      slot: ++this.counter,
    };
    if (profile.role === 'client')
      this.people.set(id, { ...person, role: 'client', profile, state: 'present', search: null, requestId: null });
    else
      this.people.set(id, {
        ...person,
        role: 'driver',
        profile,
        state: 'off',
        direction: null,
        alias: Math.floor(this.random() * 2 ** 40).toString(36),
        trail: [],
        passed: new Set(),
        day: { net: 0, leaves: 0, rides: 0, returns: 0, onlineS: 0, emptyM: 0, paidM: 0, streakS: 0 },
        shift: null,
        restS: 0,
        advice: null,
        going: null,
        outcomes: [],
        veil: null,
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
    if (p.role === 'client') {
      this.dropRequest(p);
      this.seekers.remove(p);
    } else {
      this.freeRequests(id);
      this.drivers.remove(p);
      this.endShift(p, p.seen);
    }
    this.people.delete(id);
    this.changed.delete(id);
    this.soon.delete(id);
  }

  alive(id: string, now: number): void {
    const p = this.people.get(id);
    if (p) p.seen = now;
  }

  position(id: string, at: Point, now: number, heading: number | null = null): boolean {
    const p = this.people.get(id);
    if (!p) return false;
    p.seen = now;
    if (p.at && p.fixT) {
      // Plus de 200 km/h entre deux mesures : la position est fausse, ou falsifiée.
      const most = 150 + (this.options.realm === 'simulation' ? 600 : 56) * Math.max(1, (now - p.fixT) / 1000);
      if (distanceM(p.at, at) > most) return false;
    }
    if (p.role === 'driver') this.odometer(p, at);
    p.at = { lat: at.lat, lon: at.lon };
    p.heading = heading;
    p.fixT = now;
    if (p.role === 'driver') {
      p.trail.push({ t: now, lon: at.lon, lat: at.lat });
      while (p.trail.length > 2 && p.trail[1].t < now - LIVE.delay * 1000 - 10_000) p.trail.shift();
      this.settle(p);
      const ride = p.rideId ? this.rides.get(p.rideId) : null;
      if (p.going) judge(p, now, false);
      if (ride) this.advance(ride, p, now);
      else if (p.direction && distanceM(at, p.direction.to) < LIVE.meetM) {
        this.driverOrder(p, { kind: 'closeReturn' }, now);
        this.tell(p.id, 'Vous êtes à destination. Votre retour est fermé.');
      } else if (p.direction?.track && p.direction.track.nearest([at.lon, at.lat]).offM > 120) this.aim(p);
    } else if (p.rideId) this.relay(p, at, now);
    return true;
  }
  /**
   * À bord, le passager est dans la voiture. Quand le téléphone du chauffeur se tait, parce qu'il suit son guidage ou s'éteint,
   * celui du passager dit où elle est : la veille continue, et le proche qui suit ne perd rien.
   */
  private relay(c: Client, at: Point, now: number) {
    const ride = this.rides.get(c.rideId as string);
    if (ride?.state !== 'onboard' || now - (this.people.get(ride.driverId)?.fixT ?? 0) <= LIVE.late * 1000) return;
    ride.relay = { at: { lat: at.lat, lon: at.lon }, t: now };
    this.follow(ride, at, now);
    this.touch(ride.clientId);
    this.touch(ride.driverId);
  }
  private odometer(d: Driver, at: Point) {
    if (!d.at || d.state === 'off' || d.state === 'pause') return;
    const m = distanceM(d.at, at);
    if (d.state === 'ride') d.day.paidM += m;
    else d.day.emptyM += m;
  }

  // Ordres

  /** `route` accompagne une recherche : l'hôte la calcule, jamais le téléphone, dont le prix dépendrait. */
  apply(id: string, order: Order, now: number, route?: RouteInfo): Reply {
    const p = this.people.get(id);
    if (!p) return no('Votre session a expiré. Rouvrez l’application.');
    p.seen = now;
    const common = this.care(p, order, now);
    if (common) {
      if (common.ok) this.touch(id);
      return common;
    }
    const reply = p.role === 'client' ? this.clientOrder(p, order, now, route) : this.driverOrder(p, order, now);
    if (reply.ok) this.touch(id);
    return reply;
  }

  /** Alertes et vérifications : les mêmes règles pour le passager et pour le chauffeur, à tout moment. */
  private care(p: Client | Driver, o: Order, now: number): Reply | null {
    const ride = p.rideId ? this.rides.get(p.rideId) : null;
    if (o.kind === 'alarm') {
      // Une alerte déjà ouverte se durcit, elle ne se dédouble pas.
      const alarm: Alarm = p.alarm ?? { id: this.id('a'), level: o.level, at: now, seen: [], duress: false };
      if (p.alarm && (p.alarm.level === o.level || o.level === 'watch')) return yes;
      p.alarm = { ...alarm, level: o.level, duress: false };
      this.events.push({
        t: 'alarm',
        id: alarm.id,
        personId: p.id,
        role: p.role,
        rideId: ride?.id ?? null,
        level: o.level,
        place: p.at,
        at: now,
      });
      return yes;
    }
    if (o.kind === 'calm') {
      if (!p.alarm) return no('Aucune alerte n’est en cours.');
      this.events.push({ t: 'calm', id: p.alarm.id, personId: p.id, how: o.how, at: now });
      // Levée sous contrainte : l'écran se referme, l'alerte reste ouverte pour les proches.
      p.alarm = o.how === 'duress' ? { ...p.alarm, duress: true } : null;
      return yes;
    }
    if (o.kind === 'noted') {
      this.seenBy(p.id, o.name, now);
      return yes;
    }
    if (o.kind === 'answer') {
      if (p.role !== 'client' || !ride?.watch?.answer(o.check, o.says, now)) return no('Cette question n’a plus d’objet.');
      // Toute réponse compte, rassurante ou non : l'inquiétude ne doit rien coûter.
      ride.care.client = true;
      this.touch(ride.driverId);
      return yes;
    }
    if (o.kind === 'explain') {
      if (p.role !== 'driver' || !ride?.watch?.explain(o.check, o.why, now)) return no('Cette question n’a plus d’objet.');
      ride.care.driver = true;
      this.touch(ride.clientId);
      return yes;
    }
    return null;
  }

  private clientOrder(c: Client, o: Order, now: number, route?: RouteInfo): Reply {
    const ride = c.rideId ? this.rides.get(c.rideId) : null;
    switch (o.kind) {
      case 'search': {
        if (ride) return no('Une course est déjà en cours.');
        if (distanceM(o.from, o.to) < 200) return no('Le départ et l’arrivée sont au même endroit.');
        this.dropRequest(c);
        const { from, to } = o;
        this.pulse.note(from, 'looks', now);
        this.turn(c, 'search', {
          from,
          to,
          route: route ?? rough(from, to),
          since: now,
          sponsor: this.sponsorFor(c.id, to, now),
          refused: new Set(),
          by: c.search?.by ?? 'price',
        });
        return yes;
      }
      case 'sort': {
        if (c.state !== 'search' || !c.search) return no('Choisissez d’abord une destination.');
        c.search.by = o.by;
        return yes;
      }
      case 'forget': {
        if (ride) return no('Une course est déjà en cours.');
        this.dropRequest(c);
        this.turn(c, 'present', null);
        return yes;
      }
      case 'request':
        return this.ask(c, o, now);
      case 'cancel': {
        if (c.state === 'request') {
          this.dropRequest(c);
          this.turn(c, 'search');
          return yes;
        }
        if (!ride || (ride.state !== 'approach' && ride.state !== 'arrived')) return no('Il n’y a rien à annuler.');
        this.tell(ride.driverId, `${c.profile.name} a annulé.`);
        this.close(ride, 'cancelled', now, 'client');
        return yes;
      }
      case 'aboard': {
        if (ride?.state !== 'arrived') return no('La voiture n’est pas encore là.');
        this.board(ride, now);
        return yes;
      }
      case 'home': {
        if (ride?.state !== 'door') return no('La course n’est pas terminée.');
        this.tell(ride.driverId, `${c.profile.name} est à l’intérieur.`);
        ride.care.home = true;
        this.close(ride, 'done', now);
        return yes;
      }
      default:
        return no('Cette action appartient au chauffeur.');
    }
  }

  private ask(c: Client, o: Extract<Order, { kind: 'request' }>, now: number): Reply {
    if (c.state !== 'search' || !c.search) return no('Choisissez d’abord une destination.');
    const proposal = o.driverId ? proposals(this, c, now, 999).find((x) => x.driverId === o.driverId) : null;
    if (o.driverId && !proposal) {
      this.touch(c.id);
      return no('Cette voiture vient de prendre quelqu’un d’autre.');
    }
    const { from, to, route, sponsor } = c.search;
    const help = sponsor?.amount ?? 0;
    const pays = proposal ? proposal.price : Math.max(0, fare(route, now) - help);
    if (o.price !== undefined && pays > o.price) {
      this.touch(c.id);
      return no('Le prix vient de changer. Regardez-le avant de confirmer.');
    }
    const track = new Track(route.line);
    const r: Request = {
      id: this.id('d'),
      clientId: c.id,
      driverId: o.driverId ?? null,
      proposal: proposal ?? null,
      from,
      to,
      route,
      sponsor,
      price: pays + help,
      expiresAt: now + (o.driverId ? LIVE.answer : LIVE.openRequest) * 1000,
      shown: track.slice(Math.min(LIVE.blurM, track.meters / 4), track.meters),
    };
    this.requests.set(r.id, r);
    this.pulse.note(from, 'asks', now);
    c.requestId = r.id;
    this.turn(c, 'request');
    this.warn(r);
    // Un conseil suivi est jugé à la première demande reçue.
    if (r.driverId) this.judged(r.driverId, now);
    else for (const d of near(this, from, now)) this.judged(d.id, now);
    return yes;
  }

  private judged(id: string, now: number) {
    const d = this.people.get(id);
    if (d?.role === 'driver' && d.going) judge(d, now, true);
  }

  private driverOrder(d: Driver, o: Order, now: number): Reply {
    const ride = d.rideId ? this.rides.get(d.rideId) : null;
    const { blocked } = d.profile;
    if (blocked && (o.kind === 'online' || o.kind === 'openReturn' || o.kind === 'take')) return no(blocked);
    switch (o.kind) {
      case 'online':
        if (ride) return no('Une course est en cours.');
        if (!d.at) return no('Votre position est inconnue. Autorisez la localisation.');
        d.state = d.direction ? 'return' : 'free';
        d.shift ??= opened(d, now);
        d.advice = null;
        this.stir(d);
        return yes;
      case 'follow':
        if (d.state !== 'free' || !followed(d, now)) return no('Ce conseil n’est plus valable.');
        return yes;
      case 'offline':
      case 'pause':
        if (ride) return no('Terminez d’abord la course en cours.');
        d.state = o.kind === 'pause' ? 'pause' : 'off';
        d.going = null;
        this.endShift(d, now);
        d.direction = null;
        this.freeRequests(d.id);
        this.stir(d);
        return yes;
      case 'openReturn':
        if (!d.at) return no('Votre position est inconnue. Autorisez la localisation.');
        d.direction = {
          to: o.to,
          discount: Math.min(0.5, Math.max(0, o.discount)),
          maxDetourMin: Math.min(30, Math.max(0, o.maxDetourMin)),
          track: null,
          shown: null,
          tiles: [],
        };
        if (!ride) d.state = 'return';
        d.shift ??= opened(d, now);
        this.aim(d);
        this.stir(d);
        return yes;
      case 'closeReturn':
        d.direction = null;
        if (d.state === 'return') d.state = 'free';
        this.stir(d);
        return yes;
      case 'take': {
        const r = this.requests.get(o.requestId);
        if (!r || (r.driverId && r.driverId !== d.id)) return no('Un confrère vient de la prendre, ou le client a annulé.');
        if (ride || (d.state !== 'free' && d.state !== 'return')) return no('Passez en ligne pour prendre une course.');
        const c = this.people.get(r.clientId);
        if (c?.role !== 'client' || !d.at) return no('Votre position est inconnue. Autorisez la localisation.');
        this.begin(r, c, d, now);
        return yes;
      }
      case 'pass': {
        const r = this.requests.get(o.requestId);
        if (!r) return yes;
        d.passed.add(r.id);
        if (r.driverId === d.id) this.unanswered(r);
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
      case 'cancel':
        if (!ride || (ride.state !== 'approach' && ride.state !== 'arrived')) return no('Cette course ne peut plus être rendue.');
        this.giveBack(ride, d, now);
        return yes;
      default:
        return no('Cette action appartient au client.');
    }
  }

  // Temps qui passe

  /** À appeler chaque seconde. */
  tick(now: number, elapsedS = 1): void {
    const rhythm = this.options.rhythm ?? 1;
    this.beats++;
    for (const id of this.soon) this.changed.add(id);
    this.soon.clear();
    for (const p of this.people.values()) {
      if (p.role === 'driver') this.clock(p, now, elapsedS);
      else if (p.state === 'search' && p.search && now - p.search.since > LIVE.search * 1000) {
        this.turn(p, 'present', null);
        this.touch(p.id);
      }
      // Une demande publiée survit à l'écran verrouillé, si la réponse peut arriver par notification.
      const waits = p.role === 'client' && !!p.requestId && !!p.profile.reachable;
      if (now - p.seen > LIVE.presence * 1000 && !p.rideId && !waits) this.leave(p.id);
      else if ((p.slot + this.beats) % rhythm === 0 && (p.role === 'driver' ? p.state !== 'off' : p.state !== 'present'))
        this.touch(p.id);
    }
    for (const r of [...this.requests.values()]) if (now >= r.expiresAt) this.unanswered(r);
    for (const r of [...this.rides.values()])
      if (r.state === 'door' && r.doorUntil && now >= r.doorUntil) this.doorTimeout(r, now);
      else if (r.state === 'onboard') this.look(r, now);
    if (this.beats % 60 === 0) this.pulse.sweep(now);
  }
  /** Temps en service, fatigue et carnet de bord. */
  private clock(d: Driver, now: number, elapsedS: number) {
    if (d.state === 'off' || d.state === 'pause') {
      d.restS += elapsedS;
      if (d.restS >= REST.pauseMin * 60) d.day.streakS = 0;
      return;
    }
    d.restS = 0;
    d.day.onlineS += elapsedS;
    d.day.streakS += elapsedS;
    if (d.shift) d.shift.longestS = Math.max(d.shift.longestS, d.day.streakS);
    // Toutes les dix minutes, le service en cours rejoint le carnet : un arrêt du serveur n'en perd presque rien.
    if (d.shift && now - d.shift.since > 600_000 && !d.rideId) {
      this.endShift(d, now);
      d.shift = opened(d, now);
    }
  }
  private endShift(d: Driver, now: number) {
    const { shift: x, day } = d;
    d.shift = null;
    if (!x || day.onlineS - x.onlineS < 30) return;
    this.events.push({
      t: 'shift',
      driverId: d.id,
      startedAt: x.since,
      endedAt: now,
      onlineS: day.onlineS - x.onlineS,
      paidM: day.paidM - x.paidM,
      emptyM: day.emptyM - x.emptyM,
      rides: day.rides - x.rides,
      longestS: x.longestS,
    });
  }
  /** La course avance-t-elle comme prévu ? Une question part au passager, et une demande d'explication au chauffeur. */
  private look(ride: Ride, now: number) {
    const seen = lastSeen(ride, (this.people.get(ride.driverId) as Driver) ?? null);
    if (!lookAfter(ride, seen?.at ?? null, seen ? (now - seen.t) / 1000 : 999, now)) return;
    this.touch(ride.clientId);
    this.touch(ride.driverId);
  }

  /** Personnes dont la vue a changé depuis le dernier appel. */
  drain(): string[] {
    const list = [...this.changed];
    this.changed.clear();
    return list;
  }
  /** Étapes de course franchies depuis le dernier appel, à enregistrer avant toute annonce. */
  journal(): RideStep[] {
    const { steps } = this;
    this.steps = [];
    return steps;
  }
  /** Alertes, levées d'alerte et services terminés depuis le dernier appel. */
  signals(): Signal[] {
    const { events } = this;
    this.events = [];
    return events;
  }
  /** Un proche a vu l'alerte : la personne le sait aussitôt. */
  seenBy(personId: string, name: string, now: number): void {
    const p = this.people.get(personId);
    if (!p?.alarm || p.alarm.seen.some((x) => x.name === name)) return;
    p.alarm = { ...p.alarm, seen: [...p.alarm.seen, { name, at: now }] };
    this.events.push({ t: 'noted', id: p.alarm.id, personId, name, at: now });
    this.touch(personId);
  }

  // Vues

  me(id: string, now: number): Me | null {
    const p = this.people.get(id);
    if (!p) return null;
    const ride = p.rideId ? this.rides.get(p.rideId) : null;
    return p.role === 'client' ? this.clientView(p, ride ?? null, now) : this.driverView(p, ride ?? null, now);
  }
  private clientView(c: Client, ride: Ride | null, now: number): ClientView {
    const { search: s } = c;
    const r = c.requestId ? this.requests.get(c.requestId) : null;
    return {
      role: 'client',
      state: c.state,
      search: s && {
        from: s.from,
        to: s.to,
        route: s.route,
        sponsor: s.sponsor,
        proposals: c.state === 'search' ? proposals(this, c, now) : [],
        fromPrice: Math.max(0, fare(s.route, now) - (s.sponsor?.amount ?? 0)),
        by: s.by,
      },
      request: r
        ? {
            proposal: r.proposal,
            expiresAt: r.expiresAt,
            seenBy: r.driverId ? 1 : near(this, r.from, now).length,
            pushed: !!c.profile.reachable,
          }
        : null,
      ride: ride && this.rideView(ride, 'client', now),
      last: c.last,
      alarm: alarmView(c.alarm),
      notice: c.notice,
    };
  }
  private driverView(d: Driver, ride: Ride | null, now: number): DriverView {
    const { direction: open } = d;
    const requests = d.state === 'free' || d.state === 'return' ? requestsFor(this, d) : [];
    const advice = d.state === 'free' && !requests.length ? coach(this, d, now) : null;
    return {
      role: 'driver',
      state: d.state,
      direction: open && {
        to: open.to,
        discount: open.discount,
        maxDetourMin: open.maxDetourMin,
        line: open.track?.line ?? null,
        seenBy: lookingAlong(this, d),
      },
      advice,
      going: d.going && { name: d.going.name, at: ll(d.going.at), arrived: !!d.going.arrivedAt },
      requests,
      ride: ride && this.rideView(ride, 'driver', now),
      // Arrondi : une seconde de plus en ligne ne mérite pas un message.
      day: {
        ...d.day,
        onlineS: Math.floor(d.day.onlineS / 60) * 60,
        streakS: Math.floor(d.day.streakS / 60) * 60,
        emptyM: Math.round(d.day.emptyM / 50) * 50,
        paidM: Math.round(d.day.paidM / 50) * 50,
      },
      last: d.last,
      alarm: alarmView(d.alarm),
      notice: d.notice,
    };
  }

  /** Vue partagée d'une tuile. Calculée une fois par seconde, quel que soit le nombre de téléphones qui la regardent. */
  city(role: Role, tile: string, now: number): CityTile {
    if (this.drawn?.now !== now) this.drawn = drawCity(this, now);
    return (role === 'client' ? this.drawn.clients : this.drawn.drivers).get(tile) ?? emptyTile(role, tile);
  }

  private rideView(ride: Ride, viewer: Role, now: number): RideView {
    const c = this.people.get(ride.clientId);
    const d = this.people.get(ride.driverId) as Driver;
    const other = viewer === 'client' ? d : c;
    const facts = factsOf(d.profile);
    const car = lastSeen(ride, d);
    const close = ride.state === 'arrived' || (ride.state === 'approach' && !!d.at && distanceM(d.at, ride.from) < LIVE.meetM);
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
      car: car && {
        at: ll(car.at),
        ahead: ll(aheadOf(this, d)),
        ageS: Math.max(0, Math.round((now - car.t) / 1000)),
        meters: Math.round(ride.meters),
        by: car.by,
      },
      minutes: Math.max(ride.state === 'approach' || ride.state === 'onboard' ? 1 : 0, Math.round(remaining(ride))),
      signal: ride.signal,
      other: {
        name: other?.profile.name ?? '',
        phone: other?.profile.phone ?? null,
        // La position du client n'est partagée que dans les derniers mètres, le temps de se trouver.
        at: viewer === 'driver' && close && c?.at ? ll(c.at) : null,
        car: viewer === 'client' ? d.profile.car : null,
      },
      doorUntil: ride.doorUntil,
      net: viewer === 'driver' ? netOf(ride.price, c?.role === 'client' ? c : null, ride.driverId) : null,
      guide: ride.guide?.route ?? null,
      safe: safeView(ride, viewer),
      carbon:
        (ride.state === 'approach' && ride.announced) ||
        forecast(facts, ride.route.meters, ride.state === 'approach' ? ride.approachTrack.meters : ride.emptyM),
      drive: facts.score === null ? null : { value: facts.score, class: facts.class },
    };
  }

  // Course

  private begin(r: Request, c: Client, d: Driver, now: number): void {
    this.requests.delete(r.id);
    const from = d.at as Point;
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
      approach: rough(from, r.from),
      approachTrack: new Track(rough(from, r.from).line),
      price: r.price,
      sponsor: r.sponsor,
      signal: Math.floor(this.random() * 6),
      meters: 0,
      at: {},
      doorUntil: null,
      emptyM: 0,
      drivenM: 0,
      fix: null,
      relay: null,
      promisedMin: r.proposal?.waitMin ?? Math.max(1, Math.round(this.minutes(from, r.from))),
      announced: r.proposal?.carbon ?? null,
      care: { client: false, driver: false, home: false },
      offM: 0,
      guide: null,
      askedAt: 0,
      watch: null,
    };
    d.going = null;
    this.rides.set(ride.id, ride);
    c.requestId = null;
    c.rideId = ride.id;
    this.turn(c, 'ride');
    d.rideId = ride.id;
    d.state = 'approach';
    d.veil = { ends: [r.from, r.to], until: Number.POSITIVE_INFINITY };
    this.step(ride, 'approach', now);
    this.guide(ride, from);
    this.freeRequests(d.id);
    this.tell(c.id, `${d.profile.name} arrive.`);
    this.stir(d);
  }
  /** Trajet d'approche par les rues, demandé à l'hôte. */
  private guide(ride: Ride, from: Point) {
    this.options.route?.(from, ride.from, (route) => {
      if (ride.state !== 'approach' || route.line.length < 2) return;
      ride.approach = route;
      ride.approachTrack = new Track(route.line);
      ride.meters = 0;
      this.touch(ride.clientId);
      this.touch(ride.driverId);
    });
  }
  /** Tracé d'un retour ouvert, depuis la fin de la course en cours s'il y en a une. */
  private aim(d: Driver) {
    const { direction } = d;
    const ride = d.rideId ? this.rides.get(d.rideId) : null;
    const from = ride ? ride.to : d.at;
    if (!direction || !from) return;
    this.options.route?.(from, direction.to, (route) => {
      if (d.direction !== direction) return;
      const track = route.line.length > 1 ? new Track(route.line) : null;
      direction.track = track;
      direction.shown = track && track.meters > 2 * LIVE.blurM ? new Track(track.slice(LIVE.blurM, track.meters)) : null;
      direction.tiles = [...new Set((direction.shown?.line ?? []).map(([lon, lat]) => tileOf({ lon, lat })))];
      this.touch(d.id);
    });
  }

  private advance(ride: Ride, d: Driver, now: number): void {
    const at = d.at as Point;
    if (ride.state === 'approach') {
      if (ride.fix) ride.emptyM += distanceM(ride.fix, at);
      ride.fix = { lat: at.lat, lon: at.lon };
      const hit = ride.approachTrack.nearest([at.lon, at.lat]);
      ride.meters = hit.meters;
      // La voiture a pris un autre chemin : l'approche est recalculée depuis sa position.
      if (hit.offM > 90 && !ride.approach.estimated) this.guide(ride, at);
      else if (there(ride, at, ride.from, ride.approachTrack, hit.offM)) this.reach(ride, now);
    } else if (ride.state === 'onboard') this.follow(ride, at, now);
    this.touch(ride.clientId);
    this.touch(ride.driverId);
  }
  /** Suit la voiture avec le passager à bord, d'où que vienne sa position. */
  private follow(ride: Ride, at: Point, now: number): void {
    if (escort(ride, at, now))
      this.options.route?.(at, ride.to, (route) => {
        reroute(ride, route);
        this.touch(ride.clientId);
        this.touch(ride.driverId);
      });
    lookAfter(ride, at, 0, now);
    const { track } = current(ride);
    if (there(ride, at, ride.to, track, track.nearest([at.lon, at.lat]).offM)) this.land(ride, now);
  }
  private reach(ride: Ride, now: number): void {
    const d = this.people.get(ride.driverId) as Driver;
    d.state = 'arrived';
    this.step(ride, 'arrived', now);
    this.tell(ride.clientId, `${d.profile.name} est là.`);
  }
  private board(ride: Ride, now: number): void {
    const d = this.people.get(ride.driverId) as Driver;
    d.state = 'ride';
    ride.meters = 0;
    ride.fix = null;
    ride.watch = watchOver(ride);
    this.step(ride, 'onboard', now);
    // Le retour qui suivra est annoncé dès maintenant, depuis l'arrivée de cette course.
    this.aim(d);
  }
  private land(ride: Ride, now: number): void {
    const c = this.people.get(ride.clientId) as Client | undefined;
    ride.watch?.arrive(lastSeen(ride, (this.people.get(ride.driverId) as Driver) ?? null)?.at ?? null, now);
    ride.meters = current(ride).track.meters;
    if (ride.sponsor) this.spent.set(`${ride.sponsor.id}|${ride.clientId}`, day(now));
    if (!c?.profile.doorCheck) {
      this.close(ride, 'done', now);
      return;
    }
    ride.doorUntil = now + LIVE.door * 1000;
    this.step(ride, 'door', now);
  }
  /** Personne n'a confirmé : le chauffeur, encore sur place, est le premier à pouvoir vérifier. */
  private doorTimeout(ride: Ride, now: number): void {
    const name = this.people.get(ride.clientId)?.profile.name ?? 'Votre client';
    this.tell(ride.driverId, `${name} n’a pas confirmé être à l’intérieur. Vérifiez avant de repartir.`);
    this.tell(ride.clientId, 'Vous n’avez pas confirmé votre arrivée. Votre chauffeur en est averti.');
    this.close(ride, 'done', now);
  }
  private close(ride: Ride, state: 'done' | 'cancelled', now: number, by?: Role): void {
    this.step(ride, state, now, by);
    const c = this.people.get(ride.clientId) as Client | undefined;
    const d = this.people.get(ride.driverId) as Driver | undefined;
    const net = netOf(ride.price, c ?? null, ride.driverId);
    const facts = d && factsOf(d.profile);
    const done = state === 'done' && facts;
    const end = (name: string, side: Role): RideEnd => ({
      id: ride.id,
      state,
      at: now,
      name,
      kind: ride.kind,
      from: ride.from,
      to: ride.to,
      meters: Math.round(ride.route.meters),
      price: ride.price,
      clientPays: Math.max(0, ride.price - (ride.sponsor?.amount ?? 0)),
      net,
      sponsor: ride.sponsor,
      carbon: done ? receipt(d.profile.car, facts, Math.round(ride.route.meters), Math.round(ride.emptyM)) : null,
      points: done ? pointsFor(side, facts, ride.route.meters, ride.kind === 'return', careOf(ride)) : [],
      awayM: awayOf(ride, d ?? null),
      checks: ride.watch?.facts.filter((f) => f.what === 'asked').length ?? 0,
    });
    if (d) {
      d.last = end(c?.profile.name ?? '', 'driver');
      if (done) {
        d.day.leaves += leavesOf(facts, { price: ride.price, net, meters: ride.route.meters + ride.emptyM });
        d.day.net += net;
        d.day.rides++;
        if (ride.kind === 'return') d.day.returns++;
        this.met.add(`${ride.clientId}|${ride.driverId}`);
      }
      d.rideId = null;
      d.state = d.direction ? 'return' : 'free';
      if (d.veil) d.veil.until = now + LIVE.veil * 1000;
      this.settle(d);
      if (state === 'cancelled') this.aim(d);
      this.stir(d);
    }
    if (c) {
      c.last = end(d?.profile.name ?? '', 'client');
      c.rideId = null;
      this.turn(c, 'present', null);
    }
    this.rides.delete(ride.id);
  }
  /** Le chauffeur ne peut plus venir : la recherche du client reprend aussitôt, sans lui. */
  private giveBack(ride: Ride, d: Driver, now: number): void {
    const c = this.people.get(ride.clientId) as Client | undefined;
    const search = c?.search;
    this.close(ride, 'cancelled', now, 'driver');
    if (!c || !search) return;
    search.refused.add(d.id);
    this.turn(c, 'search', { ...search, since: now });
    this.tell(c.id, `${d.profile.name} ne peut plus venir. Voici qui peut le remplacer.`);
  }
  private step(ride: Ride, state: RideState, now: number, by?: Role): void {
    ride.state = state;
    ride.at[state] = now;
    const { id, clientId, driverId, kind, from, to, route, price, sponsor, signal, watch } = ride;
    const emptyM = Math.round(ride.emptyM);
    const d = this.people.get(driverId);
    const over = state === 'done' || state === 'cancelled';
    const safety =
      over && watch ? { facts: watch.facts, extraM: watch.extraM, awayM: awayOf(ride, d?.role === 'driver' ? d : null) } : null;
    this.steps.push({
      id,
      state,
      at: now,
      clientId,
      driverId,
      kind,
      from,
      to,
      route,
      price,
      sponsor,
      signal,
      by,
      emptyM,
      safety,
      care: state === 'done' ? careOf(ride) : null,
    });
    if (d?.role === 'driver') this.settle(d);
    this.touch(clientId);
    this.touch(driverId);
  }

  /** Reprend une course enregistrée, après un redémarrage de l'hôte. Les deux téléphones la retrouvent en se reconnectant. */
  resume(saved: RideStep, client: Profile, driver: Profile, now: number): void {
    if (saved.state === 'done' || saved.state === 'cancelled' || this.rides.has(saved.id)) return;
    this.join(saved.clientId, client, now);
    this.join(saved.driverId, driver, now);
    const c = this.people.get(saved.clientId);
    const d = this.people.get(saved.driverId);
    if (c?.role !== 'client' || d?.role !== 'driver') return;
    d.at ??= { lat: saved.from.lat, lon: saved.from.lon };
    const approach = rough(d.at, saved.from);
    this.rides.set(saved.id, {
      ...saved,
      track: new Track(saved.route.line),
      approach,
      approachTrack: new Track(approach.line),
      meters: 0,
      at: { [saved.state]: saved.at },
      doorUntil: saved.state === 'door' ? now + LIVE.door * 1000 : null,
      drivenM: 0,
      fix: null,
      relay: null,
      // L'heure annoncée n'a pas survécu au redémarrage : la ponctualité de cette course ne sera pas jugée.
      promisedMin: 0,
      announced: null,
      care: { client: false, driver: false, home: false },
      offM: 0,
      guide: null,
      askedAt: 0,
      watch: saved.state === 'onboard' ? watchOver(saved) : null,
    });
    c.rideId = saved.id;
    c.state = 'ride';
    c.search = {
      from: saved.from,
      to: saved.to,
      route: saved.route,
      since: now,
      sponsor: saved.sponsor,
      refused: new Set(),
      by: 'price',
    };
    d.rideId = saved.id;
    d.state = saved.state === 'approach' ? 'approach' : saved.state === 'arrived' ? 'arrived' : 'ride';
    d.veil = { ends: [saved.from, saved.to], until: Number.POSITIVE_INFINITY };
    this.settle(d);
  }

  // Outils

  private sponsorFor(clientId: string, to: Point, now: number): Sponsor | null {
    const near = (p: Place) => distanceM(to, { lon: p.at[0], lat: p.at[1] }) < 120;
    const p = (this.options.places ?? []).find((x) => near(x) && this.spent.get(`${x.id}|${clientId}`) !== day(now));
    return p ? { id: p.id, name: p.name, amount: p.amount } : null;
  }
  private dropRequest(c: Client): void {
    const r = this.requests.get(c.requestId ?? '');
    c.requestId = null;
    if (!r) return;
    this.requests.delete(r.id);
    this.warn(r);
  }
  /** Le chauffeur n'est plus libre : ceux qui l'attendaient choisissent à nouveau. */
  private freeRequests(driverId: string): void {
    for (const r of [...this.requests.values()]) if (r.driverId === driverId) this.unanswered(r);
  }
  private unanswered(r: Request): void {
    this.requests.delete(r.id);
    this.warn(r);
    const c = this.people.get(r.clientId) as Client | undefined;
    if (!c) return;
    c.requestId = null;
    this.turn(c, 'search');
    if (r.driverId) {
      c.search?.refused.add(r.driverId);
      this.tell(c.id, `${r.proposal?.name ?? 'Ce chauffeur'} n’est pas disponible.`);
    } else this.tell(c.id, 'Personne n’a répondu. Votre recherche continue.');
  }
  /** Une demande apparaît ou disparaît : ceux qui la voient sont mis à jour. */
  private warn(r: Request): void {
    if (r.driverId) this.touch(r.driverId);
    else
      for (const d of this.drivers.around(r.from, this.reachM)) if (d.state === 'free' || d.state === 'return') this.touch(d.id);
  }
  /** Un chauffeur devient libre, change de direction ou ne l'est plus : ceux qui cherchent alentour reverront leurs choix. */
  private stir(d: Driver): void {
    const at = this.startOf(d);
    if (at) for (const c of this.seekers.around(at, this.reachM)) this.soon.add(c.id);
  }
  /** Point d'où le chauffeur repartira : l'arrivée de la course qu'il termine, sinon sa position. */
  private startOf(d: Driver): Point | null {
    const ride = d.rideId ? this.rides.get(d.rideId) : null;
    return ride && (ride.state === 'onboard' || ride.state === 'door') ? ride.to : d.at;
  }
  private settle(d: Driver): void {
    const at = this.startOf(d);
    if (at) this.drivers.put(d, at);
  }
  /** Seule porte d'entrée pour changer la situation d'un client : le rangement des recherches suit toujours. */
  private turn(c: Client, state: Client['state'], search: Client['search'] = c.search): void {
    c.state = state;
    c.search = search;
    if (state === 'search' && search) this.seekers.put(c, search.from);
    else this.seekers.remove(c);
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
    if (this.options.id) return this.options.id();
    const mark = this.options.realm === 'simulation' ? 's-' : '';
    return `${mark}${prefix}${(++this.counter).toString(36)}${Math.floor(this.random() * 2 ** 40).toString(36)}`;
  }
}
/** L'alerte levée sous contrainte disparaît de l'écran de la personne. Elle reste ouverte pour ses proches. */
const alarmView = (a: Alarm | null): AlarmView | null =>
  a && !a.duress ? { id: a.id, level: a.level, at: a.at, seen: a.seen } : null;
/** Distance entre la voiture et la destination prévue, quand un passager était à bord. */
/** Une adresse se trouve souvent en retrait de la rue : la fin du tracé vaut arrivée. */
const there = (ride: Ride, at: Point, goal: Point, track: Track, offM: number) =>
  (offM < 40 && track.meters - ride.meters < 25) || (distanceM(at, goal) < 35 && track.meters - ride.meters < 120);
const awayOf = (ride: Ride, d: Driver | null) => {
  const seen = lastSeen(ride, d);
  if (!ride.watch || !seen) return 0;
  const m = Math.round(distanceM(seen.at, ride.to) / 10) * 10;
  return m > WATCH.elsewhere.offM ? m : 0;
};
/** Service qui s'ouvre, avec les compteurs du moment : le carnet de bord garde les différences. */
const opened = (d: Driver, now: number) => ({
  since: now,
  onlineS: d.day.onlineS,
  emptyM: d.day.emptyM,
  paidM: d.day.paidM,
  rides: d.day.rides,
  longestS: d.day.streakS,
});
const day = (now: number) => new Date(now).toISOString().slice(0, 10);
