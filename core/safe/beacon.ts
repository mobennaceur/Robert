import { RELAYS, toBytes, toText } from '../live/room.ts';

/**
 * Suivi d'une course par un proche, sans serveur : le téléphone de la personne chiffre ce qu'il montre et le confie à un relais public.
 * La clé voyage dans la partie du lien que le navigateur n'envoie à personne : le relais transporte des messages qu'il ne peut pas lire.
 * Le lien vaut autorisation : qui le possède voit la course, et rien d'autre.
 */
const { subtle } = globalThis.crypto;
type Bytes = Uint8Array<ArrayBuffer>;
const IV_BYTES = 12;
const utf8 = new TextEncoder();
const text = new TextDecoder();

export type Beacon = { room: string; relay: string; key: string };
export const newBeacon = (relay: string): Beacon => ({
  room: toText(crypto.getRandomValues(new Uint8Array(12))),
  relay,
  key: toText(crypto.getRandomValues(new Uint8Array(32))),
});
export function beaconText(b: Beacon): string {
  const rank = RELAYS.indexOf(b.relay as (typeof RELAYS)[number]);
  return `${b.room}.${rank >= 0 ? rank : toText(utf8.encode(b.relay))}.${b.key}`;
}
export function readBeacon(t: string): Beacon | null {
  const m = /^([\w-]{16})\.([\w-]{1,200})\.([\w-]{43})$/.exec(t);
  if (!m) return null;
  let relay: string | undefined = /^\d$/.test(m[2]) ? RELAYS[Number(m[2])] : undefined;
  if (!relay && !/^\d$/.test(m[2]))
    try {
      relay = text.decode(toBytes(m[2]));
    } catch {
      return null;
    }
  // Seule une adresse de relais est acceptée : un lien piégé n'ouvre rien d'autre.
  return relay && /^wss:\/\/[\w.-]+(:\d+)?\/[\w/.-]*$|^ws:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/[\w/.-]*$/.test(relay)
    ? { room: m[1], relay, key: m[3] }
    : null;
}
/** Sujets du relais : ce que voit le proche, puis ce qu'il répond. */
export const beaconTopics = (room: string) => ({ view: `robert-suivi/${room}/v`, back: `robert-suivi/${room}/r` });

/** Chiffre et déchiffre les messages d'un suivi. Un message rejoué ou modifié par le relais est ignoré. */
export class Seal {
  private key: Promise<CryptoKey>;
  private count = Date.now();
  private seen = 0;
  constructor(b: Beacon) {
    this.key = subtle.importKey('raw', toBytes(b.key), 'AES-GCM', false, ['encrypt', 'decrypt']);
  }
  async close(value: unknown, way: 'view' | 'back'): Promise<Bytes> {
    const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
    const body = utf8.encode(JSON.stringify({ n: ++this.count, way, value }));
    const sealed = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv }, await this.key, body));
    const out = new Uint8Array(IV_BYTES + sealed.length);
    out.set(iv);
    out.set(sealed, IV_BYTES);
    return out;
  }
  async open<T>(data: Bytes, way: 'view' | 'back'): Promise<T | null> {
    try {
      const plain = await subtle.decrypt({ name: 'AES-GCM', iv: data.slice(0, IV_BYTES) }, await this.key, data.slice(IV_BYTES));
      const m = JSON.parse(text.decode(plain)) as { n: number; way: string; value: T };
      // Le sens du message en fait partie : un proche ne peut pas se faire passer pour la voiture.
      if (m.way !== way || (way === 'view' && m.n <= this.seen)) return null;
      if (way === 'view') this.seen = m.n;
      return m.value;
    } catch {
      return null;
    }
  }
}
