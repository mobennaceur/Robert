import type { Point } from '../domain/geo.ts';
import { PARAMS } from '../domain/params.ts';
import { price as fullPrice, sectorFloor, takeRate } from '../domain/pricing.ts';
import { tenths } from '../green/carbon.ts';
import { total } from '../rewards/rules.ts';
import { factsOf, forecast, leavesOf, pointsFor } from './escort.ts';
import { cellOf } from './grid.ts';
import type { DriverRequest, Proposal, RouteInfo, SortBy } from './protocol.ts';
import { type Client, type Driver, isLive, LIVE, remaining, type State } from './state.ts';

/** Prix, propositions et gain réel : les règles d'échange entre un client et des chauffeurs. */
const TAKE = takeRate('robert');
/** Net du chauffeur. Le prélèvement est plus faible sur sa propre clientèle et sur celle d'un confrère. */
export function netOf(price: number, client: Client | null, driverId: string): number {
  const by = client?.profile.origin?.byDriver;
  return Math.round(price * (1 - (by ? takeRate(by === driverId ? 'own' : 'peer') : TAKE)));
}
const toHalf = (cents: number) => Math.ceil(cents / 50) * 50;

export const fare = (route: RouteInfo, now: number) =>
  fullPrice({
    tariff: PARAMS.defaultTariff,
    distanceM: route.meters,
    durationS: route.seconds,
    pickupAt: new Date(now).toISOString(),
    takeRate: TAKE,
  }).total;

/** Prix d'un retour : la remise du chauffeur, sans descendre sous les minimums du secteur. */
const returnFare = (full: number, discount: number, route: RouteInfo) =>
  Math.min(full, toHalf(Math.max(full * (1 - discount), sectorFloor(route.meters, route.seconds, TAKE))));

/** Minutes à vide que la course ajoute au retour : approche, puis fin de retour, moins le retour seul. */
export const detourMin = (s: State, start: Point, ride: { from: Point; to: Point }, home: Point) =>
  s.minutes(start, ride.from) + s.minutes(ride.to, home) - s.minutes(start, home);

const free = (d: Driver) => d.state === 'free' || d.state === 'return';

/** Chauffeurs libres à moins de quinze minutes. */
export function near(s: State, from: Point, now: number): Driver[] {
  const out: Driver[] = [];
  for (const d of s.drivers.around(from, s.reachM))
    if (free(d) && isLive(d, now) && s.minutes(d.at as Point, from) <= LIVE.maxWaitMin) out.push(d);
  return out;
}

/** Ce que le critère choisi compare : la valeur affichée sur la ligne, sans pondération cachée. */
const RANK: Record<SortBy, (p: Proposal) => number> = {
  price: (p) => p.price,
  green: (p) => tenths(p.carbon.total),
  smooth: (p) => -(p.drive?.value ?? -1),
};
/** L'ordre se vérifie ligne à ligne. À égalité : le prix, un chauffeur déjà rencontré, puis l'attente. */
export const inOrder = (by: SortBy) => (a: Proposal, b: Proposal) =>
  RANK[by](a) - RANK[by](b) || a.price - b.price || Number(b.known) - Number(a.known) || a.waitMin - b.waitMin;

export function proposals(s: State, c: Client, now: number, max: number = LIVE.proposals): Proposal[] {
  const { search } = c;
  if (!search) return [];
  const { from, to, route, sponsor, refused, by } = search;
  const full = fare(route, now);
  const list: Proposal[] = [];
  for (const d of s.drivers.around(from, s.reachM)) {
    if (refused.has(d.id) || !isLive(d, now) || s.apart.has(`${c.id}|${d.id}`)) continue;
    const ride = d.rideId ? s.rides.get(d.rideId) : null;
    // Un chauffeur qui dépose quelqu'un bientôt peut déjà être proposé, s'il a ouvert son retour.
    const landing = !!ride && !!d.direction && (ride.state === 'onboard' || ride.state === 'door');
    if (!landing && !free(d)) continue;
    const start = ride && landing ? ride.to : (d.at as Point);
    const wait = (ride && landing ? remaining(ride) : 0) + s.minutes(start, from);
    if (wait > LIVE.maxWaitMin) continue;
    // Avec un retour ouvert, un chauffeur n'est proposé que si la course va dans son sens.
    if (d.direction && detourMin(s, start, { from, to }, d.direction.to) > d.direction.maxDetourMin) continue;
    const price = d.direction ? returnFare(full, d.direction.discount, route) : full;
    const known = s.met.has(`${c.id}|${d.id}`);
    const { plate: _, ...car } = d.profile.car;
    const facts = factsOf(d.profile);
    // Vingt-deux kilomètres à l'heure en ville : l'attente dit aussi la distance à vide jusqu'au client.
    const carbon = forecast(facts, route.meters, (s.minutes(start, from) / 60) * 22_000);
    list.push({
      driverId: d.id,
      name: d.profile.name,
      kind: d.direction ? 'return' : 'direct',
      price: Math.max(0, price - (sponsor?.amount ?? 0)),
      full,
      waitMin: Math.max(1, Math.round(wait)),
      toward: d.direction?.to.label ?? null,
      car,
      note: d.profile.note ?? null,
      known,
      carbon,
      drive: facts.score === null ? null : { value: facts.score, class: facts.class },
      points: total(pointsFor('client', facts, route.meters, !!d.direction)),
    });
  }
  const sorted = list.sort(inOrder(by));
  const top = sorted.slice(0, max);
  // Au moins une voiture qui vient exprès, s'il y en a une : le client garde le choix entre prix et délai.
  const direct = sorted.find((p) => p.kind === 'direct');
  if (by === 'price' && direct && max > 1 && top.length && !top.includes(direct)) top[top.length - 1] = direct;
  return top;
}

/** Personnes en recherche, à moins de quinze minutes, dont le trajet irait avec le retour ouvert d'un chauffeur. */
export function lookingAlong(s: State, d: Driver): number {
  const { at, direction } = d;
  if (!at || !direction) return 0;
  let n = 0;
  for (const { search } of s.seekers.around(at, s.reachM)) {
    if (!search || s.minutes(at, search.from) > LIVE.maxWaitMin) continue;
    if (detourMin(s, at, search, direction.to) <= direction.maxDetourMin) n++;
  }
  return n;
}

/**
 * Demandes qu'un chauffeur peut prendre, avec leur gain réel : net, trajets à vide, coût au kilomètre,
 * et ce que devient son revenu par heure. Le lieu exact du client n'y figure pas.
 */
export function requestsFor(s: State, d: Driver): DriverRequest[] {
  const { at } = d;
  if (!at) return [];
  const home = d.direction?.to ?? d.profile.home ?? null;
  const alone = home ? s.minutes(at, home) : 8;
  const hours = d.day.onlineS / 3600;
  const facts = factsOf(d.profile);
  const list: DriverRequest[] = [];
  for (const r of s.requests.values()) {
    const mine = r.driverId === d.id;
    if ((r.driverId && !mine) || d.passed.has(r.id) || s.apart.has(`${r.clientId}|${d.id}`)) continue;
    const approach = s.minutes(at, r.from);
    if (!mine && approach > LIVE.maxWaitMin) continue;
    const rideMin = r.route.seconds / 60;
    const tail = home ? s.minutes(r.to, home) : 8;
    const who = s.people.get(r.clientId);
    const net = netOf(r.price, who?.role === 'client' ? who : null, d.id);
    // Vingt kilomètres à l'heure en ville : le coût d'usage suit les minutes ajoutées, au prix du kilomètre de ce chauffeur.
    const cost = ((approach + rideMin + tail - alone) / 60) * 20 * facts.costKm;
    const meters = r.route.meters + (approach / 60) * 20_000;
    list.push({
      id: r.id,
      mine,
      kind: r.proposal?.kind ?? 'direct',
      name: who?.profile.name ?? 'Client',
      cell: cellOf(r.from),
      to: { ...r.to },
      line: r.shown,
      meters: Math.round(r.route.meters),
      price: r.price,
      net,
      approachMin: Math.max(1, Math.round(approach)),
      rideMin: Math.max(1, Math.round(rideMin)),
      extraMin: Math.round(approach + tail - alone),
      hourBefore: Math.round(d.day.net / Math.max(0.25, hours + alone / 60)),
      hourAfter: Math.round((d.day.net + net - cost) / Math.max(0.25, hours + (approach + rideMin + tail) / 60)),
      leaves: leavesOf(facts, { price: r.price, net, meters }),
      points: total(pointsFor('driver', facts, r.route.meters, r.proposal?.kind === 'return')),
      trust: (who?.role === 'client' && who.profile.trust) || null,
      expiresAt: r.expiresAt,
    });
  }
  return list.sort((a, b) => Number(b.mine) - Number(a.mine) || b.hourAfter - a.hourAfter).slice(0, 8);
}
