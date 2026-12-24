import { computed, effect, signal } from '@preact/signals';
import type { Address } from '../../../core/domain/geo.ts';
import type { LngLat } from '../../../core/live/grid.ts';
import type { Network } from '../../../core/live/network.ts';
import { CARS } from '../../../core/live/people.ts';
import type { CarCard, ClientView, Display, DriverView, Order, Profile, Role } from '../../../core/live/protocol.ts';
import type { Invitation } from '../../../core/live/room.ts';
import type { Cast } from '../../../core/local/past.ts';
import { pocket } from '../../platform/storage.ts';
import { CitySim, streets } from './city-sim.ts';
import { follow, gps, keepAwake, locate } from './gps.ts';
import { allowMotion, measure } from './recorder.ts';
import { guestPipe, RoomHost } from './room.ts';
import { makeKey, Session } from './session.ts';
import { socketPipe } from './socket.ts';
import { isDay } from './sun.ts';
import { nameOf } from './where.ts';

/** État de l'application : qui tient le téléphone, dans quel monde, et ce que montre le panneau. */

export type Mine = {
  name: string;
  phone: string;
  doorCheck: boolean;
  car: CarCard;
  home: Address | null;
  note: string;
  spots: { name: string; at: Address }[];
};
const BLANK: Mine = {
  name: '',
  phone: '',
  doorCheck: true,
  car: { model: '', color: '', plate: '', electric: false, seats: 4 },
  home: null,
  note: '',
  spots: [],
};
const load = <T>(key: string, empty: T): T => {
  try {
    return { ...empty, ...JSON.parse(pocket.get(key) ?? '{}') };
  } catch {
    return empty;
  }
};
export type Settings = {
  role: Role;
  pace: number;
  display: Display;
  light: 'auto' | 'jour' | 'nuit';
  sound: boolean;
  /** Demander le capteur de mouvement à la mise en ligne. */
  motion: boolean;
};
export const mine = signal<Mine>(load('moi', BLANK));
export const settings = signal<Settings>(
  load('reglages', { role: 'client', pace: 6, display: 'network', light: 'auto', sound: true, motion: false }),
);
effect(() => pocket.set('moi', JSON.stringify(mine.value)));
effect(() => pocket.set('reglages', JSON.stringify(settings.value)));
export const set = (change: Partial<Settings>) => {
  settings.value = { ...settings.value, ...change };
};
export const role = computed(() => settings.value.role);

/** Le jour et la nuit suivent le soleil de Paris, sauf choix contraire. */
const minute = signal(0);
setInterval(() => minute.value++, 60_000);
export const theme = computed(() => {
  const { light } = settings.value;
  if (light !== 'auto') return light;
  return minute.value >= 0 && isDay(new Date()) ? 'jour' : 'nuit';
});

// Panneau

export type View =
  | { name: 'where'; field: 'from' | 'to' | 'home' | 'spot'; spot?: string }
  | { name: 'pick'; field: 'from' | 'to' | 'home' | 'me' }
  | { name: 'world' | 'me' | 'trips' | 'return' | 'day' | 'room' | 'install' }
  /** Les cinq piliers, puis les écrans qui en dépendent. */
  | { name: 'green' | 'safe' | 'score' | 'life' | 'rewards' | 'sos' | 'share' | 'try' }
  | { name: 'method'; of: 'green' | 'score' | 'safe' | 'rewards' }
  | { name: 'carbon'; ride: string }
  | { name: 'incident'; ride?: string; id?: string }
  | { name: 'request'; id: string };
/** Écran demandé par la personne. Vide, le panneau suit la situation. */
export const view = signal<View | null>(null);
/** Ouvre un écran dans le panneau, ou revient à la situation. */
export const show = (v: View | null) => {
  view.value = v;
};
export const draft = signal<{ from: Address | null; to: Address | null }>({ from: null, to: null });
export const chosen = signal<string | null>(null);
/** Écran de reconnaissance, plein cadre, au moment de se retrouver. */
export const meeting = signal(false);

export const toast = signal<{ id: number; text: string } | null>(null);
let toastId = 0;
let toastTimer: ReturnType<typeof setTimeout> | undefined;
export function say(text: string) {
  toast.value = { id: ++toastId, text };
  clearTimeout(toastTimer);
  toastTimer = setTimeout(
    () => {
      toast.value = null;
    },
    3500 + text.length * 35,
  );
}

// Monde

export const network = signal<Network | null>(null);
export const session = signal<Session | null>(null);
export const city = signal<CitySim | null>(null);
export const world = computed<'simulation' | 'real'>(() => (city.value ? 'simulation' : 'real'));
/** Salon tenu par ce téléphone, ou rejoint par invitation. */
export const room = signal<RoomHost | null>(null);
export const invited = signal<Invitation | null>(null);
/** Invitation ouverte par un lien, avant que la personne ait accepté d'entrer. */
export const pending = signal<Invitation | null>(null);
export const kind = computed<'simulation' | 'room' | 'server'>(() =>
  city.value ? 'simulation' : room.value || invited.value ? 'room' : 'server',
);
/** Où se trouve la personne. Dans la simulation, un point choisi dans Paris ; ailleurs, la position du téléphone. */
export const here = signal<Address | null>(null);

export const me = computed(() => session.value?.me.value ?? null);
export const client = computed(() => (me.value?.role === 'client' ? (me.value as ClientView) : null));
export const driver = computed(() => (me.value?.role === 'driver' ? (me.value as DriverView) : null));
export const link = computed(() => session.value?.state.value ?? 'opening');

/** Personnages de la simulation. Le vrai nom et la vraie voiture de la personne n'y entrent jamais. */
const START: Record<Role, Address> = {
  client: { label: 'Rue des Martyrs', lat: 48.8799, lon: 2.3402 },
  driver: { label: 'Gare de l’Est', lat: 48.8765, lon: 2.3585 },
};
export const PERSONA: Record<Role, Profile> = {
  client: { role: 'client', name: 'Camille', doorCheck: true },
  driver: {
    role: 'driver',
    name: 'Nadia',
    home: { label: 'Ivry', lat: 48.8197, lon: 2.3672 },
    car: { ...CARS[0], plate: 'GU-482-RB' },
  },
};
const CAST: Cast = {
  client: { id: 's-camille', profile: PERSONA.client },
  driver: { id: 's-nadia', profile: PERSONA.driver },
};
export const profile = computed<Profile>(() => {
  if (world.value === 'simulation') return PERSONA[role.value];
  const m = mine.value;
  // Sur un serveur, le nom et la voiture viennent du compte. Ailleurs, l'écran d'entrée les a déjà demandés.
  const you = kind.value === 'server' ? session.value?.you.value : null;
  const common = { name: you?.name ?? (m.name.trim() || 'Invité'), phone: m.phone || undefined };
  return role.value === 'client'
    ? { ...common, role: 'client', doorCheck: m.doorCheck }
    : {
        ...common,
        role: 'driver',
        car: you?.car ?? {
          ...m.car,
          model: m.car.model || 'Voiture',
          color: m.car.color || 'de couleur à préciser',
          plate: m.car.plate || 'sans plaque',
        },
        home: you?.home ?? m.home ?? undefined,
        note: m.note || undefined,
      };
});

/** Serveur et session, partagés avec « Mon activité ». Une page livrée par un serveur se connecte à lui. */
const declared = document.querySelector('meta[name=robert-api]')?.getAttribute('content');
export const server = pocket.get('server') ?? (declared === 'self' ? location.origin : declared) ?? null;
/** Le serveur est connu, mais personne n'est connecté sur ce téléphone. */
export const stranger = signal(false);

let leave: (() => void)[] = [];
function reset() {
  for (const stop of leave) stop();
  leave = [];
  session.value?.close();
  session.value = null;
  stranger.value = false;
  invited.value = null;
  pending.value = null;
  room.value = null;
  here.value = null;
  view.value = null;
  draft.value = { from: null, to: null };
  chosen.value = null;
  meeting.value = false;
}

/** Ouvre la ville de simulation, ou y change de personnage. */
export async function enterSimulation(change: Partial<Settings> = {}, fresh = false) {
  set(change);
  reset();
  const net = await streets();
  network.value = net;
  if (fresh) closeCity();
  city.value ??= new CitySim(net, settings.value.display, settings.value.pace, CAST);
  const c = city.value;
  here.value = START[role.value];
  const s = new Session(c.pipe, makeKey(), PERSONA[role.value], [here.value.lon, here.value.lat]);
  s.rate = () => c.speed.value;
  session.value = s;
}
/** Quitte la simulation : plus rien d'elle ne reste à l'écran ni en mémoire. */
function closeCity() {
  city.value?.close();
  city.value = null;
}

/** Change quand une conduite vient d'être enregistrée : les tableaux ouverts se relisent. */
export const measured = signal(0);
/** Suit une session réelle avec le GPS du téléphone, écran allumé tant que le chauffeur est en service. */
export function attach(s: Session) {
  session.value = s;
  const drive = measure(s, () => measured.value++);
  leave.push(
    drive.stop,
    follow(
      s,
      ([lon, lat]) => {
        const old = here.peek();
        if (!old || Math.abs(old.lon - lon) > 4e-5 || Math.abs(old.lat - lat) > 3e-5)
          here.value = { label: old?.label ?? 'Ma position', lon, lat };
      },
      drive.fix,
    ),
  );
  let awake: (() => void) | null = null;
  leave.push(
    effect(() => {
      const d = s.me.value;
      const on = d?.role === 'driver' && d.state !== 'off' && d.state !== 'pause';
      if (on && !awake) awake = keepAwake();
      if (!on && awake) {
        awake();
        awake = null;
      }
    }),
    () => awake?.(),
  );
}

/** Où se trouve la personne, avec le nom de sa rue quand le service d'adresses répond. */
export async function findMe(): Promise<LngLat | null> {
  const p = await locate();
  if (!p) return null;
  const spot = { lon: p[0], lat: p[1] };
  here.value = { label: 'Ma position', ...spot };
  nameOf(spot).then((a) => {
    if (here.value?.label === 'Ma position') here.value = { ...here.value, label: a.label };
  });
  return p;
}

/** Ouvre le monde réel d'un serveur, avec le compte connecté sur ce téléphone. */
export async function enterServer(change: Partial<Settings> = {}) {
  set(change);
  reset();
  closeCity();
  const token = pocket.get('token');
  if (!server || !token) {
    stranger.value = true;
    return;
  }
  await backup();
  const at = role.value === 'client' ? await findMe() : null;
  attach(new Session(socketPipe(server), token, profile.value, at));
}

/** Le réseau de rues embarqué sert de carte de secours. Son absence n'empêche rien. */
const backup = async () => {
  network.value ??= await streets().catch(() => null);
};

/** Ouvre un salon : ce téléphone fait tourner le monde pour tous ceux qui ont le lien. */
export async function openRoom(): Promise<boolean> {
  reset();
  closeCity();
  await backup();
  const r = await RoomHost.open(settings.value.display);
  if (!r) return false;
  room.value = r;
  leave.push(keepAwake(), () => r.close());
  attach(new Session(r.pipe, makeKey(), profile.value, await findMe()));
  return true;
}
/** Rejoint un salon. La même personne est retrouvée si la page est rouverte. */
export async function joinRoom(i: Invitation) {
  reset();
  closeCity();
  await backup();
  invited.value = i;
  const name = `salon.${i.room}`;
  const key = pocket.get(name) ?? makeKey();
  pocket.set(name, key);
  attach(new Session(guestPipe(i), key, profile.value, await findMe()));
}
export const joined = (i: Invitation) => !!pocket.get(`salon.${i.room}`);

/** Met un chauffeur en ligne. Hors simulation, sa position doit d'abord être trouvée. */
export async function goOnline(order: Order = { kind: 'online' }): Promise<boolean> {
  if (world.value === 'real') {
    // Le geste qui met en ligne permet aussi de demander le capteur de mouvement, si la personne l'a voulu.
    if (settings.value.motion) void allowMotion();
    const p = await findMe();
    if (!p) {
      say(
        gps.value === 'refused'
          ? 'La localisation est refusée. Autorisez-la dans les réglages de votre téléphone.'
          : 'Votre position est introuvable pour l’instant.',
      );
      return false;
    }
    session.value?.position(p);
  }
  return send(order);
}
export function setPace(pace: number) {
  set({ pace });
  if (city.value) city.value.sim.pace = pace;
}
export function setDisplay(display: Display) {
  set({ display });
  if (city.value) city.value.sim.world.options.display = display;
  if (session.value) session.value.display.value = display;
}

// Le personnage joué avance avec sa voiture : le téléphone suit, comme il suivrait un GPS.
effect(() => {
  const at = city.value?.gps.value;
  const old = here.peek();
  if (!at || !old || (Math.abs(old.lon - at[0]) < 1e-5 && Math.abs(old.lat - at[1]) < 1e-5)) return;
  here.value = { label: 'Ma position', lon: at[0], lat: at[1] };
});

/** Déplace le personnage de la simulation. */
export function standAt(a: Address) {
  here.value = a;
  if (city.value && session.value) {
    // Un personnage se déplace d'un coup, ce qu'un vrai téléphone ne peut pas faire : la course en cours l'interdit.
    const p = city.value.sim.world.people.get(session.value.id);
    if (p) p.fixT = 0;
  }
  if (city.value) city.value.gps.value = [a.lon, a.lat];
  session.value?.position([a.lon, a.lat]);
}

export async function send(order: Order): Promise<boolean> {
  const reply = await session.value?.order(order);
  if (!reply) return false;
  if (!reply.ok) say(reply.reason);
  return reply.ok;
}

export const at = (a: Address): LngLat => [a.lon, a.lat];

/** Lance une recherche entre deux lieux. Le panneau montre ensuite les propositions. */
export async function searchRide(from: Address, to: Address): Promise<void> {
  draft.value = { from, to };
  chosen.value = null;
  if (await send({ kind: 'search', from, to })) show(null);
}
/** Va vers ce lieu depuis la position connue. Sans elle, la personne indique d'abord son départ. */
export function goTo(to: Address): void {
  if (here.value) return void searchRide(here.value, to);
  draft.value = { from: null, to };
  show({ name: 'where', field: 'from' });
}
/** Situation que le chauffeur isole sur la carte : présents, en recherche ou avec une demande. */
export const isolated = signal<0 | 1 | 2 | null>(null);
