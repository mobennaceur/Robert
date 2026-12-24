import { randomBytes } from 'node:crypto';
import { WebSocket } from 'ws';
import type { Input, OpName, Output } from '../../core/api/index.ts';
import type { Line } from '../../core/domain/geo.ts';
import { unpack } from '../../core/live/lines.ts';
import {
  type CityTile,
  type ClientView,
  type DriverView,
  type Me,
  type Order,
  PROTOCOL,
  type Profile,
  type Reply,
  type ToPhone,
  type ToServer,
} from '../../core/live/protocol.ts';

/** Téléphone d'essai : il parle au serveur comme l'application, par le même protocole. */
export class TestPhone {
  readonly ws: WebSocket;
  me: Me | null = null;
  tiles = new Map<string, CityTile>();
  heard: ToPhone[] = [];
  raw: string[] = [];
  closed: number | null = null;
  private lines = new Map<string, Line>();
  private waiting = new Map<string, (r: Reply) => void>();
  private asked = new Map<string, { ok: (v: any) => void; no: (e: Error) => void }>();
  private count = 0;

  constructor(url: string, headers: Record<string, string> = {}) {
    this.ws = new WebSocket(`${url.replace('http', 'ws')}/v1/live`, { headers });
    this.ws.on('message', (data) => this.read(data.toString()));
    this.ws.on('close', (code) => {
      this.closed = code;
    });
    this.ws.on('error', () => undefined);
  }
  private read(text: string) {
    this.raw.push(text);
    const m = JSON.parse(text) as ToPhone;
    this.heard.push(m);
    if ('lines' in m && m.lines) for (const [id, line] of Object.entries(m.lines)) this.lines.set(id, line);
    if (m.t === 'me') this.me = unpack(m.me, this.lines);
    if (m.t === 'city') for (const t of m.tiles) this.tiles.set(t.tile, unpack(t, this.lines));
    if (m.t === 'reply') this.waiting.get(m.n)?.(m.reply);
    if (m.t === 'result') {
      const w = this.asked.get(m.n);
      if (m.error) w?.no(Object.assign(new Error(m.error.message), { code: m.error.code }));
      else w?.ok(m.value);
    }
  }
  open = () =>
    new Promise<void>((ok, no) => {
      if (this.ws.readyState === WebSocket.OPEN) return ok();
      this.ws.once('open', () => ok());
      this.ws.once('unexpected-response', (_, r) => no(new Error(`refus ${r.statusCode}`)));
      this.ws.once('error', no);
    });
  send = (m: ToServer | Record<string, unknown>) => this.ws.send(JSON.stringify(m));
  async hello(session: string, profile: Profile, at?: [number, number]) {
    await this.open();
    this.send({ t: 'hello', v: PROTOCOL, session, profile, at });
    await this.until(() => this.heard.some((m) => m.t === 'welcome' || m.t === 'bye'), 'l’accueil');
    return this;
  }
  order(order: Order, n = `n${++this.count}-${randomBytes(3).toString('hex')}`): Promise<Reply> {
    return new Promise((ok) => {
      this.waiting.set(n, ok);
      this.send({ t: 'order', n, order });
    });
  }
  /** Opération du service demandée par le lien de la carte. */
  call<N extends OpName>(name: N, input: Input<N>): Promise<Output<N>> {
    return new Promise((ok, no) => {
      const n = `c${++this.count}`;
      this.asked.set(n, { ok, no });
      this.send({ t: 'call', n, name, input });
    });
  }
  get client() {
    return this.me as ClientView;
  }
  get driver() {
    return this.me as DriverView;
  }
  async until(check: () => unknown, what = 'la suite', ms = 5_000) {
    const end = Date.now() + ms;
    while (!check()) {
      if (Date.now() > end) throw new Error(`attendu en vain : ${what}. Vue : ${JSON.stringify(this.me)?.slice(0, 400)}`);
      await new Promise((ok) => setTimeout(ok, 10));
    }
  }
  close = () => this.ws.close();
}
