import { signal } from '@preact/signals';
import { useEffect, useState } from 'preact/hooks';
import type { Input, OpName, Output } from '../../../core/api/index.ts';
import { pocket } from '../../platform/storage.ts';
import { city, kind, me, measured, room, say, server, session } from './app.ts';
import type { Session } from './session.ts';

/** Tableaux de bord : ils lisent les mêmes opérations que l'API, par le lien de la carte, et se relisent quand quelque chose change. */
const touched = signal(0);
const stamp = () => touched.value + measured.value + (city.value?.changes.value ?? 0);
/** Sur un serveur, un tableau ouvert se relit de lui-même. */
const EVERY_MS = 30_000;

export type Desk<T> = { data: T | null; error: string | null };
export function useDesk<N extends OpName>(name: N, input: Input<N>): Desk<Output<N>> {
  const [state, setState] = useState<Desk<Output<N>>>({ data: null, error: null });
  const [round, setRound] = useState(0);
  const s = session.value;
  const key = JSON.stringify(input);
  const live = s?.state.value === 'live';
  useEffect(() => {
    const timer = setInterval(() => setRound((n) => n + 1), EVERY_MS);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!s || !live) return;
    let on = true;
    s.call(name, input).then(
      (data) => on && setState({ data, error: null }),
      (e: Error) => on && setState((old) => ({ data: old.data, error: e.message })),
    );
    return () => {
      on = false;
    };
  }, [s, live, name, key, stamp(), round, me.value?.last?.id]);
  return state;
}
/** Le lien de la carte porte de petits messages. Une pièce jointe passe par l'API, avec le même compte. */
const HEAVY = 3_000;
async function ask<N extends OpName>(s: Session, name: N, input: Input<N>): Promise<Output<N>> {
  if (new TextEncoder().encode(JSON.stringify(input)).length < HEAVY || city.value || room.value) return s.call(name, input);
  if (!server || kind.value !== 'server')
    throw new Error('Entre deux téléphones, seuls les textes courts passent. Une pièce jointe demande le service.');
  const { openRemote } = await import('../../platform/remote.ts');
  return openRemote(server).call(name, input as Record<string, unknown>, pocket.get('token'));
}
/** Exécute une opération et dit pourquoi elle est refusée, s'il le faut. */
export async function act<N extends OpName>(name: N, input: Input<N>): Promise<Output<N> | null> {
  const s = session.value;
  if (!s) return null;
  try {
    const out = await ask(s, name, input);
    touched.value++;
    return out;
  } catch (e) {
    say((e as Error).message);
    return null;
  }
}
