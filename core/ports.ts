import type { Address, Point, Route } from './domain/geo.ts';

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
  emit(event: AppEvent): void;
  log(level: 'info' | 'warn' | 'error', message: string, data?: Record<string, unknown>): void;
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
