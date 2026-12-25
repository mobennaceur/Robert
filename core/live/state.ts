import type { Address, Line, Point } from '../domain/geo.ts';
import type { Happening, Outcome } from '../life/position.ts';
import { CARE, type Care } from '../rewards/rules.ts';
import type { Alarm, Closing, Level } from '../safe/alarm.ts';
import type { Fact, Watch } from '../safe/watch.ts';
import type { Nearby } from './nearby.ts';
import type {
  AdviceView,
  ClientView,
  Display,
  DriverView,
  Place,
  Profile,
  Proposal,
  Realm,
  RideEnd,
  RideState,
  RouteInfo,
  SortBy,
  Sponsor,
} from './protocol.ts';
import type { Track } from './track.ts';

/** Durées et seuils du temps réel, en secondes sauf mention contraire. */
export const LIVE = {
  answer: 30,
  openRequest: 600,
  search: 600,
  door: 120,
  presence: 60,
  /** Âge au-delà duquel une position n'est plus proposée ni montrée. */
  stale: 45,
  /** Âge au-delà duquel le téléphone du chauffeur est tenu pour silencieux : à bord, celui du passager prend le relais. */
  late: 15,
  delay: 20,
  maxWaitMin: 15,
  proposals: 3,
  minCrowd: 5,
  /** Distance cachée au début d'une direction, et autour des adresses d'une course en cours. */
  blurM: 280,
  meetM: 150,
  /** Après une course, temps pendant lequel la voiture reste cachée près des deux adresses. */
  veil: 180,
  costPerKm: 18,
} as const;

export type Fix = { t: number; lon: number; lat: number };
export type Person = {
  id: string;
  joined: number;
  seen: number;
  at: Point | null;
  fixT: number;
  heading: number | null;
  notice: { id: number; text: string } | null;
  last: RideEnd | null;
  alarm: Alarm | null;
  /** Rang d'arrivée : il répartit les rafraîchissements dans le temps. */
  slot: number;
};
export type Client = Person & {
  role: 'client';
  profile: Extract<Profile, { role: 'client' }>;
  state: ClientView['state'];
  search: {
    from: Address;
    to: Address;
    route: RouteInfo;
    since: number;
    sponsor: Sponsor | null;
    refused: Set<string>;
    by: SortBy;
  } | null;
  requestId: string | null;
  rideId: string | null;
};
export type Driver = Person & {
  role: 'driver';
  profile: Extract<Profile, { role: 'driver' }>;
  state: DriverView['state'];
  direction: Direction | null;
  rideId: string | null;
  alias: string;
  trail: Fix[];
  passed: Set<string>;
  day: DriverView['day'];
  /** Début du service en cours et compteurs déjà portés au carnet de bord. */
  shift: { since: number; onlineS: number; emptyM: number; paidM: number; rides: number; longestS: number } | null;
  /** Repos en cours, en secondes. Quinze minutes effacent la fatigue comptée. */
  restS: number;
  advice: { at: number; view: AdviceView } | null;
  /** Secteur conseillé vers lequel le chauffeur se dirige. */
  going: { name: string; at: Point; promised: number; since: number; arrivedAt: number | null } | null;
  outcomes: Outcome[];
  /** Adresses de la course en cours, ou de la dernière : la voiture n'y est pas montrée. */
  veil: { ends: Point[]; until: number } | null;
};
export type Direction = {
  to: Address;
  discount: number;
  maxDetourMin: number;
  track: Track | null;
  /** Tracé public, amputé de son début, et tuiles qu'il traverse. */
  shown: Track | null;
  tiles: string[];
};
export type Request = {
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
  /** Trajet montré aux chauffeurs avant acceptation, sans son début. */
  shown: Line;
};
export type Ride = {
  id: string;
  clientId: string;
  driverId: string;
  kind: 'return' | 'direct';
  state: RideState;
  from: Address;
  to: Address;
  route: RouteInfo;
  track: Track;
  approach: RouteInfo;
  approachTrack: Track;
  price: number;
  sponsor: Sponsor | null;
  signal: number;
  meters: number;
  at: Partial<Record<RideState, number>>;
  doorUntil: number | null;
  /** Kilomètres à vide jusqu'au client, puis distance faite avec lui. */
  emptyM: number;
  drivenM: number;
  fix: Point | null;
  /** Dernière position donnée par le téléphone du passager, à bord, quand celui du chauffeur se tait. */
  relay: { at: Point; t: number } | null;
  /** Attente annoncée au client quand il a choisi cette voiture, en minutes. */
  promisedMin: number;
  /** Émissions annoncées au moment du choix : l'écran d'approche les répète à l'identique. */
  announced: Proposal['carbon'] | null;
  /** Qui a répondu à une vérification, et si le client a confirmé être rentré. */
  care: { client: boolean; driver: boolean; home: boolean };
  /** Écart au trajet prévu, itinéraire de remplacement et dernier recalcul demandé. */
  offM: number;
  guide: { route: RouteInfo; track: Track } | null;
  askedAt: number;
  watch: Watch | null;
};
/** Étape franchie par une course. L'hôte l'enregistre avant de l'annoncer. */
export type RideStep = {
  id: string;
  state: RideState;
  at: number;
  clientId: string;
  driverId: string;
  kind: 'return' | 'direct';
  from: Address;
  to: Address;
  route: RouteInfo;
  price: number;
  sponsor: Sponsor | null;
  signal: number;
  /** Qui a annulé, pour prévenir l'autre. */
  by?: 'client' | 'driver';
  emptyM: number;
  /** Vérifications de la course, et distance entre la descente et la destination. */
  safety: { facts: Fact[]; extraM: number; awayM: number } | null;
  /** Qualité de service et sécurité, une fois la course finie. */
  care: Care | null;
};
/** Événement qui n'est pas une étape de course : alerte, levée d'alerte, service terminé. L'hôte l'enregistre. */
export type Signal =
  | {
      t: 'alarm';
      id: string;
      personId: string;
      role: 'client' | 'driver';
      rideId: string | null;
      level: Level;
      place: Point | null;
      at: number;
    }
  | { t: 'calm'; id: string; personId: string; how: Closing; at: number }
  | { t: 'noted'; id: string; personId: string; name: string; at: number }
  | {
      t: 'shift';
      driverId: string;
      startedAt: number;
      endedAt: number;
      onlineS: number;
      paidM: number;
      emptyM: number;
      rides: number;
      /** Plus longue conduite sans vraie pause, en secondes. */
      longestS: number;
    };

export type WorldOptions = {
  realm: Realm;
  display: Display;
  /** Calcul d'un trajet d'approche : immédiat avec le réseau embarqué, différé avec un service. En attendant, une estimation sert. */
  route?: (from: Point, to: Point, done: (route: RouteInfo) => void) => void;
  /** Minutes par kilomètre à vol d'oiseau, pour comparer des dizaines de chauffeurs sans calculer d'itinéraire. */
  minPerKm?: number;
  /** Battements entre deux rafraîchissements de fond. Un sur un téléphone, trois sur un serveur qui en sert des milliers. */
  rhythm?: number;
  random?: () => number;
  /** Identifiant d'une course ou d'une demande. Sur un serveur, celui de la base. */
  id?: () => string;
  places?: Place[];
  /** Sorties de spectacle, arrivées de trains : ce qui va remplir un secteur. Donné par une source ouverte, ou par la simulation. */
  happenings?: Happening[];
};

/** Ce que les règles lisent : personnes, demandes, courses. Une seule source, dans la mémoire de l'hôte. */
export type State = {
  readonly options: WorldOptions;
  readonly people: Map<string, Client | Driver>;
  readonly requests: Map<string, Request>;
  readonly rides: Map<string, Ride>;
  readonly met: Set<string>;
  readonly apart: Set<string>;
  /** Chauffeurs, rangés au point d'où ils repartiront. */
  readonly drivers: Nearby<Driver>;
  /** Clients en recherche, rangés à leur lieu de départ. */
  readonly seekers: Nearby<Client>;
  /** Distance parcourue en quinze minutes, le plus loin qu'une voiture est proposée. */
  readonly reachM: number;
  minutes(a: Point, b: Point): number;
};

/** Service et sécurité d'une course, lus dans son horaire. */
export function careOf(ride: Ride): Care {
  const { approach, arrived, onboard } = ride.at;
  const min = (a: number | undefined, b: number | undefined) => (a && b ? (b - a) / 60_000 : Number.POSITIVE_INFINITY);
  return {
    onTime: min(approach, arrived) <= ride.promisedMin + CARE.lateMin,
    ready: min(arrived, onboard) <= CARE.readyMin,
    answered: { client: ride.care.client, driver: ride.care.driver },
    home: ride.care.home,
  };
}
/** Dernière position connue de la voiture, et le téléphone qui la donne. */
export function lastSeen(ride: Ride, d: Driver | null): { at: Point; t: number; by: 'driver' | 'client' } | null {
  if (ride.relay && ride.relay.t > (d?.fixT ?? 0)) return { ...ride.relay, by: 'client' };
  return d?.at ? { at: d.at, t: d.fixT, by: 'driver' } : null;
}
export const isLive = (p: Person, now: number) => !!p.at && now - p.fixT <= LIVE.stale * 1000;
export const ll = (p: Point): [number, number] => [Number(p.lon.toFixed(5)), Number(p.lat.toFixed(5))];

/** Minutes restantes dans l'étape en cours. */
export function remaining(ride: Ride): number {
  const left = (route: RouteInfo, track: Track) =>
    (route.seconds * Math.max(0, 1 - ride.meters / Math.max(1, track.meters))) / 60;
  if (ride.state === 'approach') return left(ride.approach, ride.approachTrack);
  if (ride.state === 'onboard') return ride.guide ? left(ride.guide.route, ride.guide.track) : left(ride.route, ride.track);
  return ride.state === 'arrived' ? ride.route.seconds / 60 : 0;
}
