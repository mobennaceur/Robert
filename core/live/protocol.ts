import type { Address, Line } from '../domain/geo.ts';
import type { LngLat } from './grid.ts';

export const PROTOCOL = 2;
export type Role = 'client' | 'driver';
/** Le monde réel et la simulation ne partagent ni moteur, ni connexion, ni identifiants. */
export type Realm = 'real' | 'simulation';

export type CarCard = { model: string; color: string; plate: string; electric: boolean; seats: number };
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
    };

export type RouteInfo = { line: Line; meters: number; seconds: number; estimated?: boolean };

export type Order =
  | { kind: 'search'; from: Address; to: Address }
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
  | { kind: 'finish' };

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
};
export type Sponsor = { id: string; name: string; amount: number };
export type RideState = 'approach' | 'arrived' | 'onboard' | 'door' | 'done' | 'cancelled';
/** Voiture suivie : sa position, et sa distance déjà parcourue sur le tracé. */
export type Tracked = { at: LngLat; ahead: LngLat; ageS: number; meters: number };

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
  } | null;
  /** `pushed` : la réponse arrivera aussi par notification, écran verrouillé. */
  request: { proposal: Proposal | null; expiresAt: number; seenBy: number; pushed: boolean } | null;
  ride: RideView | null;
  last: RideEnd | null;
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
  expiresAt: number;
};
export type DriverView = {
  role: 'driver';
  state: 'off' | 'free' | 'return' | 'approach' | 'arrived' | 'ride' | 'pause';
  direction: { to: Address; discount: number; maxDetourMin: number; line: Line | null; seenBy: number } | null;
  /**
   * Secteur proche où il manque le plus de voitures. Donné à un chauffeur libre qui n'a aucune demande.
   * `free` compte les autres chauffeurs libres déjà sur place. `worth` dit si le trajet à vide se justifie.
   */
  hint: { at: LngLat; searching: number; free: number; minutes: number; worth: boolean } | null;
  requests: DriverRequest[];
  ride: RideView | null;
  last: RideEnd | null;
  day: { net: number; rides: number; returns: number; onlineS: number; emptyM: number; paidM: number };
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

export type ToServer =
  | { t: 'hello'; v: number; session: string; profile: Profile; at?: LngLat }
  | { t: 'position'; at: LngLat; heading?: number | null }
  | { t: 'frame'; tiles: string[] }
  /** Signe de vie, quand le transport n'en donne pas lui-même. */
  | { t: 'ping' }
  | { t: 'order'; n: string; order: Order };
export type ToPhone =
  | { t: 'welcome'; id: string; realm: Realm; now: number; display: Display }
  /** `lines` : tracés cités pour la première fois. Partout ailleurs, un tracé est remplacé par son numéro. */
  | { t: 'city'; tiles: CityTile[]; now: number; lines?: Record<string, Line> }
  | { t: 'me'; me: Me; now: number; lines?: Record<string, Line> }
  | { t: 'reply'; n: string; reply: Reply }
  | { t: 'bye'; reason: string };

/** Ce qu'un client voit des voitures avant de réserver. Le droit applicable en décide. */
export type Display = 'directions' | 'network' | 'exact';
