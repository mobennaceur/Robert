import { computed, effect, signal } from '@preact/signals';
import type { Address } from '../../../core/domain/geo.ts';
import type { LngLat } from '../../../core/live/grid.ts';
import type { Network } from '../../../core/live/network.ts';
import type { CarCard, ClientView, Display, DriverView, Order, Profile, Role } from '../../../core/live/protocol.ts';
import { pocket } from '../../platform/storage.ts';
import { CitySim, streets } from './city-sim.ts';
import { makeKey, Session } from './session.ts';
import { isDay } from './sun.ts';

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
export type Settings = { role: Role; pace: number; display: Display; light: 'auto' | 'jour' | 'nuit' };
export const mine = signal<Mine>(load('moi', BLANK));
export const settings = signal<Settings>(load('reglages', { role: 'client', pace: 6, display: 'network', light: 'auto' }));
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
  | { name: 'world' | 'me' | 'trips' | 'return' | 'day' | 'room' }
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
    car: { model: 'Renault Mégane', color: 'bleue', plate: 'GU-482-RB', electric: true, seats: 4 },
  },
};
export const profile = computed<Profile>(() => {
  if (world.value === 'simulation') return PERSONA[role.value];
  const m = mine.value;
  const common = { name: m.name, phone: m.phone || undefined };
  return role.value === 'client'
    ? { ...common, role: 'client', doorCheck: m.doorCheck }
    : { ...common, role: 'driver', car: m.car, home: m.home ?? undefined, note: m.note || undefined };
});

function reset() {
  session.value?.close();
  session.value = null;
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
  if (fresh) {
    city.value?.close();
    city.value = null;
  }
  city.value ??= new CitySim(net, settings.value.display, settings.value.pace);
  const c = city.value;
  here.value = START[role.value];
  const s = new Session(c.pipe, makeKey(), PERSONA[role.value], [here.value.lon, here.value.lat]);
  s.rate = () => c.speed.value;
  session.value = s;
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
