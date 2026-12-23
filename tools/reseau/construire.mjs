/**
 * Construit le réseau de rues du monde de simulation, à partir d'un extrait public d'OpenStreetMap.
 *   node tools/reseau/construire.mjs <extrait.pbf> static/reseau/paris.bin
 * L'extrait vient de https://github.com/anvaka/index-large-cities (données © contributeurs OpenStreetMap, licence ODbL).
 * Il ne dit ni la catégorie ni le sens des rues : les axes sont retrouvés par l'usage, en traçant des milliers de trajets.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { PbfReader } from 'pbf';

const [source, target] = process.argv.slice(2);
const M_LAT = 111_320,
  M_LON = M_LAT * Math.cos((48.86 * Math.PI) / 180);
let seed = 7;
const rnd = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

// 1. Lecture
const ids = new Map(),
  lat = [],
  lon = [],
  ways = [];
new PbfReader(readFileSync(source)).readFields((tag, _, r) => {
  if (tag === 5) {
    const n = [0, 0, 0];
    r.readMessage((t, _n, q) => {
      if (t === 1) n[0] = q.readVarint();
      else if (t === 2) n[1] = q.readFloat();
      else if (t === 3) n[2] = q.readFloat();
    }, n);
    ids.set(n[0], lat.length);
    lat.push(n[1]);
    lon.push(n[2]);
  } else if (tag === 6) {
    const w = [];
    r.readMessage((t, o, q) => {
      if (t === 1) q.readPackedVarint(o);
    }, w);
    ways.push(w);
  }
}, null);
const dist = (a, b) => Math.hypot((lat[a] - lat[b]) * M_LAT, (lon[a] - lon[b]) * M_LON);
const near = Array.from({ length: lat.length }, () => new Map());
for (const w of ways)
  for (let i = 1; i < w.length; i++) {
    const a = ids.get(w[i - 1]),
      b = ids.get(w[i]);
    if (a === undefined || b === undefined || a === b) continue;
    const d = dist(a, b);
    if (d > 1500) continue;
    near[a].set(b, d);
    near[b].set(a, d);
  }

// 2. Impasses courtes et morceaux isolés retirés
const queue = [];
for (let i = 0; i < near.length; i++) if (near[i].size === 1) queue.push(i);
while (queue.length) {
  const a = queue.pop();
  if (near[a].size !== 1) continue;
  const [b] = near[a].keys();
  near[a].clear();
  near[b].delete(a);
  if (near[b].size === 1) queue.push(b);
}
const comp = new Int32Array(near.length).fill(-1);
let best = -1,
  bestSize = 0;
for (let i = 0; i < near.length; i++) {
  if (comp[i] >= 0 || !near[i].size) continue;
  let size = 0;
  const stack = [i];
  comp[i] = i;
  while (stack.length) {
    const a = stack.pop();
    size++;
    for (const b of near[a].keys())
      if (comp[b] < 0) {
        comp[b] = i;
        stack.push(b);
      }
  }
  if (size > bestSize) {
    bestSize = size;
    best = i;
  }
}

// 3. Carrefours et tronçons
const vertex = new Int32Array(near.length).fill(-1),
  V = [];
for (let i = 0; i < near.length; i++)
  if (comp[i] === best && near[i].size !== 2) {
    vertex[i] = V.length;
    V.push(i);
  }
let E = []; // { a, b, line, m }
for (const start of V)
  for (const first of near[start].keys()) {
    const line = [start, first];
    let m = near[start].get(first),
      prev = start,
      cur = first;
    while (vertex[cur] < 0) {
      const next = [...near[cur].keys()].find((k) => k !== prev);
      m += near[cur].get(next);
      prev = cur;
      cur = next;
      line.push(cur);
      if (line.length > 4000) break;
    }
    const a = vertex[start],
      b = vertex[cur];
    if (b < 0 || a > b || a === b) continue;
    if (a === b) continue;
    E.push({ a, b, line, m });
  }
// Deux tronçons entre les mêmes carrefours, lus une fois dans chaque sens : un seul est gardé.
const seen = new Set();
E = E.filter((e) => {
  const k = `${e.a}|${e.b}|${Math.round(e.m)}`;
  if (seen.has(k)) return false;
  seen.add(k);
  return true;
});
console.log(V.length, 'carrefours', E.length, 'tronçons', Math.round(E.reduce((s, e) => s + e.m, 0) / 1000), 'km');

// 4. Trajets au hasard : les tronçons les plus empruntés sont les axes
const graph = (keep) => {
  const adj = Array.from({ length: V.length }, () => []);
  keep.forEach((e, i) => {
    adj[e.a].push([e.b, i]);
    adj[e.b].push([e.a, i]);
  });
  return adj;
};
function astar(adj, cost, from, to, vmax) {
  const g = new Float64Array(V.length).fill(Infinity),
    via = new Int32Array(V.length).fill(-1),
    done = new Uint8Array(V.length);
  const heap = [];
  const push = (k, v) => {
    heap.push([k, v]);
    let i = heap.length - 1;
    while (i) {
      const p = (i - 1) >> 1;
      if (heap[p][0] <= heap[i][0]) break;
      [heap[p], heap[i]] = [heap[i], heap[p]];
      i = p;
    }
  };
  const pop = () => {
    const top = heap[0],
      last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        let l = 2 * i + 1;
        if (l >= heap.length) break;
        if (l + 1 < heap.length && heap[l + 1][0] < heap[l][0]) l++;
        if (heap[i][0] <= heap[l][0]) break;
        [heap[i], heap[l]] = [heap[l], heap[i]];
        i = l;
      }
    }
    return top;
  };
  g[from] = 0;
  push(0, from);
  while (heap.length) {
    const [, a] = pop();
    if (done[a]) continue;
    if (a === to) break;
    done[a] = 1;
    for (const [b, i] of adj[a]) {
      const c = g[a] + cost[i];
      if (c < g[b]) {
        g[b] = c;
        via[b] = i;
        push(c + dist(V[b], V[to]) / vmax, b);
      }
    }
  }
  if (via[to] < 0) return null;
  const path = [];
  let c = to;
  while (c !== from) {
    const i = via[c];
    path.push(i);
    c = cur[i].a === c ? cur[i].b : cur[i].a;
  }
  return path;
}
const cur = E;
const pick = () => (rnd() * V.length) | 0;
let use = new Float64Array(E.length);
for (const [round, n] of [
  [1, 2500],
  [2, 3500],
  [3, 5000],
]) {
  const sorted = [...use].filter((x) => x > 0).sort((x, y) => y - x);
  const t1 = sorted[(sorted.length * 0.06) | 0] ?? Infinity,
    t2 = sorted[(sorted.length * 0.24) | 0] ?? Infinity;
  for (let i = 0; i < E.length; i++) E[i].k = use[i] >= t1 ? 2 : use[i] >= t2 ? 1 : 0;
  const speed = [4.4, 6.6, 9.2];
  const cost = Float64Array.from(E, (e) => e.m / speed[e.k] + 2.5);
  const adj = graph(E);
  use = new Float64Array(E.length);
  for (let i = 0; i < n; i++) {
    const p = astar(adj, cost, pick(), pick(), speed[2]);
    if (p) for (const e of p) use[e]++;
  }
  console.log(
    'passe',
    round,
    'tronçons empruntés',
    use.reduce((s, x) => s + (x > 0), 0),
  );
}
// 5. Seules les rues empruntées restent
const kept = E.filter((_, i) => use[i] > 0);
const thr = [...use].filter((x) => x > 0).sort((x, y) => y - x);
const c1 = thr[(thr.length * 0.07) | 0],
  c2 = thr[(thr.length * 0.28) | 0];
E.forEach((e, i) => {
  e.k = use[i] >= c1 ? 2 : use[i] >= c2 ? 1 : 0;
});
// Simplification à 2 m près
const simplify = (line) => {
  const out = [line[0]];
  const rec = (i, j) => {
    let w = 0,
      at = -1;
    const ax = lon[line[i]] * M_LON,
      ay = lat[line[i]] * M_LAT,
      bx = lon[line[j]] * M_LON,
      by = lat[line[j]] * M_LAT,
      L = Math.hypot(bx - ax, by - ay) || 1;
    for (let k = i + 1; k < j; k++) {
      const d = Math.abs((lon[line[k]] * M_LON - ax) * (by - ay) - (lat[line[k]] * M_LAT - ay) * (bx - ax)) / L;
      if (d > w) {
        w = d;
        at = k;
      }
    }
    if (w > 2) {
      rec(i, at);
      out.push(line[at]);
      rec(at, j);
    }
  };
  rec(0, line.length - 1);
  out.push(line.at(-1));
  return out;
};
const used = new Map();
const vert = [];
for (const e of kept)
  for (const v of [e.a, e.b])
    if (!used.has(v)) {
      used.set(v, vert.length);
      vert.push(v);
    }
// 6. Écriture : entiers de 16 bits, unité d'un mètre environ
const lon0 = 2.2,
  lat0 = 48.8,
  u = 1e-5;
const q = (i) => [Math.round((lon[i] - lon0) / u), Math.round((lat[i] - lat0) / u)];
const words = [vert.length, kept.length];
for (const v of vert) words.push(...q(V[v]));
for (const e of kept) {
  const l = simplify(e.line);
  words.push(used.get(e.a), used.get(e.b), (e.k << 12) | (l.length - 2));
  for (const p of l.slice(1, -1)) words.push(...q(p));
}
if (words.some((w) => w < 0 || w > 65535)) throw new Error('valeur hors limites');
writeFileSync(target, Buffer.from(Uint16Array.from(words).buffer));
console.log(
  vert.length,
  'carrefours gardés,',
  kept.length,
  'tronçons,',
  Math.round(kept.reduce((s, e) => s + e.m, 0) / 1000),
  'km,',
  Math.round((words.length * 2) / 1024),
  'Ko',
);
