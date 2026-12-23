/** Géométrie légère : aucune dépendance à un fournisseur de cartes. */
export type Point = { lat: number; lon: number };
export type Address = Point & { label: string };
/** Tracé au format GeoJSON : [longitude, latitude]. */
export type Line = [number, number][];

const R = 6_371_000;
const rad = (d: number) => (d * Math.PI) / 180;

export function distanceM(a: Point, b: Point): number {
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export const lineLength = (line: Line) =>
  line.slice(1).reduce((sum, p, i) => sum + distanceM({ lon: line[i][0], lat: line[i][1] }, { lon: p[0], lat: p[1] }), 0);

/** Position à une fraction donnée du tracé, avec la fraction bornée entre 0 et 1. */
export function pointAt(line: Line, fraction: number): Point {
  const target = lineLength(line) * Math.min(1, Math.max(0, fraction));
  let done = 0;
  for (let i = 1; i < line.length; i++) {
    const a = { lon: line[i - 1][0], lat: line[i - 1][1] };
    const b = { lon: line[i][0], lat: line[i][1] };
    const step = distanceM(a, b);
    if (done + step >= target && step > 0) {
      const k = (target - done) / step;
      return { lat: a.lat + (b.lat - a.lat) * k, lon: a.lon + (b.lon - a.lon) * k };
    }
    done += step;
  }
  const last = line[line.length - 1];
  return { lon: last[0], lat: last[1] };
}

/** Simplifie un tracé (Douglas-Peucker) pour le stocker et le dessiner sans surcharge. */
export function simplify(line: Line, toleranceM = 12): Line {
  if (line.length < 3) return line;
  const lat0 = rad(line[0][1]);
  const flat = line.map(([lon, lat]) => [rad(lon) * R * Math.cos(lat0), rad(lat) * R]);
  const keep = new Uint8Array(line.length);
  keep[0] = 1;
  keep[line.length - 1] = 1;
  const stack: [number, number][] = [[0, line.length - 1]];
  while (stack.length) {
    const [from, to] = stack.pop()!;
    const [ax, ay] = flat[from];
    const dx = flat[to][0] - ax;
    const dy = flat[to][1] - ay;
    const len = Math.hypot(dx, dy) || 1;
    let worst = 0;
    let index = -1;
    for (let i = from + 1; i < to; i++) {
      const d = Math.abs((flat[i][0] - ax) * dy - (flat[i][1] - ay) * dx) / len;
      if (d > worst) {
        worst = d;
        index = i;
      }
    }
    if (worst > toleranceM) {
      keep[index] = 1;
      stack.push([from, index], [index, to]);
    }
  }
  return line.filter((_, i) => keep[i]);
}

export type Route = { distanceM: number; durationS: number; line: Line; estimated: boolean };

/** Itinéraire de secours quand le service de calcul ne répond pas : vol d'oiseau majoré, signalé comme estimé. */
export function roughRoute(a: Point, b: Point): Route {
  const d = Math.round(distanceM(a, b) * 1.35);
  const kmh = d < 8_000 ? 20 : d < 25_000 ? 28 : 55;
  return {
    distanceM: d,
    durationS: Math.round((d / 1000 / kmh) * 3600),
    line: [
      [a.lon, a.lat],
      [b.lon, b.lat],
    ],
    estimated: true,
  };
}

/** Rectangle englobant la France métropolitaine, seule zone couverte par la première version. */
export const inFrance = (p: Point) => p.lat > 41.2 && p.lat < 51.3 && p.lon > -5.3 && p.lon < 9.8;
