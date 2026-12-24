import type { Address, Point, Route } from './domain/geo.ts';
import type { SpeedLimits } from './drive/limits.ts';
import type { Profile, RideView } from './live/protocol.ts';
import type { Alarm } from './safe/alarm.ts';

/** Tout ce que le moteur demande au monde extérieur. Chaque élément se remplace sans toucher au reste. */
export interface Ports {
  mode: 'local' | 'server';
  now(): string;
  /** Identifiant aléatoire, impossible à deviner. */
  id(): string;
  hash(password: string): Promise<string>;
  verify(password: string, hash: string): Promise<boolean>;
  geo: Geo;
  sights: Sights;
  /** Course en cours d'une personne, lue en mémoire. Absent quand l'hôte ne tient pas de carte en direct. */
  live?: LivePort;
  /** Passerelle SMS. Absente, les messages partent du téléphone de la personne, et l'application le dit. */
  sms?: SmsPort;
  /** Limitations de vitesse, rue par rue. Absentes, la vitesse sort du calcul de la note, et l'application le dit. */
  limits?: SpeedLimits;
  emit(event: AppEvent): void;
  log(level: 'info' | 'warn' | 'error', message: string, data?: Record<string, unknown>): void;
}

export type Followed = { now: number; ride: RideView; alarm: Alarm | null; profile: Profile };
export interface LivePort {
  follow(accountId: string): Followed | null;
  seen(accountId: string, name: string): void;
}
/** Envoi d'un SMS par un prestataire. Aucun n'est branché : l'adaptateur s'écrit avec la clé du compte choisi. */
export interface SmsPort {
  send(to: string, text: string): Promise<void>;
}

export interface Geo {
  search(text: string, near?: Point): Promise<Address[]>;
  reverse(point: Point): Promise<Address | null>;
  route(from: Point, to: Point): Promise<Route>;
}

export type Sight = Point & { title: string; text: string; url: string; image: string | null };
export interface Sights {
  around(points: Point[], radiusM: number): Promise<Sight[]>;
}

/** Changement à signaler aux écrans ouverts et, si besoin, par notification. */
export type AppEvent = { accountId: string; kind: string; rideId?: string; notice?: { title: string; body: string } };

export const randomId = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(15));
  let out = '';
  for (const b of bytes) out += (b % 32).toString(32) + (b >> 5).toString(8);
  return out.slice(0, 26);
};

/** Code à chiffres tiré au hasard. Chaque chiffre a la même chance : les octets qui avantageraient les premiers sont écartés. */
export function digits(length: number): string {
  let out = '';
  while (out.length < length) {
    const byte = crypto.getRandomValues(new Uint8Array(1))[0];
    if (byte >= 250) continue;
    out += byte % 10;
  }
  return out;
}
