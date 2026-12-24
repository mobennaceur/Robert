import type { Address, Line } from '../domain/geo.ts';
import type { Energy } from '../domain/params.ts';
import type { DriveClass } from '../drive/score.ts';
import type { Footprint } from '../green/carbon.ts';
import type { GreenLevel } from '../green/levels.ts';
import type { Option } from '../life/position.ts';
import type { Line as PointLine } from '../rewards/rules.ts';
import type { Closing, Level } from '../safe/alarm.ts';
import type { Anomaly, CheckStage, ClientSays, Reason } from '../safe/watch.ts';
import type { LngLat } from './grid.ts';

export const PROTOCOL = 3;
export type Role = 'client' | 'driver';
/** Le monde réel et la simulation ne partagent ni moteur, ni connexion, ni identifiants. */
export type Realm = 'real' | 'simulation';

export type CarCard = { model: string; color: string; plate: string; electric: boolean; seats: number; energy?: Energy };
/** Ce que l'hôte sait d'un chauffeur, calculé sur ses courses et ses conduites. Le téléphone ne peut pas l'écrire. */
export type DriverFacts = {
  /** Grammes de CO2e par kilomètre : à l'échappement, puis pour produire l'énergie. */
  grams: [direct: number, upstream: number];
  score: number | null;
  class: DriveClass | null;
  green: GreenLevel;
  /** Coût d'un kilomètre en centimes, et part du prix mise de côté pour les cotisations. */
  costKm: number;
  social: number;
};
/** Repères donnés au chauffeur avant d'accepter. Des faits, jamais une note. */
export type Trust = { rides: number; since: string | null };
/** Critère de tri choisi par le client : le prix, les émissions ou la conduite. */
export type SortBy = 'price' | 'green' | 'smooth';
export type Profile =
  | {
      role: 'client';
      name: string;
      phone?: string;
      doorCheck?: boolean;
      /** Chauffeur qui a amené ce client. Il change le prélèvement, donc le gain annoncé. Fixé par le serveur. */
      origin?: { byDriver: string | null };
      /** Ce compte reçoit des notifications : sa demande reste publiée quand le téléphone est verrouillé. Fixé par le serveur. */
      reachable?: boolean;
      /** Fixé par le serveur. */
      trust?: Trust;
    }
  | {
      role: 'driver';
      name: string;
      phone?: string;
      car: CarCard;
      note?: string;
      home?: Address;
      /** Un taxi, titulaire d'une autorisation de stationnement, peut montrer sa position et sa disponibilité. */
      taxi?: boolean;
      /** Raison qui interdit de prendre la route, donnée par le serveur. */
      blocked?: string;
      facts?: DriverFacts;
    };

export type RouteInfo = { line: Line; meters: number; seconds: number; estimated?: boolean };

export type Order =
  | { kind: 'search'; from: Address; to: Address }
  | { kind: 'sort'; by: SortBy }
  | { kind: 'forget' }
  /** Sans chauffeur, la demande est ouverte à tous ceux qui sont assez près. `price` : le prix que la personne a sous les yeux. */
  | { kind: 'request'; driverId?: string; price?: number }
  /** Le client annule sa demande ou sa course ; le chauffeur rend une course qu'il ne peut plus assurer. */
  | { kind: 'cancel' }
  | { kind: 'aboard' }
  | { kind: 'home' }
  | { kind: 'online' }
  | { kind: 'offline' }
  | { kind: 'pause' }
  | { kind: 'openReturn'; to: Address; discount: number; maxDetourMin: number }
  | { kind: 'closeReturn' }
  | { kind: 'take'; requestId: string }
  | { kind: 'pass'; requestId: string }
  | { kind: 'here' }
  | { kind: 'start' }
  | { kind: 'finish' }
  /** Va vers le secteur conseillé. L'attente annoncée sera comparée à l'attente constatée. */
  | { kind: 'follow' }
  /** Réponse du passager à une vérification, puis explication du chauffeur. */
  | { kind: 'answer'; check: string; says: ClientSays }
  | { kind: 'explain'; check: string; why: Reason }
  /** Alerte et levée d'alerte, à tout moment, par l'un ou par l'autre. Jamais montrées à l'autre personne. */
  | { kind: 'alarm'; level: Level }
  | { kind: 'calm'; how: Closing }
  /** Un proche a vu l'alerte : son téléphone a répondu à celui de la personne, qui le dit au monde. */
  | { kind: 'noted'; name: string };

export type Reply = { ok: true } | { ok: false; reason: string };

export type Proposal = {
  driverId: string;
  name: string;
  /** « return » : la personne passe sur sa route. « direct » : elle vient exprès. */
  kind: 'return' | 'direct';
  price: number;
  /** Prix sans la remise du retour ni l'aide du lieu. */
  full: number;
  waitMin: number;
  toward: string | null;
  car: Omit<CarCard, 'plate'>;
  note: string | null;
  known: boolean;
  /** Émissions prévues en grammes, approche à vide comprise : échappement, total, et même course en voiture à essence moyenne. */
  carbon: { direct: number; total: number; reference: number };
  /** Conduite mesurée du chauffeur. Rien tant qu'elle repose sur trop peu de kilomètres. */
  drive: { value: number; class: DriveClass | null } | null;
  points: number;
};
export type Sponsor = { id: string; name: string; amount: number };
export type RideState = 'approach' | 'arrived' | 'onboard' | 'door' | 'done' | 'cancelled';
/** Voiture suivie : sa position, et sa distance déjà parcourue sur le tracé. */
/** Voiture suivie. `by` dit quel téléphone donne sa position : à bord, celui du passager prend le relais si celui du chauffeur se tait. */
export type Tracked = { at: LngLat; ahead: LngLat; ageS: number; meters: number; by: 'driver' | 'client' };

/** Déroulement comparé au trajet prévu. Ce qui inquiète un passager n'est jamais montré au chauffeur. */
export type SafeView = {
  offM: number;
  extraM: number;
  lateMin: number;
  check: {
    id: string;
    kind: Anomaly;
    stage: CheckStage;
    until: number | null;
    minutes: number;
    extraM: number;
    driver: Reason | null;
  } | null;
};
/** Alerte en cours de la personne qui la lit. */
export type AlarmView = { id: string; level: Level; at: number; seen: { name: string; at: number }[] };

export type RideView = {
  id: string;
  state: RideState;
  kind: 'return' | 'direct';
  price: number;
  clientPays: number;
  sponsor: Sponsor | null;
  from: Address;
  to: Address;
  route: RouteInfo;
  approach: RouteInfo | null;
  car: Tracked | null;
  minutes: number;
  /** Rang du motif coloré affiché par les deux téléphones au moment de se retrouver. */
  signal: number;
  other: { name: string; phone: string | null; at: LngLat | null; car: CarCard | null };
  doorUntil: number | null;
  net: number | null;
  /** Itinéraire du moment quand la voiture a quitté le trajet prévu. */
  guide: RouteInfo | null;
  safe: SafeView;
  carbon: { direct: number; total: number; reference: number };
  drive: { value: number; class: DriveClass | null } | null;
};

/** Bilan de la dernière course close, pour l'écran de fin et l'historique du téléphone. */
export type RideEnd = {
  id: string;
  state: 'done' | 'cancelled';
  at: number;
  name: string;
  kind: 'return' | 'direct';
  from: Address;
  to: Address;
  meters: number;
  price: number;
  clientPays: number;
  net: number;
  sponsor: Sponsor | null;
  /** Bilan carbone et points de la personne qui lit. Vides pour une course annulée. */
  carbon: Footprint | null;
  points: PointLine[];
  /** Distance entre la descente et la destination prévue, quand elle étonne. */
  awayM: number;
  checks: number;
};

export type ClientView = {
  role: 'client';
  state: 'present' | 'search' | 'request' | 'ride';
  search: {
    from: Address;
    to: Address;
    route: RouteInfo;
    proposals: Proposal[];
    sponsor: Sponsor | null;
    fromPrice: number;
    by: SortBy;
  } | null;
  /** `pushed` : la réponse arrivera aussi par notification, écran verrouillé. */
  request: { proposal: Proposal | null; expiresAt: number; seenBy: number; pushed: boolean } | null;
  ride: RideView | null;
  last: RideEnd | null;
  alarm: AlarmView | null;
  /** Dernière nouvelle à annoncer, une seule fois. */
  notice: { id: number; text: string } | null;
};
export type DriverRequest = {
  id: string;
  mine: boolean;
  kind: 'return' | 'direct';
  name: string;
  cell: string;
  to: Address;
  line: Line;
  meters: number;
  price: number;
  net: number;
  approachMin: number;
  rideMin: number;
  extraMin: number;
  /** Gain moyen par heure, trajets à vide compris, sans puis avec cette course. En centimes. */
  hourBefore: number;
  hourAfter: number;
  /** Ce qui reste vraiment au chauffeur : ses kilomètres, à vide compris, et ses cotisations retirés. */
  leaves: number;
  points: number;
  trust: Trust | null;
  expiresAt: number;
};
export type AdviceOption = Omit<Option, 'at'> & { at: LngLat };
/** Où attendre, et pourquoi. `record` : ce que valaient les conseils déjà suivis. */
export type AdviceView = {
  move: boolean;
  gain: number;
  best: AdviceOption;
  stay: { perHour: number; waitMin: number; looks: number; asks: number; free: number };
  others: AdviceOption[];
  record: { followed: number; promised: number; found: number } | null;
};
export type DriverView = {
  role: 'driver';
  state: 'off' | 'free' | 'return' | 'approach' | 'arrived' | 'ride' | 'pause';
  direction: { to: Address; discount: number; maxDetourMin: number; line: Line | null; seenBy: number } | null;
  /** Donné à un chauffeur libre qui n'a aucune demande. */
  advice: AdviceView | null;
  /** Secteur conseillé vers lequel il se dirige. */
  going: { name: string; at: LngLat; arrived: boolean } | null;
  requests: DriverRequest[];
  ride: RideView | null;
  last: RideEnd | null;
  /** `leaves` : ce qui reste après les kilomètres et les cotisations. `streakS` : service depuis la dernière vraie pause. */
  day: {
    net: number;
    leaves: number;
    rides: number;
    returns: number;
    onlineS: number;
    emptyM: number;
    paidM: number;
    streakS: number;
  };
  alarm: AlarmView | null;
  notice: { id: number; text: string } | null;
};
export type Me = ClientView | DriverView;

/**
 * Voiture anonyme : identifiant tiré au hasard, position dans la tuile, cap en degrés, puis un nombre qui vaut
 * un pour une voiture électrique et deux pour un taxi libre, additionnés.
 */
export type PublicCar = [id: string, x: number, y: number, heading: number, marks: number];
export const ELECTRIC = 1;
export const TAXI_FREE = 2;
/** Direction ouverte : le trajet d'un retour, sans son début, et la distance déjà parcourue arrondie à cent mètres. */
export type PublicDirection = { id: string; line: Line; from: number; toward: string; inMin: number; electric: boolean };
export type DemandCell = [cell: string, present: number, searching: number, requesting: number];
export type Place = { id: string; name: string; what: string; at: LngLat; amount: number; label: string };
export type ClientTile = { role: 'client'; tile: string; cars: PublicCar[]; directions: PublicDirection[]; places: Place[] };
export type DriverTile = {
  role: 'driver';
  tile: string;
  cells: DemandCell[];
  totals: [present: number, searching: number, requesting: number, riding: number];
};
export type CityTile = ClientTile | DriverTile;

/** Ce que l'hôte sait de la personne : son nom et sa voiture viennent de lui quand il tient les comptes. */
export type Myself = { name: string; car?: CarCard; home?: Address };
export const myself = (p: Profile): Myself =>
  p.role === 'driver' ? { name: p.name, car: p.car, home: p.home } : { name: p.name };

export type ToServer =
  | { t: 'hello'; v: number; session: string; profile: Profile; at?: LngLat }
  | { t: 'position'; at: LngLat; heading?: number | null }
  | { t: 'frame'; tiles: string[] }
  /** Signe de vie, quand le transport n'en donne pas lui-même. */
  | { t: 'ping' }
  | { t: 'order'; n: string; order: Order }
  /** Opération du contrat (docs/API.md), par le même lien que la carte. */
  | { t: 'call'; n: string; name: string; input: unknown };
export type ToPhone =
  | { t: 'welcome'; id: string; realm: Realm; now: number; display: Display; you: Myself }
  /** `lines` : tracés cités pour la première fois. Partout ailleurs, un tracé est remplacé par son numéro. */
  | { t: 'city'; tiles: CityTile[]; now: number; lines?: Record<string, Line> }
  | { t: 'me'; me: Me; now: number; lines?: Record<string, Line> }
  | { t: 'reply'; n: string; reply: Reply }
  | { t: 'result'; n: string; value?: unknown; error?: { code: string; message: string } }
  | { t: 'bye'; reason: string };

/** Ce qu'un client voit des voitures avant de réserver. Le droit applicable en décide. */
export type Display = 'directions' | 'network' | 'exact';
