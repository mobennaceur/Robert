import { computed, signal } from '@preact/signals';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Input, OpName, Output } from '../../core/api/index.ts';
import type { AppEvent } from '../../core/ports.ts';
import { hushToasts, toast } from '../design/ui.tsx';
import { go } from '../router.ts';
import type { Local } from './local.ts';
import { showSystemNotice } from './native.ts';
import { openRemote, type Remote } from './remote.ts';
import { ROUTES } from './routes.ts';
import { pocket } from './storage.ts';

export type Space = 'client' | 'driver' | 'ops';
export type Known = { id: string; name: string; roles: string[]; fictional: boolean; company: string | null };

/** Adresse du serveur. Vide : mode autonome. Un serveur ROBERT qui livre lui-même l'application se déclare ici. */
const declared = document.querySelector('meta[name=robert-api]')?.getAttribute('content');
const served = declared === 'self' ? location.origin : declared || null;
export const server = signal<string | null>(pocket.get('server') ?? served);
export const mode = computed(() => (server.value ? 'remote' : 'local'));

export const ready = signal(false);
export const accountId = signal<string | null>(pocket.get('account'));
export const token = signal<string | null>(pocket.get('token'));
export const space = signal<Space>((pocket.get('space') as Space) ?? 'client');
export const me = signal<Output<'me'> | null>(null);
export const known = signal<Known[]>([]);
export const online = signal(navigator.onLine);
export const linked = signal(false);
/** Le profil n'a pas pu être lu : le serveur ne répond pas. */
export const unreachable = signal(false);
/** Avance à chaque changement : les écrans ouverts relisent alors leurs données. */
export const version = signal(0);

let local: Local | null = null;
let remote: Remote | null = null;
let hush: (() => void) | null = null;

export const localPlatform = () => {
  if (!local) throw new Error('mode autonome non ouvert');
  return local;
};
export const now = () => (local && mode.value === 'local' ? local.clock.now() : new Date().toISOString());
export const clockOffset = signal(Number(pocket.get('offset') ?? 0));

let queued = false;
export function refresh() {
  if (queued) return;
  queued = true;
  queueMicrotask(() => {
    queued = false;
    version.value++;
  });
}

let quiet = 0;
/** Pendant un essai préparé en série, les notifications ne s'affichent pas une par une. */
export async function quietly<T>(work: () => Promise<T>): Promise<T> {
  quiet++;
  try {
    return await work();
  } finally {
    quiet--;
    refresh();
  }
}

const target = (e: AppEvent) =>
  e.rideId
    ? space.value === 'driver'
      ? e.kind === 'proposal'
        ? '#/demandes'
        : `#/course/${e.rideId}`
      : `#/trajet/${e.rideId}`
    : '#/notifications';
function onEvent(e: AppEvent) {
  if (!quiet) refresh();
  if (quiet || !e.notice || (mode.value === 'local' && e.accountId !== accountId.value)) return;
  if (document.visibilityState === 'hidden') showSystemNotice(e.notice.title, e.notice.body, target(e));
  else toast(`${e.notice.title}. ${e.notice.body}`, { href: target(e) });
}

export async function start() {
  if (mode.value === 'remote') {
    remote = openRemote(server.value as string);
    if (token.value) await loadMe();
    listen();
  } else {
    const { openLocal } = await import('./local.ts');
    local = await openLocal(onEvent);
    await listKnown();
    if (accountId.value) await loadMe();
    const beat = () => local?.platform.run('system.tick', {}, { system: true }).then((r) => r.expired && refresh());
    setInterval(beat, 20_000);
    document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && beat());
    beat();
  }
  addEventListener('online', () => {
    online.value = true;
    if (unreachable.value) loadMe();
  });
  addEventListener('offline', () => (online.value = false));
  ready.value = true;
}

function listen() {
  hush?.();
  hush = token.value && remote ? remote.listen({ token: token.value }, onEvent, (open) => (linked.value = open)) : null;
}
/** Suivi d'une course par son lien secret, sans compte. */
export const follow = (ride: string) =>
  remote ? remote.listen({ ride }, onEvent, (open) => (linked.value = open)) : () => undefined;

export async function call<N extends OpName>(name: N, input: Input<N> = {} as Input<N>): Promise<Output<N>> {
  if (remote) {
    try {
      const out = await remote.call(name, input as Record<string, unknown>, token.value);
      if (!reads(name)) refresh();
      return out;
    } catch (error) {
      if ((error as { code?: string }).code === 'auth_required' && token.value) leave();
      throw error;
    }
  }
  const who = name.startsWith('ops.') || (space.value === 'ops' && !accountId.value) ? 'operator' : accountId.value;
  const out = await localPlatform().platform.run(name, input, who ? { accountId: who } : {});
  if (!reads(name)) refresh();
  return out;
}
/** Une lecture ne relance pas les écrans. Le calcul d'un prix et l'envoi d'une position non plus. */
const reads = (name: string) => ROUTES[name]?.[0] === 'GET' || name === 'quotes.create' || name === 'driver.position';

let retry: ReturnType<typeof setTimeout> | undefined;
export async function loadMe() {
  clearTimeout(retry);
  try {
    me.value = await call('me');
    unreachable.value = false;
    // Première ouverture de l'espace chauffeur : son dossier est créé avec des valeurs de départ.
    if (me.value.roles.includes('driver') && !me.value.driver) {
      await call('driver.get');
      me.value = await call('me');
    }
    const roles = me.value.roles;
    if (space.value === 'client' && !roles.includes('client')) setSpace(roles.includes('driver') ? 'driver' : 'ops');
    if (space.value === 'driver' && !roles.includes('driver')) setSpace('client');
  } catch (error) {
    const code = (error as { code?: string }).code;
    // Hors connexion, la session est gardée et l'application réessaie : seule une session refusée est fermée.
    if (code === 'auth_required' || code === 'not_found') return leave();
    unreachable.value = true;
    retry = setTimeout(() => token.value && loadMe(), 5_000);
  }
}

export async function listKnown() {
  if (!local) return;
  known.value = await local.platform.work(null, async (ctx) => {
    const out: Known[] = [];
    const elsewhere = new Set((await ctx.tx.find('driver', { remote: true })).map((d) => d.id));
    for (const a of await ctx.tx.find('account', { status: 'active' }, { order: [['createdAt', 'asc']] })) {
      if (a.id === 'operator' || elsewhere.has(a.id)) continue;
      const c = await ctx.tx.get('client', a.id);
      if (c?.kind === 'guest') continue;
      out.push({
        id: a.id,
        name: c?.company ?? a.firstName,
        roles: a.roles,
        fictional: a.fictional,
        company: c?.company ?? null,
      });
    }
    return out;
  });
}

export function setSpace(s: Space) {
  space.value = s;
  pocket.set('space', s);
  document.documentElement.dataset.espace = s === 'driver' ? 'chauffeur' : s === 'ops' ? 'pilotage' : 'client';
}
setSpace(space.value);

/**
 * Ouvre un compte de ce téléphone (mode autonome) ou une session reçue du serveur.
 * L'écran d'arrivée est fixé avant l'ouverture : sinon l'accueil de l'espace s'afficherait un instant.
 */
export async function enter(id: string, s: Space, options: { token?: string; to?: string } = {}) {
  const sessionToken = options.token;
  hushToasts();
  if (options.to !== undefined) go(options.to);
  accountId.value = id;
  pocket.set('account', id);
  if (sessionToken && mode.value === 'remote') {
    token.value = sessionToken;
    pocket.set('token', sessionToken);
    listen();
  }
  setSpace(s);
  await listKnown();
  await loadMe();
  refresh();
}

export function leave() {
  accountId.value = null;
  token.value = null;
  me.value = null;
  pocket.set('account', null);
  pocket.set('token', null);
  hush?.();
  hush = null;
}

export function setServer(address: string | null) {
  leave();
  pocket.set('server', address);
  location.hash = '#/';
  location.reload();
}

export function setClockOffset(minutes: number) {
  localPlatform().clock.offsetMin = minutes;
  clockOffset.value = minutes;
  pocket.set('offset', minutes ? String(minutes) : null);
  localPlatform().platform.run('system.tick', {}, { system: true }).finally(refresh);
}

export type Data<T> = {
  data: T | undefined;
  error: { code?: string; message: string } | null;
  loading: boolean;
  reload: () => void;
};

/** Lit une opération et la relit quand quelque chose change. L'ancienne valeur reste affichée pendant la relecture. */
export function useData<N extends OpName>(name: N, input: Input<N> | null = {} as Input<N>): Data<Output<N>> {
  const key = input === null ? null : JSON.stringify(input);
  const [state, setState] = useState<{ key: string | null; data?: Output<N>; error: any; loading: boolean }>({
    key,
    error: null,
    loading: true,
  });
  const turn = useRef(0);
  const load = () => {
    if (key === null) return;
    const mine = ++turn.current;
    call(name, JSON.parse(key))
      .then((data) => mine === turn.current && setState({ key, data, error: null, loading: false }))
      .catch(
        (error) =>
          mine === turn.current && setState((s) => ({ key, data: s.key === key ? s.data : undefined, error, loading: false })),
      );
  };
  useEffect(load, [name, key, version.value, accountId.value]);
  const fresh = state.key === key;
  return {
    data: fresh ? state.data : undefined,
    error: fresh ? state.error : null,
    loading: !fresh || state.loading,
    reload: load,
  };
}
