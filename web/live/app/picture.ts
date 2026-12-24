import { effect, signal } from '@preact/signals';
import type { Line } from '../../../core/domain/geo.ts';
import { ahead, cellCenter, cellRing, fromTile, type LngLat } from '../../../core/live/grid.ts';
import {
  type ClientTile,
  type DriverRequest,
  type DriverTile,
  ELECTRIC,
  type Proposal,
  type PublicDirection,
  type RideView,
} from '../../../core/live/protocol.ts';
import { Track } from '../../../core/live/track.ts';
import type { Car, Dot, Head, Picture, Ribbon, Zone } from '../map/overlay.ts';
import { at, chosen, client, driver, here, isolated, profile, session, view } from '../state/app.ts';
import { Glide } from '../state/glide.ts';
import { clock, euros, initial, round } from '../ui/words.ts';

/** Traduit la situation en rubans, voitures et étiquettes. Rien d'autre ne décide de ce que la carte montre. */
export type Tag = {
  id: string;
  at: LngLat;
  text: string;
  small?: string;
  warm?: boolean;
  anchor?: 'droite' | 'gauche' | 'haut';
  /** Ruban que l'étiquette suit : elle se pose sur sa dernière partie visible. */
  line?: Line;
  /** Voiture électrique : le ruban et le compte de l'accueil le disent. */
  clean?: boolean;
  /** Ordre de conservation quand deux étiquettes se gênent. */
  rank: number;
  onClick?: () => void;
};
const NONE: Picture = { ribbons: [], cars: [], heads: [], zones: [], dots: [], link: null };

const cars = new Glide(0.012);
const heads = new Glide(0.012);
const progress = new Glide(2500);
const tracks = new WeakMap<Line, Track>();
const trackOf = (line: Line) => {
  let t = tracks.get(line);
  if (!t) {
    t = new Track(line);
    tracks.set(line, t);
  }
  return t;
};

const clientTiles = () => [...(session.value?.city.value.values() ?? [])].filter((t): t is ClientTile => t.role === 'client');
const driverTiles = () => [...(session.value?.city.value.values() ?? [])].filter((t): t is DriverTile => t.role === 'driver');

let electric = new Map<string, boolean>();
effect(() => {
  const next = new Map<string, boolean>();
  for (const t of clientTiles())
    for (const [id, x, y, heading, marks] of t.cars) {
      const p = fromTile(t.tile, x, y);
      cars.push(id, [...p, ...ahead(p, heading)]);
      next.set(id, !!(marks & ELECTRIC));
    }
  cars.keep(new Set(next.keys()));
  electric = next;
});
/** Un nouvel itinéraire repart de zéro : sa distance ne se compare pas à celle du précédent. */
const stepOf = (r: RideView) => `${r.id}|${r.state}|${r.guide?.line[0].join() ?? ''}`;
effect(() => {
  const ride = client.value?.ride ?? driver.value?.ride;
  if (ride?.car) {
    progress.push(stepOf(ride), [ride.car.meters]);
    heads.push('voiture', [...ride.car.at, ...ride.car.ahead]);
  }
  if (here.value) heads.push('moi', at(here.value));
});

/** Directions visibles, sans doublon entre deux tuiles. */
export function directions(): PublicDirection[] {
  const all = new Map<string, PublicDirection>();
  for (const t of clientTiles()) for (const d of t.directions) all.set(d.id, d);
  return [...all.values()].filter((d) => d.line.length > 1);
}
/** Directions dont une partie se voit à l'écran. Compté par les étiquettes, qui connaissent le cadre. */
export const waysSeen = signal(-1);
/** Parmi elles, celles d'une voiture électrique. */
export const cleanSeen = signal(0);
export function demand(): [present: number, searching: number, requesting: number, riding: number] {
  const sum: [number, number, number, number] = [0, 0, 0, 0];
  for (const t of driverTiles()) for (let i = 0; i < 4; i++) sum[i] += t.totals[i];
  return sum;
}
export const selected = (): Proposal | null => {
  const list = client.value?.search?.proposals ?? [];
  return list.find((p) => p.driverId === chosen.value) ?? list[0] ?? null;
};

const traffic = (alpha: number): Car[] =>
  [...electric].flatMap(([id, green]) => {
    const p = cars.at(id);
    return p ? [{ id, at: [p[0], p[1]] as LngLat, ahead: [p[2], p[3]] as LngLat, electric: green, alpha }] : [];
  });
const returns = (alpha: number): Ribbon[] =>
  directions().map((d) => ({
    id: `retour-${d.id}`,
    line: d.line,
    tone: d.electric ? 'vert' : 'froid',
    fuzzy: true,
    alpha,
    width: 8,
    from: d.from / Math.max(1, trackOf(d.line).meters),
  }));

/** Avancement d'une course sur son tracé, animé entre deux nouvelles. */
function running(ride: RideView): { m: number; line: Line; track: Track } | null {
  const line = ride.state === 'approach' ? ride.approach?.line : (ride.guide ?? ride.route).line;
  if (!line || line.length < 2) return null;
  const track = trackOf(line);
  const m = progress.at(stepOf(ride))?.[0] ?? ride.car?.meters ?? 0;
  return { m, line, track };
}
export const carNow = (ride: RideView): { at: LngLat; ahead: LngLat } | null => {
  const r = running(ride);
  if (r && (ride.state === 'approach' || ride.state === 'onboard')) return { at: r.track.at(r.m), ahead: r.track.at(r.m + 30) };
  const p = heads.at('voiture');
  return p ? { at: [p[0], p[1]], ahead: [p[2], p[3]] } : null;
};

function ridePicture(ride: RideView, letter: string, green: boolean, side: 'client' | 'driver'): Picture {
  const r = running(ride);
  const seen = carNow(ride);
  const head: Head[] = seen
    ? [{ id: 'voiture', ...seen, letter, tone: ride.state === 'onboard' ? 'union' : 'froid', size: 22, electric: green }]
    : [];
  const dots: Dot[] = [{ id: 'arrivee', at: at(ride.to), kind: ride.sponsor ? 'lieu' : 'arrivee' }];
  if (ride.state === 'approach' || ride.state === 'arrived') {
    const guest = side === 'client' ? at(ride.from) : (ride.other.at ?? at(ride.from));
    dots.push({ id: 'rencontre', at: guest, kind: side === 'client' ? 'moi' : 'depart' });
    return {
      ...NONE,
      ribbons: [
        { id: 'trajet', line: ride.route.line, tone: 'chaud', width: 11 },
        ...(r && ride.state === 'approach'
          ? [{ id: 'approche', line: r.line, tone: 'froid' as const, from: r.m / r.track.meters, start: seen?.at, width: 12 }]
          : []),
      ],
      heads: head,
      dots,
    };
  }
  const done = ride.state !== 'onboard';
  const off = !done && !!ride.guide;
  return {
    ...NONE,
    ribbons: [
      // Hors du trajet prévu, les deux routes se voient : celle qui était annoncée, et celle que prend la voiture.
      ...(off ? [{ id: 'prevu', line: ride.route.line, tone: 'union' as const, width: 6, alpha: 0.45, still: true }] : []),
      {
        id: off ? 'nouveau' : 'trajet',
        line: r?.line ?? ride.route.line,
        tone: off ? 'alerte' : 'union',
        from: r && !done ? r.m / r.track.meters : 0,
        start: done ? undefined : seen?.at,
        width: 15,
        still: done,
      },
    ],
    heads: head,
    dots,
  };
}

export function clientPicture(): Picture {
  const c = client.value;
  const me: Dot[] = here.value ? [{ id: 'moi', at: at(here.value), kind: 'moi' }] : [];
  if (c?.ride) return ridePicture(c.ride, initial(c.ride.other.name), !!c.ride.other.car?.electric, 'client');
  const places: Dot[] = clientTiles().flatMap((t) => t.places.map((p) => ({ id: p.id, at: p.at, kind: 'lieu' as const })));
  const s = c?.search;
  if (!s) return { ...NONE, cars: traffic(1), ribbons: returns(0.95), dots: [...places, ...me] };
  const pick = c.state === 'search' ? selected() : (c.request?.proposal ?? null);
  const ribbons: Ribbon[] = [
    ...returns(0.13),
    { id: 'trajet', line: s.route.line, tone: 'chaud', width: 11, side: pick?.kind === 'return' ? 0.5 : 0 },
  ];
  // Deux rubans côte à côte : la voiture fait déjà cette route.
  if (pick?.kind === 'return')
    ribbons.push({ id: 'accord', line: s.route.line, tone: 'froid', width: 8, side: -0.62, alpha: 0.9 });
  return {
    ...NONE,
    cars: traffic(0.3),
    ribbons,
    dots: [
      { id: 'depart', at: at(s.from), kind: 'depart' },
      { id: 'arrivee', at: at(s.to), kind: s.sponsor ? 'lieu' : 'arrivee' },
    ],
  };
}

const zones = (): Zone[] =>
  driverTiles().flatMap((t) =>
    t.cells.flatMap(([cell, ...counts]) => {
      const [present, searching, requesting] = counts.map((n, i) => (isolated.value === null || isolated.value === i ? n : 0));
      const count = requesting || searching || present;
      if (!count) return [];
      const { lon, lat } = cellCenter(cell);
      return [{ id: cell, ring: cellRing(cell), center: [lon, lat] as LngLat, level: requesting ? 3 : searching ? 2 : 1, count }];
    }),
  );
/** Demande affichée en grand : celle que le chauffeur a ouverte, sinon celle qui lui est adressée. */
export const openRequest = (): DriverRequest | null => {
  const d = driver.value;
  const v = view.value;
  if (!d || d.ride) return null;
  return (v?.name === 'request' ? d.requests.find((r) => r.id === v.id) : d.requests.find((r) => r.mine)) ?? null;
};
export function driverPicture(): Picture {
  const d = driver.value;
  const who = profile.value;
  const green = who.role === 'driver' && who.car.electric;
  if (d?.ride) return ridePicture(d.ride, initial(who.name), green, 'driver');
  const p = heads.at('moi');
  const head: Head[] = p
    ? [{ id: 'moi', at: [p[0], p[1]], letter: initial(who.name), tone: 'froid', size: 21, electric: green }]
    : [];
  if (!d || d.state === 'off' || d.state === 'pause') return { ...NONE, zones: zones(), heads: head };
  const open = openRequest()?.id ?? null;
  const ribbons: Ribbon[] = d.requests.map((r) => ({
    id: r.id,
    line: r.line,
    tone: 'chaud',
    fuzzy: true,
    width: r.id === open ? 10 : 6,
    alpha: open && r.id !== open ? 0.15 : 1,
  }));
  if (d.direction?.line) ribbons.unshift({ id: 'direction', line: d.direction.line, tone: 'froid', width: 9 });
  return { ...NONE, zones: zones(), ribbons, heads: head };
}

// Étiquettes

export function clientTags(aim: (to: { label: string; lat: number; lon: number }) => void): Tag[] {
  const c = client.value;
  if (c?.ride) {
    const { ride } = c;
    if (ride.state === 'approach') return [{ id: 'moi', at: at(ride.from), text: 'Vous', warm: true, anchor: 'haut', rank: 0 }];
    return [];
  }
  const s = c?.search;
  if (s) {
    const pick = c.state === 'search' ? selected() : (c.request?.proposal ?? null);
    const end = (session.value?.now() ?? 0) + (pick?.waitMin ?? 0) * 60_000 + s.route.seconds * 1000;
    return [
      { id: 'arrivee', at: at(s.to), text: s.to.label.split(',')[0], small: pick ? clock(end) : '', warm: true, rank: 0 },
      { id: 'depart', at: at(s.from), text: s.from.label.split(',')[0], anchor: 'gauche', rank: 1 },
    ];
  }
  const out: Tag[] = directions().map((d) => {
    const [lon, lat] = d.line[d.line.length - 1];
    return {
      id: d.id,
      at: [lon, lat],
      text: d.toward,
      small: d.inMin ? `dans ${d.inMin} min` : '',
      line: d.line,
      clean: d.electric,
      rank: 2 + d.inMin,
      onClick: () => aim({ label: d.toward, lon, lat }),
    };
  });
  for (const t of clientTiles())
    for (const p of t.places)
      out.push({
        id: p.id,
        at: p.at,
        text: p.name,
        small: `−${euros(p.amount)}`,
        warm: true,
        rank: 1,
        onClick: () => aim({ label: `${p.name}, ${p.label}`, lon: p.at[0], lat: p.at[1] }),
      });
  return out;
}
export function driverTags(open: (id: string) => void): Tag[] {
  const d = driver.value;
  if (!d || d.ride) return [];
  const out: Tag[] = d.requests.map((r) => ({
    id: r.id,
    at: r.line[Math.floor(r.line.length / 3)] as LngLat,
    text: `+${round(r.net)}`,
    warm: true,
    rank: r.mine ? 0 : 1,
    onClick: () => open(r.id),
  }));
  if (d.direction) out.push({ id: 'chez-moi', at: at(d.direction.to), text: d.direction.to.label.split(',')[0], rank: 2 });
  return out;
}
