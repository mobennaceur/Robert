import type { Point } from '../domain/geo.ts';

/** Côté d'une case, en mètres. */
const SIDE = 2_000;
const M_LAT = 111_320;
const M_LON = M_LAT * Math.cos((46.6 * Math.PI) / 180);
const col = (lon: number) => Math.floor((lon * M_LON) / SIDE);
const row = (lat: number) => Math.floor((lat * M_LAT) / SIDE);
const key = (x: number, y: number) => x * 100_000 + y;

/**
 * Rangement par cases de deux kilomètres. Chercher « qui est à moins de quinze minutes » lit quelques cases,
 * jamais toute la ville : le coût suit le voisinage, pas le nombre d'inscrits.
 */
export class Nearby<T> {
  private cells = new Map<number, Set<T>>();
  private where = new Map<T, number>();

  put(item: T, at: Point): void {
    const k = key(col(at.lon), row(at.lat));
    const old = this.where.get(item);
    if (old === k) return;
    if (old !== undefined) this.take(item, old);
    this.where.set(item, k);
    const cell = this.cells.get(k);
    if (cell) cell.add(item);
    else this.cells.set(k, new Set([item]));
  }
  remove(item: T): void {
    const old = this.where.get(item);
    if (old === undefined) return;
    this.where.delete(item);
    this.take(item, old);
  }
  private take(item: T, k: number) {
    const cell = this.cells.get(k);
    cell?.delete(item);
    if (cell && !cell.size) this.cells.delete(k);
  }
  /** Tout ce qui peut se trouver dans ce rayon. Les coins des cases débordent un peu : à l'appelant de mesurer la distance exacte. */
  around(at: Point, meters: number): T[] {
    // Une marge couvre l'écart de la projection avec la latitude, du nord au sud de la France.
    const dx = (meters * 1.12) / M_LON;
    const dy = meters / M_LAT;
    const out: T[] = [];
    for (let x = col(at.lon - dx); x <= col(at.lon + dx); x++)
      for (let y = row(at.lat - dy); y <= row(at.lat + dy); y++) {
        const cell = this.cells.get(key(x, y));
        if (cell) for (const item of cell) out.push(item);
      }
    return out;
  }
  get size() {
    return this.where.size;
  }
}
