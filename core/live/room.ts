/**
 * Salon d'essai : plusieurs téléphones partagent un monde réel sans serveur. Le téléphone de l'organisateur fait tourner le moteur ;
 * un relais public transporte des messages qu'il ne peut pas lire.
 *
 * Chaque invité négocie sa propre clé avec l'organisateur (ECDH P-256, puis HKDF et AES-GCM). La clé publique de l'organisateur voyage
 * dans le lien d'invitation : un invité ne peut lire ni les messages d'un autre, ni la position d'un client avant l'accord prévu par les règles.
 */
const { subtle } = globalThis.crypto;
const CURVE = { name: 'ECDH', namedCurve: 'P-256' } as const;
const PUBLIC_BYTES = 65;
const IV_BYTES = 12;
const utf8 = new TextEncoder();
const text = new TextDecoder();
type Bytes = Uint8Array<ArrayBuffer>;

export const toText = (b: Uint8Array) =>
  btoa(String.fromCharCode(...b))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
export const toBytes = (t: string): Bytes => {
  const raw = atob(t.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};

/** Relais publics d'essai, dans l'ordre où ils sont tentés. Aucun compte, aucune garantie : ils ne conviennent pas à un service. */
export const RELAYS = [
  // Port 443 : le seul que laissent passer certains réseaux d'entreprise ou d'hôtel.
  'wss://mqtt.eclipseprojects.io/mqtt',
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
  'wss://test.mosquitto.org:8081/mqtt',
] as const;

export type Invitation = { room: string; relay: string; key: string };
/** Un relais public est désigné par son rang ; un relais à soi, par son adresse. */
export function invitationText(i: Invitation) {
  const rank = RELAYS.indexOf(i.relay as (typeof RELAYS)[number]);
  return `${i.room}.${rank >= 0 ? rank : toText(utf8.encode(i.relay))}.${i.key}`;
}
export function readInvitation(t: string): Invitation | null {
  const m = /^([\w-]{16})\.([\w-]{1,200})\.([\w-]{87})$/.exec(t);
  if (!m) return null;
  let relay: string | undefined = RELAYS[/^\d$/.test(m[2]) ? Number(m[2]) : -1];
  if (!relay)
    try {
      relay = text.decode(toBytes(m[2]));
    } catch {
      return null;
    }
  // Seule une adresse de relais est acceptée : un lien piégé n'ouvre rien d'autre.
  return /^wss:\/\/[\w.-]+(:\d+)?\/[\w/.-]*$|^ws:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/[\w/.-]*$/.test(relay)
    ? { room: m[1], relay, key: m[3] }
    : null;
}
export const topics = {
  toHost: (room: string) => `robert-essai/${room}/h`,
  toGuest: (room: string, guest: string) => `robert-essai/${room}/${guest}`,
};

type Pair = { up: CryptoKey; down: CryptoKey };
async function derive(mine: CryptoKey, theirs: Bytes, room: string): Promise<Pair> {
  const pub = await subtle.importKey('raw', theirs, CURVE, false, []);
  const secret = await subtle.importKey('raw', await subtle.deriveBits({ name: 'ECDH', public: pub }, mine, 256), 'HKDF', false, [
    'deriveKey',
  ]);
  const key = (info: string) =>
    subtle.deriveKey(
      { name: 'HKDF', hash: 'SHA-256', salt: utf8.encode(room), info: utf8.encode(info) },
      secret,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt'],
    );
  return { up: await key('invité vers organisateur'), down: await key('organisateur vers invité') };
}
async function lock(key: CryptoKey, value: unknown): Promise<Bytes> {
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const body = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv }, key, utf8.encode(JSON.stringify(value))));
  const out = new Uint8Array(IV_BYTES + body.length);
  out.set(iv);
  out.set(body, IV_BYTES);
  return out;
}
async function unlock<T>(key: CryptoKey, data: Bytes): Promise<T | null> {
  try {
    const plain = await subtle.decrypt({ name: 'AES-GCM', iv: data.slice(0, IV_BYTES) }, key, data.slice(IV_BYTES));
    return JSON.parse(text.decode(plain));
  } catch {
    return null;
  }
}
/** Numéro d'ordre dans chaque message : un message rejoué par le relais est ignoré. */
type Framed = { n: number; m: string };

const guestName = async (pub: Bytes) => toText(new Uint8Array(await subtle.digest('SHA-256', pub)).slice(0, 16));

/** Côté organisateur : ouvre les messages des invités et ferme ceux qui leur sont destinés. */
export class HostKeys {
  readonly room = toText(crypto.getRandomValues(new Uint8Array(12)));
  readonly publicKey: string;
  private secret: CryptoKey;
  private guests = new Map<string, Promise<{ name: string; pair: Pair; seen: number; sent: number }>>();
  private constructor(secret: CryptoKey, pub: Bytes) {
    this.secret = secret;
    this.publicKey = toText(pub);
  }
  static async make() {
    const pair = await subtle.generateKey(CURVE, true, ['deriveBits']);
    return new HostKeys(pair.privateKey, new Uint8Array(await subtle.exportKey('raw', pair.publicKey)));
  }
  async open(frame: Bytes): Promise<{ guest: string; raw: string } | null> {
    if (frame.length < PUBLIC_BYTES + IV_BYTES + 17) return null;
    const pub = frame.slice(0, PUBLIC_BYTES);
    const id = toText(pub);
    let entry = this.guests.get(id);
    if (!entry) {
      // Une limite simple : un salon d'essai n'accueille pas une foule.
      if (this.guests.size >= 40) return null;
      entry = Promise.all([guestName(pub), derive(this.secret, pub, this.room)]).then(([name, pair]) => ({
        name,
        pair,
        seen: 0,
        sent: 0,
      }));
      entry.catch(() => this.guests.delete(id));
      this.guests.set(id, entry);
    }
    const g = await entry.catch(() => null);
    const body = g && (await unlock<Framed>(g.pair.up, frame.slice(PUBLIC_BYTES)));
    if (!g || !body || body.n <= g.seen) return null;
    g.seen = body.n;
    return { guest: g.name, raw: body.m };
  }
  async seal(guest: string, raw: string): Promise<Bytes | null> {
    for (const entry of this.guests.values()) {
      const g = await entry.catch(() => null);
      if (g?.name === guest) return lock(g.pair.down, { n: ++g.sent, m: raw } satisfies Framed);
    }
    return null;
  }
}

/** Côté invité : une clé neuve par connexion. */
export class GuestKeys {
  readonly name: string;
  private pub: Bytes;
  private pair: Pair;
  private sent = 0;
  private seen = 0;
  private constructor(name: string, pub: Bytes, pair: Pair) {
    this.name = name;
    this.pub = pub;
    this.pair = pair;
  }
  static async make(i: Invitation) {
    const mine = await subtle.generateKey(CURVE, true, ['deriveBits']);
    const pub = new Uint8Array(await subtle.exportKey('raw', mine.publicKey));
    return new GuestKeys(await guestName(pub), pub, await derive(mine.privateKey, toBytes(i.key), i.room));
  }
  async seal(raw: string): Promise<Bytes> {
    const body = await lock(this.pair.up, { n: ++this.sent, m: raw } satisfies Framed);
    const out = new Uint8Array(PUBLIC_BYTES + body.length);
    out.set(this.pub);
    out.set(body, PUBLIC_BYTES);
    return out;
  }
  async open(frame: Bytes): Promise<string | null> {
    const body = await unlock<Framed>(this.pair.down, frame);
    if (!body || body.n <= this.seen) return null;
    this.seen = body.n;
    return body.m;
  }
}
