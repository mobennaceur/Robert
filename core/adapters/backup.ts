import type { Geo } from '../ports.ts';

/** Délai laissé au service principal avant d'interroger aussi le second. */
const PATIENCE_MS = 1_200;
/** Après une panne, le service principal n'est plus attendu pendant ce temps : la recherche reste immédiate. */
const REST_MS = 60_000;

/**
 * Deux services pour un même besoin. Le second part quand le premier tarde ou échoue, et la première bonne réponse est gardée.
 * Une panne d'un service public ne bloque donc ni la recherche d'une adresse, ni le calcul d'un prix.
 */
export function withBackup(main: Geo, second: Partial<Geo>, warn: (what: string, error: unknown) => void = () => undefined): Geo {
  let restUntil = 0;
  const both = <T>(
    what: string,
    first: () => Promise<T>,
    other: (() => Promise<T>) | undefined,
    good: (v: T) => boolean,
  ): Promise<T> => {
    if (!other) return first();
    return new Promise((ok, no) => {
      let open = 0;
      let last: unknown;
      let started = false;
      let done = false;
      let empty: { value: T } | null = null;
      const run = (work: () => Promise<T>, isMain: boolean) => {
        open++;
        work()
          .then((v) => {
            if (isMain) restUntil = 0;
            // Une réponse vide peut venir d'un service qui connaît mal le lieu : l'autre a encore sa chance.
            if (good(v)) {
              done = true;
              clearTimeout(timer);
              return ok(v);
            }
            empty = { value: v };
          })
          .catch((error) => {
            // Si les deux échouent, c'est la raison du service principal qui est donnée.
            if (isMain || last === undefined) last = error;
            if (!isMain) return;
            restUntil = Date.now() + REST_MS;
            warn(what, error);
          })
          .finally(() => {
            open--;
            if (done) return;
            help();
            if (open) return;
            if (empty) ok(empty.value);
            else no(last);
          });
      };
      const help = () => {
        if (started || done) return;
        started = true;
        clearTimeout(timer);
        run(other, false);
      };
      const timer = setTimeout(help, PATIENCE_MS);
      if (Date.now() < restUntil) {
        help();
        // Le principal est tout de même sollicité, pour savoir quand il revient.
        run(first, true);
      } else run(first, true);
    });
  };
  return {
    search: (text, near) =>
      both(
        'recherche',
        () => main.search(text, near),
        second.search && (() => second.search!(text, near)),
        (v) => v.length > 0,
      ),
    reverse: (p) =>
      both(
        'adresse',
        () => main.reverse(p),
        second.reverse && (() => second.reverse!(p)),
        (v) => v !== null,
      ),
    route: (a, b) =>
      both(
        'itinéraire',
        () => main.route(a, b),
        second.route && (() => second.route!(a, b)),
        () => true,
      ),
  };
}
