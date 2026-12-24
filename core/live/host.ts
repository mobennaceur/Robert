import type { Line, Point } from '../domain/geo.ts';
import { LineBook } from './lines.ts';
import {
  type CityTile,
  myself,
  type Order,
  PROTOCOL,
  type Profile,
  type Reply,
  type Role,
  type RouteInfo,
  type ToPhone,
  type ToServer,
} from './protocol.ts';
import type { RideStep, Signal } from './state.ts';
import type { World } from './world.ts';

export type Peer = {
  send(m: ToPhone): void;
  /** Envoi d'un texte déjà prêt. Une même ville part ainsi vers mille téléphones sans être récrite mille fois. */
  text?(raw: string): void;
  close?(): void;
};
export type Known = { id: string; profile: Profile };
export type HostOptions = {
  now?: () => number;
  /** Reconnaît la personne derrière une session. Sur un serveur, c'est son compte ; ailleurs, un identifiant tiré au hasard. */
  identify?: (hello: Extract<ToServer, { t: 'hello' }>) => Promise<Known | string> | Known | string;
  /** Calcule un trajet par les rues. L'hôte s'en charge : un prix ne dépend jamais d'une distance envoyée par un téléphone. */
  route?: (from: Point, to: Point) => Promise<RouteInfo> | RouteInfo;
  /** Enregistre les étapes d'une course, puis les alertes et les services terminés. Rien n'est annoncé avant. */
  save?: (steps: RideStep[], signals: Signal[]) => Promise<void>;
  /** Exécute une opération du contrat au nom de la personne. Le même lien sert ainsi à la carte et aux tableaux de bord. */
  call?: (personId: string, name: string, input: unknown, session: string) => Promise<unknown>;
  log?: (level: 'info' | 'warn' | 'error', message: string, data?: Record<string, unknown>) => void;
};
export type Wire = { receive(m: ToServer): Promise<void>; close(): void };
type Link = {
  peer: Peer;
  id: string | null;
  /** Session présentée à l'accueil. Un serveur la vérifie à chaque opération : un compte déconnecté n'y a plus accès. */
  session: string;
  role: Role;
  tiles: string[];
  /** Dernier texte envoyé, pour chaque tuile et pour la vue personnelle : rien ne repart sans avoir changé. */
  told: Map<string, string>;
  me: string;
  lines: Set<string>;
  sent: number;
  slot: number;
};
/** Silence au-delà duquel un signe de vie est envoyé : le téléphone sait ainsi que le lien tient. */
const QUIET_MS = 15_000;
type Page = { text: string; tile: CityTile; lines: Map<string, Line> };

/** Relie des téléphones à un monde, quel que soit le transport : appel direct, WebSocket ou salon chiffré. */
export class Host {
  readonly world: World;
  private options: HostOptions;
  private links = new Set<Link>();
  private people = new Map<string, Set<Link>>();
  private sessions = new Map<string, string>();
  /** Réponses déjà données : un ordre répété après une coupure n'est pas exécuté deux fois. */
  private replies = new Map<string, Map<string, Reply>>();
  private saving: Promise<void> = Promise.resolve();
  private count = 0;
  private slots = 0;
  private beats = 0;
  private book = new LineBook();

  constructor(world: World, options: HostOptions = {}) {
    this.world = world;
    this.options = options;
  }
  now = () => this.options.now?.() ?? Date.now();
  get size() {
    return this.links.size;
  }

  connect(peer: Peer): Wire {
    const link: Link = {
      peer,
      id: null,
      session: '',
      role: 'client',
      tiles: [],
      told: new Map(),
      me: '',
      lines: new Set(),
      sent: 0,
      slot: this.slots++,
    };
    this.links.add(link);
    return { receive: (m) => this.receive(link, m), close: () => this.drop(link) };
  }
  private drop(link: Link) {
    this.links.delete(link);
    const set = link.id ? this.people.get(link.id) : null;
    set?.delete(link);
    if (set && !set.size) this.people.delete(link.id as string);
  }

  private async receive(link: Link, m: ToServer): Promise<void> {
    if (m.t === 'hello') return this.hello(link, m);
    const { id } = link;
    if (!id) return link.peer.send({ t: 'bye', reason: 'Présentez-vous d’abord.' });
    const now = this.now();
    if (m.t === 'ping') return this.world.alive(id, now);
    if (m.t === 'position') {
      if (!this.world.position(id, { lon: m.at[0], lat: m.at[1] }, now, m.heading ?? null))
        this.options.log?.('warn', 'position ignorée', { person: id });
    } else if (m.t === 'frame') {
      link.tiles = m.tiles;
      link.told.clear();
      this.world.alive(id, now);
      this.show(link, now);
    } else if (m.t === 'call') {
      this.world.alive(id, now);
      await this.call(link, id, m);
    } else {
      const reply = await this.order(id, m.n, m.order);
      await this.flush();
      return link.peer.send({ t: 'reply', n: m.n, reply });
    }
    await this.flush();
  }

  private async hello(link: Link, m: Extract<ToServer, { t: 'hello' }>) {
    if (m.v !== PROTOCOL) return link.peer.send({ t: 'bye', reason: 'Mettez l’application à jour pour continuer.' });
    const who = this.options.identify ? await this.options.identify(m) : this.stranger(m.session, m.profile);
    if (typeof who === 'string') {
      link.peer.send({ t: 'bye', reason: who });
      return link.peer.close?.();
    }
    const now = this.now();
    this.world.join(who.id, who.profile, now);
    if (m.at) this.world.position(who.id, { lon: m.at[0], lat: m.at[1] }, now);
    link.id = who.id;
    link.session = m.session;
    link.me = '';
    link.lines.clear();
    // Une course en cours garde le rôle de la personne, même si le téléphone en demande un autre.
    link.role = this.world.people.get(who.id)?.role ?? who.profile.role;
    const set = this.people.get(who.id) ?? new Set();
    set.add(link);
    this.people.set(who.id, set);
    const { realm, display } = this.world.options;
    link.peer.send({ t: 'welcome', id: who.id, realm, now, display, you: myself(who.profile) });
    this.tell(who.id, [link], now);
    await this.flush();
  }
  private stranger(session: string, profile: Profile): Known {
    let id = this.sessions.get(session);
    if (!id) {
      id = `${this.world.options.realm === 'simulation' ? 's-' : ''}p${++this.count}`;
      this.sessions.set(session, id);
    }
    return { id, profile };
  }

  private async call(link: Link, id: string, m: Extract<ToServer, { t: 'call' }>): Promise<void> {
    try {
      if (!this.options.call) throw Object.assign(new Error('Ce service n’est pas ouvert ici.'), { code: 'unavailable' });
      link.peer.send({ t: 'result', n: m.n, value: await this.options.call(id, m.name, m.input, link.session) });
    } catch (error) {
      const { code, message } = error as { code?: string; message?: string };
      // Le détail d'une panne reste dans les journaux ; un refus prévu est dit tel quel.
      const known = typeof code === 'string' && !!message;
      if (!known) this.options.log?.('error', 'opération en échec', { error, name: m.name });
      link.peer.send({
        t: 'result',
        n: m.n,
        error: known ? { code, message } : { code: 'internal', message: 'Le service ne répond pas pour l’instant.' },
      });
    }
  }

  private async order(id: string, n: string, order: Order): Promise<Reply> {
    const past = this.replies.get(id) ?? new Map<string, Reply>();
    this.replies.set(id, past);
    const same = past.get(n);
    if (same) return same;
    let route: RouteInfo | undefined;
    if (order.kind === 'search' && this.options.route)
      try {
        route = await this.options.route(order.from, order.to);
      } catch (error) {
        this.options.log?.('warn', 'trajet estimé, calcul indisponible', { error });
      }
    const reply = this.world.apply(id, order, this.now(), route);
    past.set(n, reply);
    if (past.size > 20) past.delete(past.keys().next().value as string);
    this.options.log?.('info', 'ordre', { person: id, order: order.kind, ok: reply.ok });
    return reply;
  }

  /** Envoie à chacun ce qui a changé pour lui, une fois les étapes de course enregistrées. */
  async flush(): Promise<void> {
    const steps = this.world.journal();
    const signals = this.world.signals();
    if ((steps.length || signals.length) && this.options.save) {
      const { save } = this.options;
      this.saving = this.saving
        .then(() => save(steps, signals))
        .catch((error) => this.options.log?.('error', 'course non enregistrée', { error }));
    }
    await this.saving;
    const now = this.now();
    for (const id of this.world.drain()) {
      const set = this.people.get(id);
      if (set?.size) this.tell(id, set, now);
    }
  }
  private tell(id: string, links: Iterable<Link>, now: number) {
    const me = this.world.me(id, now);
    if (!me) return;
    const { value, lines } = this.book.pack(me);
    const text = JSON.stringify(value);
    for (const l of links) {
      if (l.me === text) continue;
      l.me = text;
      l.sent = now;
      const fresh = this.fresh(l, lines);
      if (l.peer.text)
        l.peer.text(`{"t":"me","now":${now},"me":${text}${fresh.lines ? `,"lines":${JSON.stringify(fresh.lines)}` : ''}}`);
      else l.peer.send({ t: 'me', me: value, now, ...fresh });
    }
  }
  /** Tracés que ce téléphone n'a pas encore reçus. */
  private fresh(link: Link, lines: Map<string, Line>): { lines?: Record<string, Line> } {
    const out: Record<string, Line> = {};
    let some = false;
    for (const [id, line] of lines)
      if (!link.lines.has(id)) {
        link.lines.add(id);
        out[id] = line;
        some = true;
      }
    return some ? { lines: out } : {};
  }

  /** Battement du monde, une fois par seconde. */
  async beat(elapsedS = 1): Promise<void> {
    const now = this.now();
    for (const id of this.people.keys()) this.world.alive(id, now);
    this.world.tick(now, elapsedS);
    // Une personne partie du monde pendant une coupure doit se présenter à nouveau.
    for (const l of this.links) if (l.id && !this.world.has(l.id)) l.id = null;
    await this.flush();
    // La ville part à un téléphone sur trois à chaque battement : le serveur travaille à charge égale, et chacun reçoit trois fois moins.
    const rhythm = this.world.options.rhythm ?? 1;
    this.beats++;
    for (const l of this.links) if (l.id && (l.slot + this.beats) % rhythm === 0) this.show(l, now);
  }

  /** Tuiles regardées par un téléphone, sans répéter celles qui n'ont pas changé. */
  private show(link: Link, now: number) {
    const pages: Page[] = [];
    const lines = new Map<string, Line>();
    for (const name of link.tiles) {
      const page = this.page(this.world.city(link.role, name, now), now);
      if (link.told.get(name) === page.text) continue;
      link.told.set(name, page.text);
      pages.push(page);
      for (const [id, line] of page.lines) lines.set(id, line);
    }
    if (!pages.length) {
      if (now - link.sent > QUIET_MS) {
        link.sent = now;
        link.peer.send({ t: 'city', tiles: [], now });
      }
      return;
    }
    link.sent = now;
    const fresh = this.fresh(link, lines);
    if (link.peer.text)
      link.peer.text(
        `{"t":"city","now":${now},"tiles":[${pages.map((p) => p.text).join(',')}]${fresh.lines ? `,"lines":${JSON.stringify(fresh.lines)}` : ''}}`,
      );
    else link.peer.send({ t: 'city', tiles: pages.map((p) => p.tile), now, ...fresh });
  }
  private pages = new Map<CityTile, Page>();
  private pagesAt = -1;
  private page(tile: CityTile, now: number): Page {
    if (this.pagesAt !== now) {
      this.pagesAt = now;
      this.pages.clear();
    }
    let p = this.pages.get(tile);
    if (!p) {
      const { value, lines } = this.book.pack(tile);
      p = { text: JSON.stringify(value), tile: value, lines };
      this.pages.set(tile, p);
    }
    return p;
  }
}
