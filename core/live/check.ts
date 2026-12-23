import type { Address } from '../domain/geo.ts';
import type { LngLat } from './grid.ts';
import type { Order, Profile, ToServer } from './protocol.ts';

/**
 * Lecture stricte de ce qu'un téléphone envoie. Un message mal formé, trop long ou hors de France est refusé ici :
 * le monde ne reçoit que des valeurs propres.
 */
type Raw = Record<string, unknown>;
const isObject = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown, max: number, min = 1) => {
  if (typeof v !== 'string') return null;
  // Les caractères de commande et de changement de sens serviraient à déguiser un nom.
  const t = v.replace(/\p{C}/gu, '').trim();
  return t.length >= min && t.length <= max ? t : null;
};
const number = (v: unknown, min: number, max: number) => (typeof v === 'number' && v >= min && v <= max ? v : null);
const maybe = <T>(v: unknown, read: (v: unknown) => T | null): T | undefined | null =>
  v === undefined || v === null ? undefined : read(v);

export function readPoint(v: unknown): LngLat | null {
  if (!Array.isArray(v) || v.length !== 2) return null;
  const lon = number(v[0], -5.3, 9.8);
  const lat = number(v[1], 41.2, 51.3);
  return lon === null || lat === null ? null : [lon, lat];
}
function address(v: unknown): Address | null {
  if (!isObject(v)) return null;
  const p = readPoint([v.lon, v.lat]);
  const label = text(v.label, 140);
  return p && label ? { label, lon: p[0], lat: p[1] } : null;
}
const phone = (v: unknown) => (typeof v === 'string' && /^\+?[\d ]{8,20}$/.test(v) ? v : null);
const id = (v: unknown) => (typeof v === 'string' && /^[\w-]{1,64}$/.test(v) ? v : null);

function profile(v: unknown): Profile | null {
  if (!isObject(v)) return null;
  const name = text(v.name, 40);
  const tel = maybe(v.phone, phone);
  if (!name || tel === null) return null;
  if (v.role === 'client') {
    const trusted = maybe(v.trusted, (t) => text(t, 40));
    if (trusted === null) return null;
    return { role: 'client', name, phone: tel, trusted, doorCheck: v.doorCheck === true };
  }
  if (v.role !== 'driver' || !isObject(v.car)) return null;
  const { car } = v;
  const model = text(car.model, 40);
  const color = text(car.color, 24);
  const plate = text(car.plate, 12);
  const seats = number(car.seats, 1, 8);
  const note = maybe(v.note, (t) => text(t, 60));
  const home = maybe(v.home, address);
  if (!model || !color || !plate || !seats || note === null || home === null) return null;
  // Le statut de taxi n'est jamais déclaré par le téléphone : il se vérifie.
  return { role: 'driver', name, phone: tel, note, home, car: { model, color, plate, seats, electric: car.electric === true } };
}

const PLAIN = new Set([
  'forget',
  'cancel',
  'aboard',
  'home',
  'online',
  'offline',
  'pause',
  'closeReturn',
  'here',
  'start',
  'finish',
]);
export function readOrder(v: unknown): Order | null {
  if (!isObject(v) || typeof v.kind !== 'string') return null;
  if (PLAIN.has(v.kind)) return { kind: v.kind } as Order;
  if (v.kind === 'search') {
    const from = address(v.from);
    const to = address(v.to);
    return from && to && { kind: 'search', from, to };
  }
  if (v.kind === 'request') {
    const driverId = maybe(v.driverId, id);
    const price = maybe(v.price, (p) => number(p, 0, 1_000_000));
    return driverId === null || price === null ? null : { kind: 'request', driverId, price };
  }
  if (v.kind === 'take' || v.kind === 'pass') {
    const requestId = id(v.requestId);
    return requestId ? { kind: v.kind, requestId } : null;
  }
  if (v.kind === 'openReturn') {
    const to = address(v.to);
    const discount = number(v.discount, 0, 0.5);
    const maxDetourMin = number(v.maxDetourMin, 0, 30);
    return to && discount !== null && maxDetourMin !== null ? { kind: 'openReturn', to, discount, maxDetourMin } : null;
  }
  return null;
}

export function readMessage(raw: string): ToServer | null {
  let v: unknown;
  try {
    v = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isObject(v)) return null;
  if (v.t === 'hello') {
    const session = typeof v.session === 'string' && /^[\w-]{16,100}$/.test(v.session) ? v.session : null;
    const who = profile(v.profile);
    const at = maybe(v.at, readPoint);
    const version = number(v.v, 1, 1000);
    return session && who && at !== null && version ? { t: 'hello', v: version, session, profile: who, at } : null;
  }
  if (v.t === 'position') {
    const at = readPoint(v.at);
    return at && { t: 'position', at, heading: number(v.heading, 0, 360) };
  }
  if (v.t === 'frame') {
    if (
      !Array.isArray(v.tiles) ||
      v.tiles.length > 12 ||
      !v.tiles.every((x) => typeof x === 'string' && /^\d{1,4}\/\d{1,4}$/.test(x))
    )
      return null;
    return { t: 'frame', tiles: v.tiles as string[] };
  }
  if (v.t === 'order') {
    const n = id(v.n);
    const order = readOrder(v.order);
    return n && order ? { t: 'order', n, order } : null;
  }
  return null;
}
