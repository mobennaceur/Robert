import { signal } from '@preact/signals';
import { publicGeo } from '../../../core/adapters/geo.ts';
import type { Point } from '../../../core/domain/geo.ts';
import { readMessage } from '../../../core/live/check.ts';
import { Host, type Wire } from '../../../core/live/host.ts';
import type { Display, RouteInfo, ToPhone } from '../../../core/live/protocol.ts';
import { GuestKeys, HostKeys, type Invitation, RELAYS, topics } from '../../../core/live/room.ts';
import { World } from '../../../core/live/world.ts';
import { pocket } from '../../platform/storage.ts';
import { type Mqtt, openMqtt } from './mqtt.ts';
import type { OpenPipe } from './session.ts';

/** Un relais à soi remplace les relais publics quand son adresse est rangée dans le téléphone. */
export const ownRelay = signal(pocket.get('relais') ?? '');
export const setRelay = (address: string) => {
  ownRelay.value = address.trim();
  pocket.set('relais', ownRelay.value || null);
};
const geo = publicGeo();
const route = async (a: Point, b: Point): Promise<RouteInfo> => {
  const r = await geo.route(a, b);
  return { line: r.line, meters: Math.max(1, r.distanceM), seconds: Math.max(1, r.durationS), estimated: r.estimated };
};
/** Sans nouvelle d'un invité, sa connexion est close ; il se présentera à nouveau en revenant. */
const SILENCE_MS = 45_000;

/** Salon tenu par ce téléphone : le monde y tourne, les invités s'y relient par le relais. */
export class RoomHost {
  readonly invitation: Invitation;
  readonly guests = signal(0);
  readonly state = signal<'open' | 'lost'>('open');
  private host: Host;
  private keys: HostKeys;
  private relay: Mqtt | null = null;
  private wires = new Map<string, { wire: Wire; heard: number }>();
  private timers: ReturnType<typeof setInterval>[] = [];
  private closed = false;
  private last = Date.now();

  private constructor(keys: HostKeys, relay: string, display: Display) {
    this.keys = keys;
    this.invitation = { room: keys.room, relay, key: keys.publicKey };
    const world = new World({ realm: 'real', display, route: (a, b, done) => void route(a, b).then(done) });
    // Le registre du salon tient dans le téléphone de l'organisateur : mêmes opérations que sur un serveur, effacées à la fermeture.
    const town = import('./town.ts').then(({ openRoomTown }) => {
      const t = openRoomTown();
      t.world = world;
      return t;
    });
    const names = new Map<string, string>();
    this.host = new Host(world, {
      route,
      identify: async ({ session, profile }) => {
        const id = names.get(session) ?? `p${names.size + 1}`;
        names.set(session, id);
        return { id, profile: await (await town).introduce(id, profile) };
      },
      save: async (steps, signals) => (await town).save(steps, signals),
      call: async (id, name, input) => (await town).call(id, name, input),
      log: (level, message, data) => level === 'error' && console.error(message, data),
    });
    this.timers.push(setInterval(this.beat, 1000));
  }

  /** Ouvre un salon sur le premier relais qui répond. */
  static async open(display: Display): Promise<RoomHost | null> {
    const keys = await HostKeys.make();
    for (const relay of ownRelay.value ? [ownRelay.value] : RELAYS) {
      const room = new RoomHost(keys, relay, display);
      if (await room.connect()) return room;
      room.close();
    }
    return null;
  }
  private connect(): Promise<boolean> {
    return new Promise((ok) => {
      const relay = openMqtt(this.invitation.relay, topics.toHost(this.invitation.room), {
        open: () => {
          this.state.value = 'open';
          ok(true);
        },
        message: (_, data) => {
          // Un message après l'autre : traités en parallèle, le second pourrait finir avant le premier et le faire passer pour une répétition.
          this.inbox = this.inbox.then(() => this.receive(data)).catch((error) => console.error('message d’invité', error));
        },
        lost: () => {
          ok(false);
          if (this.closed || this.relay !== relay) return;
          this.state.value = 'lost';
          setTimeout(() => !this.closed && this.connect(), 2_000);
        },
      });
      this.relay = relay;
    });
  }
  private async receive(frame: Uint8Array<ArrayBuffer>) {
    const got = await this.keys.open(frame);
    const m = got && readMessage(got.raw);
    if (!got || !m) return;
    const { guest } = got;
    let entry = this.wires.get(guest);
    if (!entry) {
      const wire = this.host.connect({ send: (x) => void this.send(guest, x), close: () => this.drop(guest) });
      entry = { wire, heard: 0 };
      this.wires.set(guest, entry);
      this.guests.value = this.wires.size;
    }
    entry.heard = Date.now();
    await entry.wire.receive(m);
  }
  private inbox: Promise<void> = Promise.resolve();
  private turn: Promise<void> = Promise.resolve();
  private send(guest: string, m: ToPhone) {
    // Les messages partent dans l'ordre : le chiffrement, lui, peut finir dans le désordre.
    this.turn = this.turn.then(async () => {
      const frame = await this.keys.seal(guest, JSON.stringify(m));
      if (frame) this.relay?.publish(topics.toGuest(this.invitation.room, guest), frame);
    });
    return this.turn;
  }
  private drop(guest: string) {
    this.wires.get(guest)?.wire.close();
    this.wires.delete(guest);
    this.guests.value = this.wires.size;
  }
  private beat = () => {
    const now = Date.now();
    for (const [guest, w] of this.wires) if (now - w.heard > SILENCE_MS) this.drop(guest);
    void this.host.beat((now - this.last) / 1000);
    this.last = now;
  };
  /** L'organisateur participe lui aussi, sans passer par le relais. */
  pipe: OpenPipe = (hear) => {
    const wire = this.host.connect({ send: (m) => hear.message(m), close: () => hear.lost() });
    hear.open();
    return { send: (m) => void wire.receive(m), close: () => wire.close() };
  };
  close() {
    this.closed = true;
    for (const t of this.timers) clearInterval(t);
    this.relay?.close();
  }
}

/** Transport d'un invité vers le téléphone de l'organisateur. */
export const guestPipe =
  (i: Invitation): OpenPipe =>
  (hear) => {
    let relay: Mqtt | null = null;
    let keys: GuestKeys | null = null;
    let over = false;
    let heard = Date.now();
    let turn: Promise<void> = Promise.resolve();
    const post = (raw: string) => {
      turn = turn.then(async () => {
        const frame = await keys?.seal(raw);
        if (frame) relay?.publish(topics.toHost(i.room), frame);
      });
    };
    const lost = () => {
      if (over) return;
      over = true;
      clearInterval(timer);
      relay?.close();
      hear.lost();
    };
    const timer = setInterval(() => {
      if (Date.now() - heard > 40_000) return lost();
      post(JSON.stringify({ t: 'ping' }));
    }, 12_000);
    GuestKeys.make(i)
      .then((k) => {
        if (over) return;
        keys = k;
        relay = openMqtt(i.relay, topics.toGuest(i.room, k.name), {
          open: () => hear.open(),
          message: (_, data) => {
            turn = turn.then(async () => {
              const raw = await k.open(data);
              if (!raw || over) return;
              heard = Date.now();
              hear.message(JSON.parse(raw));
            });
          },
          lost,
        });
      })
      .catch(lost);
    return {
      send: (m) => post(JSON.stringify(m)),
      close: () => {
        over = true;
        clearInterval(timer);
        relay?.close();
      },
    };
  };
