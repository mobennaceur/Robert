import { AppError } from './errors.ts';

/**
 * Validation des entrées. Un même schéma vérifie la requête, donne son type au code et alimente la documentation OpenAPI.
 * Toute propriété inconnue est refusée.
 */
export type Schema<T> = { parse(value: unknown, path: string): T; json: Record<string, unknown>; optional?: boolean };
export type Infer<S> = S extends Schema<infer T> ? T : never;
type Optional<T> = Schema<T | undefined> & { optional: true };
type Shape = Record<string, Schema<any>>;
type OptionalKeys<P extends Shape> = { [K in keyof P]: P[K] extends { optional: true } ? K : never }[keyof P];
type Shaped<P extends Shape> = { [K in Exclude<keyof P, OptionalKeys<P>>]: Infer<P[K]> } & {
  [K in OptionalKeys<P>]?: Infer<P[K]>;
};

const bad = (path: string, message: string): never => {
  throw new AppError('invalid', { field: path, message });
};

type Text = {
  min?: number;
  max?: number;
  pattern?: RegExp;
  label?: string;
  clean?: (v: string) => string | null;
  lines?: boolean;
};

// biome-ignore lint/suspicious/noControlCharactersInRegex: les caractères de contrôle sont justement retirés
const CONTROLS = /[\u0000-\u001f\u007f]/g;
// biome-ignore lint/suspicious/noControlCharactersInRegex: les mêmes, sauf le retour à la ligne
const CONTROLS_BUT_LINES = /[\u0000-\u0009\u000b-\u001f\u007f]/g;

export const s = {
  text(o: Text = {}): Schema<string> {
    const { min = 1, max = 200 } = o;
    return {
      json: { type: 'string', minLength: min, maxLength: max, ...(o.pattern ? { pattern: o.pattern.source } : {}) },
      parse(value, path) {
        if (typeof value !== 'string') return bad(path, `${o.label ?? path} : texte attendu.`);
        // Un emoji coupé en deux par une limite de longueur n'est plus du texte valide : la base le refuserait.
        let v = value
          .toWellFormed()
          .replace(o.lines ? CONTROLS_BUT_LINES : CONTROLS, ' ')
          .trim();
        if (o.clean) v = o.clean(v) ?? bad(path, `${o.label ?? path} : valeur non reconnue.`);
        if (v.length < min) bad(path, `${o.label ?? path} : information manquante.`);
        if (v.length > max) bad(path, `${o.label ?? path} : ${max} caractères au maximum.`);
        if (o.pattern && !o.pattern.test(v)) bad(path, `${o.label ?? path} : format non reconnu.`);
        return v;
      },
    };
  },
  int(min: number, max: number, label?: string): Schema<number> {
    return {
      json: { type: 'integer', minimum: min, maximum: max },
      parse: (v, path) =>
        typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max
          ? v
          : bad(path, `${label ?? path} : nombre entre ${min} et ${max} attendu.`),
    };
  },
  num(min: number, max: number): Schema<number> {
    return {
      json: { type: 'number', minimum: min, maximum: max },
      parse: (v, path) =>
        typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : bad(path, `${path} : nombre hors limites.`),
    };
  },
  bool(): Schema<boolean> {
    return {
      json: { type: 'boolean' },
      parse: (v, path) => (typeof v === 'boolean' ? v : bad(path, `${path} : oui ou non attendu.`)),
    };
  },
  oneOf<const V extends readonly string[]>(values: V): Schema<V[number]> {
    return {
      json: { type: 'string', enum: values },
      parse: (v, path) => (values.includes(v as string) ? (v as V[number]) : bad(path, `${path} : valeur non reconnue.`)),
    };
  },
  /** Instant ISO 8601. */
  when(): Schema<string> {
    return {
      json: { type: 'string', format: 'date-time' },
      parse(v, path) {
        const t = typeof v === 'string' && v.length < 40 ? Date.parse(v) : Number.NaN;
        return Number.isNaN(t) ? bad(path, `${path} : date non reconnue.`) : new Date(t).toISOString();
      },
    };
  },
  /** Date seule, AAAA-MM-JJ. */
  date(): Schema<string> {
    return {
      json: { type: 'string', format: 'date' },
      parse: (v, path) =>
        typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v))
          ? v
          : bad(path, `${path} : date non reconnue.`),
    };
  },
  list<T>(item: Schema<T>, max = 50): Schema<T[]> {
    return {
      json: { type: 'array', items: item.json, maxItems: max },
      parse: (v, path) =>
        Array.isArray(v) && v.length <= max
          ? v.map((x, i) => item.parse(x, `${path}.${i}`))
          : bad(path, `${path} : liste non valable.`),
    };
  },
  /** Liste de longueur fixe dont chaque case a son propre type. */
  tuple<const T extends readonly Schema<any>[]>(items: T): Schema<{ -readonly [K in keyof T]: Infer<T[K]> }> {
    return {
      json: { type: 'array', prefixItems: items.map((i) => i.json), minItems: items.length, maxItems: items.length },
      parse: (v, path) =>
        Array.isArray(v) && v.length === items.length
          ? (items.map((schema, i) => schema.parse(v[i], `${path}.${i}`)) as any)
          : bad(path, `${path} : liste non valable.`),
    };
  },
  /** Accepte null en plus du type donné. */
  orNull<T>(inner: Schema<T>): Schema<T | null> {
    return { json: { anyOf: [inner.json, { type: 'null' }] }, parse: (v, path) => (v === null ? null : inner.parse(v, path)) };
  },
  /** Objet dont les clés suivent toutes la même forme. */
  map<T>(key: RegExp, item: Schema<T>, max = 400): Schema<Record<string, T>> {
    return {
      json: { type: 'object', propertyNames: { pattern: key.source }, additionalProperties: item.json },
      parse(v, path) {
        if (!v || typeof v !== 'object' || Array.isArray(v) || Object.keys(v).length > max)
          return bad(path, `${path} : objet non valable.`);
        return Object.fromEntries(
          Object.entries(v).map(([k, x]) =>
            key.test(k) ? [k, item.parse(x, `${path}.${k}`)] : bad(path, `${path} : clé non reconnue.`),
          ),
        );
      },
    };
  },
  opt<T>(inner: Schema<T>): Optional<T> {
    return {
      json: inner.json,
      optional: true,
      parse: (v, path) => (v === undefined || v === null || v === '' ? undefined : inner.parse(v, path)),
    };
  },
  obj<P extends Shape>(shape: P): Schema<Shaped<P>> {
    return {
      json: {
        type: 'object',
        properties: Object.fromEntries(Object.entries(shape).map(([k, v]) => [k, v.json])),
        required: Object.entries(shape).flatMap(([k, v]) => (v.optional ? [] : [k])),
        additionalProperties: false,
      },
      parse(value, path) {
        if (!value || typeof value !== 'object' || Array.isArray(value))
          return bad(path, 'Données attendues sous forme d’objet.');
        const input = value as Record<string, unknown>;
        for (const k of Object.keys(input)) if (!(k in shape)) bad(k, `Champ inconnu : ${k.slice(0, 40)}.`);
        const out: Record<string, unknown> = {};
        for (const [k, schema] of Object.entries(shape)) {
          const parsed = schema.parse(input[k], path ? `${path}.${k}` : k);
          if (parsed !== undefined) out[k] = parsed;
        }
        return out as any;
      },
    };
  },
};
