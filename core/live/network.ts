import type { Line, Point } from '../domain/geo.ts';

/** Vitesses moyennes en ville, arrêts compris, selon l'importance de la rue. En mètres par seconde. */
const SPEED = [3.9, 5.6, 7.8];
const M_LAT = 111_320;

export type Path = { line: Line; meters: number; seconds: number };

/**
 * Réseau de rues embarqué, pour le monde de simulation. Il permet de faire rouler des voitures sur de vraies rues sans appeler aucun service.
 * Construit par tools/reseau/construire.mjs. Données © contributeurs OpenStreetMap, licence ODbL.
 */
export class Network {
  private lon: Float64Array;
  private lat: Float64Array;
  private head: Int32Array;
  private next: Int32Array;
  private to: Int32Array;
  private cost: Float64Array;
  private meters: Float64Array;
  private lines: Line[] = [];
  private kinds: number[] = [];
  private streetsAt: Map<number, [to: number, kind: number][]> | null = null;
  private grid = new Map<number, number[]>();
  private mLon: number;
  // Tableaux de travail du calcul d'itinéraire, réutilisés d'un appel à l'autre.
  private g: Float64Array;
  private via: Int32Array;
  private mark: Int32Array;
  private run = 0;

  constructor(data: ArrayBuffer) {
    const w = new Uint16Array(data);
    const [vertices, edges] = w;
    let i = 2;
    this.lon = new Float64Array(vertices);
    this.lat = new Float64Array(vertices);
    for (let v = 0; v < vertices; v++) {
      this.lon[v] = 2.2 + w[i++] * 1e-5;
      this.lat[v] = 48.8 + w[i++] * 1e-5;
    }
    this.mLon = M_LAT * Math.cos((this.lat[0] * Math.PI) / 180);
    this.head = new Int32Array(vertices).fill(-1);
    this.next = new Int32Array(edges * 2);
    this.to = new Int32Array(edges * 2);
    this.cost = new Float64Array(edges);
    this.meters = new Float64Array(edges);
    for (let e = 0; e < edges; e++) {
      const a = w[i++];
      const b = w[i++];
      const kind = w[i] >> 12;
      const inner = w[i++] & 0xfff;
      const line: Line = [[this.lon[a], this.lat[a]]];
      for (let k = 0; k < inner; k++) line.push([2.2 + w[i++] * 1e-5, 48.8 + w[i++] * 1e-5]);
      line.push([this.lon[b], this.lat[b]]);
      let m = 0;
      for (let k = 1; k < line.length; k++) m += this.gap(line[k - 1], line[k]);
      this.lines.push(line);
      this.kinds.push(kind);
      this.meters[e] = m;
      // Chaque carrefour coûte deux secondes et demie : l'itinéraire préfère les axes aux ruelles.
      this.cost[e] = m / SPEED[kind] + 2.5;
      this.to[2 * e] = b;
      this.next[2 * e] = this.head[a];
      this.head[a] = 2 * e;
      this.to[2 * e + 1] = a;
      this.next[2 * e + 1] = this.head[b];
      this.head[b] = 2 * e + 1;
    }
    for (let v = 0; v < vertices; v++) {
      const k = this.cell(this.lon[v], this.lat[v]);
      const list = this.grid.get(k);
      if (list) list.push(v);
      else this.grid.set(k, [v]);
    }
    this.g = new Float64Array(vertices);
    this.via = new Int32Array(vertices);
    this.mark = new Int32Array(vertices);
  }

  get size() {
    return this.lon.length;
  }
  point(v: number): Point {
    return { lon: this.lon[v], lat: this.lat[v] };
  }
  /** Rues à dessiner quand le fond de carte en ligne ne répond pas : une ligne par tronçon, avec son importance. */
  streets(): { line: Line; axis: boolean }[] {
    return this.lines.map((line, e) => ({ line, axis: this.meters[e] / Math.max(0.1, this.cost[e] - 2.5) > 5 }));
  }

  /** Importance de la rue entre deux points voisins d'un tracé : 0 pour une ruelle, 2 pour un axe. Rien si le segment n'en fait pas partie. */
  kind(a: readonly number[], b: readonly number[]): number | null {
    const key = (p: readonly number[]) => Math.round((p[0] - 2.2) * 1e5) * 65_536 + Math.round((p[1] - 48.8) * 1e5);
    if (!this.streetsAt) {
      const at = new Map<number, [number, number][]>();
      const put = (from: number, to: number, kind: number) => {
        const list = at.get(from);
        if (list) list.push([to, kind]);
        else at.set(from, [[to, kind]]);
      };
      this.lines.forEach((line, e) => {
        for (let i = 1; i < line.length; i++) {
          const [p, q] = [key(line[i - 1]), key(line[i])];
          put(p, q, this.kinds[e]);
          put(q, p, this.kinds[e]);
        }
      });
      this.streetsAt = at;
    }
    const to = key(b);
    return this.streetsAt.get(key(a))?.find(([q]) => q === to)?.[1] ?? null;
  }

  private gap(a: readonly number[], b: readonly number[]) {
    return Math.hypot((a[0] - b[0]) * this.mLon, (a[1] - b[1]) * M_LAT);
  }
  private cell(lon: number, lat: number) {
    return Math.floor(lon * 250) * 100_000 + Math.floor(lat * 250);
  }

  /** Carrefour le plus proche d'un point. */
  nearest(p: Point): number {
    let best = 0;
    let bestD = Infinity;
    for (let ring = 0; ring < 60; ring++) {
      for (let x = -ring; x <= ring; x++)
        for (let y = -ring; y <= ring; y++) {
          if (Math.max(Math.abs(x), Math.abs(y)) !== ring) continue;
          for (const v of this.grid.get(this.cell(p.lon + x / 250, p.lat + y / 250)) ?? []) {
            const d = this.gap([p.lon, p.lat], [this.lon[v], this.lat[v]]);
            if (d < bestD) {
              bestD = d;
              best = v;
            }
          }
        }
      if (bestD < Infinity && ring > 0) break;
    }
    return best;
  }

  /** Itinéraire le plus rapide entre deux points, par les rues. */
  route(from: Point, to: Point): Path {
    return this.between(this.nearest(from), this.nearest(to));
  }

  between(from: number, to: number): Path {
    const { g, via, mark } = this;
    const run = ++this.run;
    const goal = [this.lon[to], this.lat[to]];
    const ahead = (v: number) => this.gap([this.lon[v], this.lat[v]], goal) / SPEED[2];
    const heap: number[] = [];
    const keys: number[] = [];
    const push = (v: number, k: number) => {
      let i = heap.length;
      heap.push(v);
      keys.push(k);
      while (i) {
        const p = (i - 1) >> 1;
        if (keys[p] <= k) break;
        heap[i] = heap[p];
        keys[i] = keys[p];
        i = p;
      }
      heap[i] = v;
      keys[i] = k;
    };
    const pop = () => {
      const top = heap[0];
      const v = heap.pop()!;
      const k = keys.pop()!;
      const n = heap.length;
      if (n) {
        let i = 0;
        for (;;) {
          let c = 2 * i + 1;
          if (c >= n) break;
          if (c + 1 < n && keys[c + 1] < keys[c]) c++;
          if (k <= keys[c]) break;
          heap[i] = heap[c];
          keys[i] = keys[c];
          i = c;
        }
        heap[i] = v;
        keys[i] = k;
      }
      return top;
    };
    g[from] = 0;
    via[from] = -1;
    mark[from] = run;
    push(from, ahead(from));
    while (heap.length) {
      const v = pop();
      if (v === to) break;
      for (let h = this.head[v]; h >= 0; h = this.next[h]) {
        const b = this.to[h];
        const c = g[v] + this.cost[h >> 1];
        if (mark[b] === run && g[b] <= c) continue;
        mark[b] = run;
        g[b] = c;
        via[b] = h;
        push(b, c + ahead(b));
      }
    }
    if (from === to || mark[to] !== run)
      return { line: [goal as [number, number], goal as [number, number]], meters: 0, seconds: 0 };
    const pieces: Line[] = [];
    let meters = 0;
    for (let v = to; v !== from; ) {
      const h = via[v];
      const line = this.lines[h >> 1];
      pieces.push(h & 1 ? [...line].reverse() : line);
      meters += this.meters[h >> 1];
      v = this.to[h ^ 1];
    }
    const line: Line = [[this.lon[from], this.lat[from]]];
    for (const p of pieces.reverse()) line.push(...p.slice(1));
    return { line, meters, seconds: g[to] };
  }
}
