/** Géométrie à l'écran. Les virages suivent des arcs réguliers, comme les rubans du monogramme. */
export type XY = [number, number];

const gap = (a: XY, b: XY) => Math.hypot(b[0] - a[0], b[1] - a[1]);

/** Décale un tracé vers la droite de son sens de marche : deux trajets dans la même rue avancent côte à côte. */
export function offset(p: XY[], d: number): XY[] {
  if (!d || p.length < 2) return p;
  const normal = (a: XY, b: XY): XY => {
    const l = gap(a, b) || 1;
    return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
  };
  return p.map((v, i) => {
    const before = i ? normal(p[i - 1], v) : normal(v, p[1]);
    const after = i < p.length - 1 ? normal(v, p[i + 1]) : before;
    const mx = before[0] + after[0];
    const my = before[1] + after[1];
    const l = Math.hypot(mx, my) || 1;
    const k = d / Math.max(0.45, (mx * before[0] + my * before[1]) / l);
    return [v[0] + (mx / l) * k, v[1] + (my / l) * k];
  });
}

/** Garde la partie du tracé comprise entre deux fractions de sa longueur. */
export function cut(p: XY[], from: number, to: number): XY[] {
  if (from <= 0 && to >= 1) return p;
  let total = 0;
  for (let i = 1; i < p.length; i++) total += gap(p[i - 1], p[i]);
  const a = total * Math.max(0, from);
  const b = total * Math.min(1, to);
  if (b <= a) return [];
  const out: XY[] = [];
  let done = 0;
  for (let i = 1; i < p.length; i++) {
    const l = gap(p[i - 1], p[i]);
    const at = (m: number): XY => {
      const k = l ? (m - done) / l : 0;
      return [p[i - 1][0] + (p[i][0] - p[i - 1][0]) * k, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * k];
    };
    if (done + l >= a && done <= b) {
      if (!out.length) out.push(at(Math.max(a, done)));
      out.push(done + l >= b ? at(b) : p[i]);
    }
    done += l;
    if (done >= b) break;
  }
  return out;
}

/** Trace le chemin, chaque sommet remplacé par un arc du plus grand rayon possible. */
export function trace(p: XY[], radius: number, into: CanvasPath) {
  if (p.length < 2) return;
  into.moveTo(p[0][0], p[0][1]);
  for (let i = 1; i < p.length - 1; i++) {
    const [a, b, c] = [p[i - 1], p[i], p[i + 1]];
    const l1 = gap(a, b);
    const l2 = gap(b, c);
    if (l1 < 0.5 || l2 < 0.5) continue;
    const cos = ((a[0] - b[0]) * (c[0] - b[0]) + (a[1] - b[1]) * (c[1] - b[1])) / (l1 * l2);
    const half = Math.acos(Math.max(-1, Math.min(1, cos))) / 2;
    const r = Math.min(radius, (Math.min(l1, l2) / 2) * Math.tan(half));
    if (r < 0.6 || half > 1.55) into.lineTo(b[0], b[1]);
    else into.arcTo(b[0], b[1], c[0], c[1], r);
  }
  const end = p[p.length - 1];
  into.lineTo(end[0], end[1]);
}
