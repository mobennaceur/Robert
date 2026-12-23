import type { Line } from '../domain/geo.ts';

/**
 * Un tracé pèse plusieurs kilo-octets et une vue en contient plusieurs, renvoyées chaque seconde.
 * Il ne voyage donc qu'une fois par connexion : ensuite, son numéro suffit.
 */
export class LineBook {
  private ids = new WeakMap<Line, string>();
  private count = 0;

  private id(line: Line): string {
    let id = this.ids.get(line);
    if (!id) {
      id = `L${(++this.count).toString(36)}`;
      this.ids.set(line, id);
    }
    return id;
  }
  /** Remplace les tracés d'un message par leur numéro, et rend ceux qu'il cite. */
  pack<T>(value: T): { value: T; lines: Map<string, Line> } {
    const lines = new Map<string, Line>();
    const packed = swap(value, (line) => {
      const id = this.id(line as Line);
      lines.set(id, line as Line);
      return id;
    });
    return { value: packed as T, lines };
  }
}
/** Remet les tracés à leur place, côté téléphone. Un tracé inconnu devient vide : il ne bloque pas l'écran. */
export const unpack = <T>(value: T, known: Map<string, Line>): T =>
  swap(value, (id) => (typeof id === 'string' ? (known.get(id) ?? []) : id)) as T;

function swap(value: unknown, change: (line: unknown) => unknown): unknown {
  if (Array.isArray(value)) return typeof value[0] === 'object' ? value.map((v) => swap(v, change)) : value;
  if (typeof value !== 'object' || value === null) return value;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value)) out[k] = k === 'line' && v !== null ? change(v) : swap(v, change);
  return out;
}
