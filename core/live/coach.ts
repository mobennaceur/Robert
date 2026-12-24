import { distanceM, type Point } from '../domain/geo.ts';
import { type Advice, type Around, advise, trackRecord } from '../life/position.ts';
import { factsOf } from './escort.ts';
import { nearestPlace } from './places.ts';
import type { AdviceView } from './protocol.ts';
import { type Driver, ll, type State } from './state.ts';
import type { World } from './world.ts';

/** Conseil de positionnement d'un chauffeur libre, recalculé au plus toutes les 45 secondes. */
const EVERY_MS = 45_000;
/** Rayon dans lequel un confrère libre sert déjà le secteur. */
const SERVES_M = 1_200;
const SPOTS = 14;
/** Course moyenne tant que le chauffeur n'en a pas fait assez pour donner la sienne : net, puis durée. */
const USUAL = { net: 2_000, minutes: 17 };

function freeNear(s: State, me: Driver, at: Point): number {
  let n = 0;
  for (const d of s.drivers.around(at, SERVES_M))
    if (d !== me && (d.state === 'free' || d.state === 'return') && distanceM(d.at as Point, at) < SERVES_M) n++;
  return n;
}

export function coach(s: World, d: Driver, now: number): AdviceView | null {
  if (!d.at) return null;
  const old = d.advice;
  if (old && now - old.at < EVERY_MS && now >= old.at) return old.view;
  const at = d.at;
  const active = s.pulse.around(at, s.reachM, now);
  const near = (p: Point): Around => {
    // Un secteur vaut par ce qui s'y passe et par ce qui se passe autour, à pied.
    const inside = active.filter((x) => distanceM(x.at, p) < 1_000);
    const sum = (k: 'looks' | 'asks') => inside.reduce((t, x) => t + x[k], 0);
    return { at: p, name: nearestPlace(p), looks: sum('looks'), asks: sum('asks'), free: freeNear(s, d, p) };
  };
  const events = (s.options.happenings ?? []).filter((h) => h.to > now && h.from < now + 40 * 60_000);
  const spots = [
    ...[...active].sort((a, b) => b.asks * 3 + b.looks - (a.asks * 3 + a.looks)).slice(0, SPOTS),
    ...events.filter((e) => distanceM(e.at, at) < s.reachM),
  ].map((x) => near(x.at));
  const f = factsOf(d.profile);
  const advice = advise(
    {
      at,
      rideNet: d.day.rides >= 2 ? d.day.net / d.day.rides : USUAL.net,
      rideMin: USUAL.minutes,
      costKm: f.costKm,
      home: d.profile.home ?? null,
    },
    near(at),
    spots,
    events,
    now,
    (a, b) => s.minutes(a, b),
  );
  const view = shown(advice, d);
  d.advice = { at: now, view };
  return view;
}
const shown = (a: Advice, d: Driver): AdviceView => ({
  move: a.move,
  gain: a.gain,
  best: { ...a.best, at: ll(a.best.at) },
  stay: { perHour: a.stay.perHour, waitMin: a.stay.waitMin, looks: a.stay.looks, asks: a.stay.asks, free: a.stay.free },
  others: a.others.map((o) => ({ ...o, at: ll(o.at) })),
  record: trackRecord(d.outcomes),
});

/** Le chauffeur suit un conseil : l'attente annoncée sera comparée à celle qu'il constate. */
export function followed(d: Driver, now: number): boolean {
  const best = d.advice?.view?.best;
  if (!best || !d.advice?.view?.move) return false;
  d.going = { name: best.name, at: { lon: best.at[0], lat: best.at[1] }, promised: best.waitMin, since: now, arrivedAt: null };
  return true;
}
/** Arrivée sur place, puis première demande reçue : le conseil est jugé. */
export function judge(d: Driver, now: number, asked: boolean): void {
  const h = d.going;
  if (!h || !d.at) return;
  if (!h.arrivedAt && distanceM(d.at, h.at) < 500) h.arrivedAt = now;
  if (!asked) return;
  // Une demande reçue en chemin vaut une attente nulle.
  const found = h.arrivedAt ? Math.round((now - h.arrivedAt) / 60_000) : 0;
  d.outcomes = [...d.outcomes, { at: now, name: h.name, promised: h.promised, found }].slice(-20);
  d.going = null;
}
