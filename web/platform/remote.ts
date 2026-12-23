import { AppError, type ErrorCode } from '../../core/api/errors.ts';
import type { AppEvent } from '../../core/ports.ts';
import { ROUTES } from './routes.ts';

/** Mode connecté : les mêmes opérations, envoyées à un serveur ROBERT. */
export type Remote = {
  base: string;
  call(name: string, input: Record<string, unknown>, token: string | null): Promise<any>;
  /** `onOpen` est appelé à chaque ouverture du flux : ce qui a changé pendant une coupure doit être relu. */
  listen(params: { token?: string; ride?: string }, onEvent: (e: AppEvent) => void, onOpen: () => void): () => void;
};

const TIMEOUT_MS = 15_000;
/** Le serveur donne signe de vie toutes les 25 secondes. Après une minute de silence, la connexion est morte, même si le téléphone la croit ouverte. */
const SILENCE_MS = 60_000;

export function openRemote(base: string): Remote {
  const root = base.replace(/\/+$/, '');
  return {
    base: root,
    async call(name, input, token) {
      const [method, template] = ROUTES[name] ?? [];
      if (!method) throw new AppError('not_found');
      const rest = { ...input };
      const path = template.replace(/\{(\w+)\}/g, (_: string, key: string) => {
        const v = String(rest[key]);
        delete rest[key];
        return encodeURIComponent(v);
      });
      const inQuery = method === 'GET' || method === 'DELETE';
      const query = new URLSearchParams(
        Object.entries(rest).filter(([, v]) => v !== undefined && v !== null) as [string, string][],
      );
      let answer: Response;
      try {
        answer = await fetch(`${root}${path}${inQuery && query.size ? `?${query}` : ''}`, {
          method,
          headers: {
            ...(token ? { authorization: `Bearer ${token}` } : {}),
            ...(inQuery ? {} : { 'content-type': 'application/json' }),
          },
          body: inQuery ? undefined : JSON.stringify(rest),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
      } catch {
        throw new AppError('internal', { message: 'Le serveur ne répond pas. Vérifiez votre connexion.' });
      }
      const body = await answer.json().catch(() => null);
      if (!answer.ok)
        throw new AppError((body?.error?.code as ErrorCode) ?? 'internal', {
          message: body?.error?.message,
          field: body?.error?.field,
        });
      return body;
    },
    listen(params, onEvent, onOpen) {
      let stop = false;
      let wait = 1_000;
      let abort = new AbortController();
      let heard = Date.now();
      let wake = () => {};
      const pause = (ms: number) =>
        new Promise<void>((done) => {
          const timer = setTimeout(done, ms);
          wake = () => {
            clearTimeout(timer);
            done();
          };
        });
      // Lecture du flux avec fetch plutôt qu'EventSource : le jeton voyage dans l'en-tête, jamais dans l'adresse.
      const loop = async () => {
        while (!stop) {
          try {
            abort = new AbortController();
            heard = Date.now();
            const answer = await fetch(`${root}/v1/stream${params.ride ? `?ride=${encodeURIComponent(params.ride)}` : ''}`, {
              headers: params.token ? { authorization: `Bearer ${params.token}` } : {},
              signal: abort.signal,
            });
            if (!answer.ok || !answer.body) throw new Error(String(answer.status));
            wait = 1_000;
            onOpen();
            const reader = answer.body.pipeThrough(new TextDecoderStream()).getReader();
            let rest = '';
            for (;;) {
              const { value, done } = await reader.read();
              if (done) break;
              heard = Date.now();
              rest += value;
              const parts = rest.split('\n\n');
              rest = parts.pop() ?? '';
              for (const part of parts) if (part.startsWith('data: ')) onEvent(JSON.parse(part.slice(6)));
            }
          } catch {
            // Coupure : nouvelle tentative, de plus en plus espacée.
          }
          if (stop) return;
          await pause(wait + Math.random() * 500);
          wait = Math.min(wait * 2, 30_000);
        }
      };
      const check = () => Date.now() - heard > SILENCE_MS && abort.abort();
      const watch = setInterval(check, 15_000);
      // Retour de veille ou du réseau : la reprise n'attend pas la prochaine tentative.
      const back = () => {
        if (document.visibilityState !== 'visible') return;
        check();
        wait = 1_000;
        wake();
      };
      document.addEventListener('visibilitychange', back);
      addEventListener('online', back);
      loop();
      return () => {
        stop = true;
        clearInterval(watch);
        document.removeEventListener('visibilitychange', back);
        removeEventListener('online', back);
        abort.abort();
        wake();
      };
    },
  };
}
