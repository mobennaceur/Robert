import type { Point } from '../domain/geo.ts';

export type LngLat = [lon: number, lat: number];
const M_LAT = 111_320;
/** Projection simple, à l'échelle de la France : suffisante pour ranger des personnes dans des alvéoles de 500 mètres. */
const M_LON = M_LAT * Math.cos((46.6 * Math.PI) / 180);
/** Rayon d'une alvéole : 520 mètres du centre à un sommet, 900 mètres d'un côté à l'autre. */
export const CELL_M = 520;
const TILE_ZOOM = 12;

/** Alvéole qui contient un point. Deux entiers, sans possibilité de retrouver le point. */
export function cellOf(p: Point): string {
  const x = (p.lon * M_LON) / CELL_M;
  const y = (p.lat * M_LAT) / CELL_M;
  const q = (Math.sqrt(3) / 3) * x - y / 3;
  const r = (2 / 3) * y;
  let rq = Math.round(q);
  let rr = Math.round(r);
  const rs = Math.round(-q - r);
  const [dq, dr, ds] = [Math.abs(rq - q), Math.abs(rr - r), Math.abs(rs + q + r)];
  if (dq > dr && dq > ds) rq = -rr - rs;
  else if (dr > ds) rr = -rq - rs;
  return `${rq},${rr}`;
}
export function cellCenter(id: string): Point {
  const [q, r] = id.split(',').map(Number);
  return { lon: (CELL_M * Math.sqrt(3) * (q + r / 2)) / M_LON, lat: (CELL_M * 1.5 * r) / M_LAT };
}
export function cellRing(id: string, scale = 0.95): LngLat[] {
  const c = cellCenter(id);
  return Array.from({ length: 6 }, (_, i) => {
    const a = (Math.PI / 3) * i + Math.PI / 6;
    return [c.lon + (Math.cos(a) * CELL_M * scale) / M_LON, c.lat + (Math.sin(a) * CELL_M * scale) / M_LAT];
  });
}

/** Tuile de diffusion : les téléphones qui regardent le même endroit reçoivent le même message. */
export function tileOf(p: Point): string {
  const [x, y] = tileXY(p);
  return `${Math.floor(x)}/${Math.floor(y)}`;
}
const TILES = 2 ** TILE_ZOOM;
const tileXY = (p: Point): [number, number] => [
  ((p.lon + 180) / 360) * TILES,
  ((1 - Math.asinh(Math.tan((p.lat * Math.PI) / 180)) / Math.PI) / 2) * TILES,
];
/** Pas d'une position dans sa tuile : un mètre et demi à Paris. Deux nombres courts remplacent deux coordonnées complètes. */
const STEPS = 4_096;
export function inTile(p: Point): { tile: string; x: number; y: number } {
  const [x, y] = tileXY(p);
  const [tx, ty] = [Math.floor(x), Math.floor(y)];
  return { tile: `${tx}/${ty}`, x: Math.floor((x - tx) * STEPS), y: Math.floor((y - ty) * STEPS) };
}
export function fromTile(tile: string, x: number, y: number): LngLat {
  const [tx, ty] = tile.split('/').map(Number);
  const v = Math.PI * (1 - (2 * (ty + (y + 0.5) / STEPS)) / TILES);
  return [((tx + (x + 0.5) / STEPS) / TILES) * 360 - 180, (Math.atan(Math.sinh(v)) * 180) / Math.PI];
}
/** Cap en degrés, de zéro à 359, et point situé à trente mètres dans ce cap. */
export function headingOf(a: LngLat, b: LngLat): number {
  const deg = (Math.atan2((b[0] - a[0]) * Math.cos((a[1] * Math.PI) / 180), b[1] - a[1]) * 180) / Math.PI;
  return Math.round(deg + 360) % 360;
}
export function ahead([lon, lat]: LngLat, heading: number, meters = 30): LngLat {
  const a = (heading * Math.PI) / 180;
  return [lon + (Math.sin(a) * meters) / (M_LAT * Math.cos((lat * Math.PI) / 180)), lat + (Math.cos(a) * meters) / M_LAT];
}
/** Tuiles qui couvrent un cadre ouest, sud, est, nord. Au-delà de neuf, la vue est trop large pour montrer des voitures. */
export function tilesIn([west, south, east, north]: [number, number, number, number], max = 9): string[] {
  const [x0, y1] = tileOf({ lon: west, lat: south }).split('/').map(Number);
  const [x1, y0] = tileOf({ lon: east, lat: north }).split('/').map(Number);
  const out: string[] = [];
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) out.push(`${x}/${y}`);
  if (out.length <= max) return out;
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  return out
    .sort((a, b) => {
      const d = (t: string) => {
        const [x, y] = t.split('/').map(Number);
        return Math.hypot(x - cx, y - cy);
      };
      return d(a) - d(b);
    })
    .slice(0, max);
}
