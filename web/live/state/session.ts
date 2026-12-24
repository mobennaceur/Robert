import { signal } from '@preact/signals';
import type { Input, OpName, Output } from '../../../core/api/index.ts';
import type { Line } from '../../../core/domain/geo.ts';
import type { LngLat } from '../../../core/live/grid.ts';
import { unpack } from '../../../core/live/lines.ts';
import {
  type CityTile,
  type Display,
  type Me,
  type Myself,
  type Order,
  PROTOCOL,
  type Profile,
  type Reply,
  type ToPhone,
  type ToServer,
} from '../../../core/live/protocol.ts';

/** Transport vers un monde : appel direct, WebSocket ou salon chiffré. La session ne fait pas la différence. */
export type Pipe = { send(m: ToServer): void; close(): void };
export type Hear = { open(): void; message(m: ToPhone): void; lost(reason?: string): void };
export type OpenPipe = (hear: Hear) => Pipe;

const WAITS = [0.5, 1, 2, 4, 8, 15];
/** Au-delà, l'écran dit que le réseau manque au lieu de laisser attendre. */
const PATIENCE_MS = 12_000;
/** Refus prévu par le contrat, ou panne : dans les deux cas, une phrase lisible. */
export class Refused extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}
type Asked = { name: string; input: unknown; done: (value: unknown) => void; fail: (e: Refused) => void; timer: Timer };
type Timer = ReturnType<typeof setTimeout>;

/** Lien d'un téléphone avec un monde : il présente la personne, garde sa vue à jour et se rétablit seul après une coupure. */
export class Session {
  readonly state = signal<'opening' | 'live' | 'lost' | 'closed'>('opening');
  readonly me = signal<Me | null>(null);
  readonly city = signal<ReadonlyMap<string, CityTile>>(new Map());
  readonly display = signal<Display>('network');
  readonly reason = signal<string | null>(null);
  /** Nom et voiture connus de l'hôte. Sur un serveur, ils viennent du compte. */
  readonly you = signal<Myself | null>(null);
  id = '';
  /** Vitesse de l'horloge du monde. Elle ne dépasse un que dans la simulation. */
  rate: () => number = () => 1;
  private key: string;
  private profile: Profile;
  private at: LngLat | null;
  private openPipe: OpenPipe;
  private pipe: Pipe | null = null;
  private clock = { now: Date.now(), at: performance.now() };
  private lines = new Map<string, Line>();
  private waiting = new Map<string, { order: Order; done: (r: Reply) => void; timer: ReturnType<typeof setTimeout> }>();
  private asked = new Map<string, Asked>();
  private tiles: string[] = [];
  private tries = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private count = 0;

  constructor(open: OpenPipe, key: string, profile: Profile, at: LngLat | null) {
    this.openPipe = open;
    this.key = key;
    this.profile = profile;
    this.at = at;
    this.connect();
  }

  /** Heure du monde, celle des comptes à rebours et des heures d'arrivée. */
  now = () => this.clock.now + (performance.now() - this.clock.at) * this.rate();

  private connect = () => {
    clearTimeout(this.timer);
    if (this.state.value === 'closed') return;
    let mine: Pipe | null = null;
    const current = () => this.pipe === mine;
    mine = this.openPipe({
      open: () => queueMicrotask(() => current() && this.greet()),
      message: (m) => current() && this.hear(m),
      lost: () => queueMicrotask(() => current() && this.lost()),
    });
    this.pipe = mine;
  };
  private greet() {
    this.pipe?.send({ t: 'hello', v: PROTOCOL, session: this.key, profile: this.profile, at: this.at ?? undefined });
  }
  private lost() {
    this.pipe = null;
    if (this.state.value === 'closed') return;
    this.state.value = 'lost';
    // Un délai tiré au hasard évite que mille téléphones reviennent à la même seconde après une panne.
    const wait = WAITS[Math.min(this.tries++, WAITS.length - 1)] * (0.7 + Math.random() * 0.6);
    this.timer = setTimeout(this.connect, wait * 1000);
  }
  /** Retour au premier plan : inutile d'attendre la fin du délai. */
  hurry = () => {
    if (this.state.value !== 'lost') return;
    this.tries = 0;
    this.connect();
  };

  private hear(m: ToPhone) {
    if ('now' in m) this.clock = { now: m.now, at: performance.now() };
    if ('lines' in m && m.lines) for (const [id, line] of Object.entries(m.lines)) this.lines.set(id, line);
    if (m.t === 'welcome') {
      this.id = m.id;
      this.you.value = m.you;
      this.display.value = m.display;
      this.lines.clear();
      this.tries = 0;
      this.state.value = 'live';
      this.reason.value = null;
      if (this.tiles.length) this.pipe?.send({ t: 'frame', tiles: this.tiles });
      // Les ordres partis pendant la coupure sont répétés : leur numéro empêche une double exécution.
      for (const [n, { order }] of this.waiting) this.pipe?.send({ t: 'order', n, order });
      for (const [n, { name, input }] of this.asked) this.pipe?.send({ t: 'call', n, name, input });
    } else if (m.t === 'me') this.me.value = unpack(m.me, this.lines);
    else if (m.t === 'city') {
      const next = new Map([...this.city.value].filter(([name]) => this.tiles.includes(name)));
      for (const t of m.tiles) if (this.tiles.includes(t.tile)) next.set(t.tile, unpack(t, this.lines));
      this.city.value = next;
    } else if (m.t === 'reply') {
      const w = this.waiting.get(m.n);
      if (!w) return;
      clearTimeout(w.timer);
      this.waiting.delete(m.n);
      w.done(m.reply);
    } else if (m.t === 'result') {
      const w = this.asked.get(m.n);
      if (!w) return;
      clearTimeout(w.timer);
      this.asked.delete(m.n);
      if (m.error) w.fail(new Refused(m.error.code, m.error.message));
      else w.done(m.value);
    } else if (m.t === 'bye') {
      this.reason.value = m.reason;
      this.close();
    }
  }

  order(order: Order): Promise<Reply> {
    return new Promise((done) => {
      const n = `${this.key.slice(0, 6)}-${++this.count}`;
      const timer = setTimeout(() => {
        this.waiting.delete(n);
        done({ ok: false, reason: 'Le réseau ne répond pas. Votre demande n’est pas partie.' });
      }, PATIENCE_MS);
      this.waiting.set(n, { order, done, timer });
      if (this.state.value === 'live') this.pipe?.send({ t: 'order', n, order });
    });
  }
  /** Exécute une opération du service par le même lien que la carte. */
  call<N extends OpName>(name: N, input: Input<N>): Promise<Output<N>> {
    return new Promise((done, fail) => {
      const n = `${this.key.slice(0, 6)}-c${++this.count}`;
      const timer = setTimeout(() => {
        this.asked.delete(n);
        fail(new Refused('late', 'Le service ne répond pas. Réessayez dans un instant.'));
      }, PATIENCE_MS);
      this.asked.set(n, { name, input, done: done as (v: unknown) => void, fail, timer });
      if (this.state.value === 'live') this.pipe?.send({ t: 'call', n, name, input });
    });
  }
  position(at: LngLat, heading: number | null = null) {
    this.at = at;
    if (this.state.value === 'live') this.pipe?.send({ t: 'position', at, heading });
  }
  frame(tiles: string[]) {
    if (tiles.length === this.tiles.length && tiles.every((t) => this.tiles.includes(t))) return;
    this.tiles = tiles;
    if (this.state.value === 'live') this.pipe?.send({ t: 'frame', tiles });
  }
  /** Change le nom, la voiture ou un réglage de la personne, sans rompre ce qui est en cours. */
  introduce(profile: Profile) {
    this.profile = profile;
    if (this.state.value === 'live') this.greet();
  }
  close() {
    this.state.value = 'closed';
    clearTimeout(this.timer);
    const { pipe } = this;
    this.pipe = null;
    pipe?.close();
  }
}

export const makeKey = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return btoa(String.fromCharCode(...bytes)).replace(/[+/=]/g, (c) => ({ '+': '-', '/': '_', '=': '' })[c] as string);
};
