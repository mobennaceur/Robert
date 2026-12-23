import { AppError, type ErrorCode } from '../../core/api/errors.ts';
import type { AppEvent } from '../../core/ports.ts';
import { ROUTES } from './routes.ts';

/** Mode connecté : les mêmes opérations, envoyées à un serveur ROBERT. */
export type Remote = {
  base: string;
  call(name: string, input: Record<string, unknown>, token: string | null): Promise<any>;
  listen(params: { token?: string; ride?: string }, onEvent: (e: AppEvent) => void, onState: (open: boolean) => void): () => void;
};

const TIMEOUT_MS = 15_000;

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
    listen(params, onEvent, onState) {
      let stop = false;
      let wait = 1_000;
      let abort = new AbortController();
      // Lecture du flux avec fetch plutôt qu'EventSource : le jeton voyage dans l'en-tête, jamais dans l'adresse.
      const loop = async () => {
        while (!stop) {
          try {
            abort = new AbortController();
            const answer = await fetch(`${root}/v1/stream${params.ride ? `?ride=${encodeURIComponent(params.ride)}` : ''}`, {
              headers: params.token ? { authorization: `Bearer ${params.token}` } : {},
              signal: abort.signal,
            });
            if (!answer.ok || !answer.body) throw new Error(String(answer.status));
            onState(true);
            wait = 1_000;
            const reader = answer.body.pipeThrough(new TextDecoderStream()).getReader();
            let rest = '';
            for (;;) {
              const { value, done } = await reader.read();
              if (done) break;
              rest += value;
              const parts = rest.split('\n\n');
              rest = parts.pop() ?? '';
              for (const part of parts) if (part.startsWith('data: ')) onEvent(JSON.parse(part.slice(6)));
            }
          } catch {
            // Coupure : nouvelle tentative, de plus en plus espacée.
          }
          onState(false);
          if (stop) return;
          await new Promise((r) => setTimeout(r, wait + Math.random() * 500));
          wait = Math.min(wait * 2, 30_000);
        }
      };
      loop();
      return () => {
        stop = true;
        abort.abort();
      };
    },
  };
}
