import { type Address, distanceM, inFrance, pointAt } from '../../domain/geo.ts';
import { PARAMS } from '../../domain/params.ts';
import { price, takeRate } from '../../domain/pricing.ts';
import { DAY, iso, local, MIN, minutesBetween, ms, traffic } from '../../domain/time.ts';
import type { Row } from '../../store/schema.ts';
import { fail } from '../errors.ts';
import { cancelByClient, propose } from '../flow.ts';
import {
  BRIEF,
  brief,
  type Client,
  inTurn,
  must,
  myClient,
  notifyOperators,
  onMap,
  originOf,
  type Ride,
  rideNumber,
  rideView,
} from '../lib.ts';
import { type Ctx, op } from '../op.ts';
import { s } from '../schema.ts';
import { phoneField } from './account.ts';

export const address = () => s.obj({ label: s.text({ max: 200 }), lat: s.num(-90, 90), lon: s.num(-180, 180) });
export const options = () =>
  s.obj({
    passengers: s.int(1, 8, 'Passagers'),
    bags: s.int(0, 10, 'Bagages'),
    electric: s.bool(),
    note: s.opt(s.text({ max: 300, lines: true, label: 'Note' })),
    forOther: s.opt(s.bool()),
    childSeat: s.opt(s.bool()),
    train: s.opt(s.text({ max: 40, label: 'Train ou vol' })),
  });

const QUOTE_MIN = 20;

/** Vérifie l'heure demandée au regard du préavis et de la période ouverte. */
export function checkDate(now: string, pickupAt: string, loyal: boolean, notice: number = PARAMS.booking.minNoticeMin) {
  // Une minute de tolérance : le temps passé à remplir le formulaire ne doit pas faire échouer la réservation.
  if (minutesBetween(now, pickupAt) < notice - 1) fail('too_soon', { field: 'pickupAt' });
  const days = loyal ? PARAMS.booking.maxDaysAheadLoyal : PARAMS.booking.maxDaysAhead;
  if (ms(pickupAt) - ms(now) > days * DAY) fail('too_far', { field: 'pickupAt' });
}

export const yearKm = async (ctx: Ctx, clientId: string) =>
  (await ctx.tx.find('kilometer', { clientId, at: { gte: iso(ms(ctx.now) - 365 * DAY) } })).reduce(
    (sum, k) => sum + Math.max(0, k.km),
    0,
  );

/** Crée la course à partir d'un prix annoncé, fixe l'origine du client et lance la recherche. */
export async function book(
  ctx: Ctx,
  client: Client,
  input: {
    quoteId: string;
    options: Ride['options'];
    passenger: { name: string; phone: string | null };
    payMethod: string;
    relayAllowed: boolean;
  },
): Promise<Ride> {
  const quote = (await ctx.tx.get('quote', input.quoteId, { lock: true })) as Row<'quote'>;
  if (!quote || quote.expiresAt <= ctx.now) fail('quote_expired');
  const driver = quote.driverId ? await ctx.tx.get('driver', quote.driverId) : undefined;
  if (!client.originKind) {
    const invitedBy = client.invitedBy && (await ctx.tx.get('driver', client.invitedBy)) ? client.invitedBy : null;
    const origin = { originKind: invitedBy ? 'driver' : 'robert', originDriverId: invitedBy, originSince: ctx.now };
    await ctx.tx.update('client', client.id, { ...origin, favoriteDriverId: client.favoriteDriverId ?? quote.driverId });
    Object.assign(client, origin);
  }
  const id = ctx.id();
  const ride: Ride = {
    id,
    number: rideNumber(ctx.now, id),
    token: ctx.id(),
    clientId: client.id,
    passenger: input.passenger,
    from: quote.from,
    to: quote.to,
    pickupAt: quote.pickupAt,
    distanceM: quote.distanceM,
    durationS: quote.durationS,
    line: quote.line,
    estimated: quote.estimated,
    options: input.options,
    price: quote.price,
    detail: quote.detail,
    tariff: driver?.tariff ?? PARAMS.defaultTariff,
    company: client.kind === 'company',
    originKind: originOf(client, quote.driverId),
    originDriverId: client.originDriverId,
    chosenDriverId: quote.driverId,
    relayAllowed: input.relayAllowed,
    relayAsked: false,
    driverId: null,
    driverCard: null,
    status: 'requested',
    times: { requested: ctx.now },
    reason: null,
    cancelFee: 0,
    payMethod: input.payMethod,
    paid: false,
    waitedMin: 0,
    waitingFee: 0,
    fundCredit: 0,
    split: null,
    energy: null,
    co2G: 0,
    remote: driver?.remote ?? false,
    createdAt: ctx.now,
  };
  await ctx.tx.insert('ride', ride);
  await ctx.tx.remove('quote', quote.id);
  await propose(ctx, ride);
  return ride;
}

/** Calcule un prix ferme, avec le tarif du chauffeur demandé ou la grille proposée par ROBERT. */
export const quoteInput = () =>
  s.obj({
    from: address(),
    to: address(),
    pickupAt: s.when(),
    driverId: s.opt(s.text({ max: 40 })),
    driverSlug: s.opt(s.text({ max: 80 })),
  });

export async function prepareQuote(
  { ports, now }: { ports: Ctx['ports']; now: string },
  i: { from: Address; to: Address; pickupAt: string },
) {
  if (!inFrance(i.from) || !inFrance(i.to)) fail('outside');
  if (distanceM(i.from, i.to) < 150) fail('same_place');
  if (i.pickupAt <= now) fail('too_soon', { field: 'pickupAt' });
  const route = await ports.geo.route(i.from, i.to);
  const level = traffic(i.pickupAt);
  return level === 'free' ? route : { ...route, durationS: Math.round(route.durationS * PARAMS.traffic[level]) };
}

export async function makeQuote(
  ctx: Ctx,
  i: { from: Address; to: Address; pickupAt: string; driverId?: string; driverSlug?: string },
  route: Awaited<ReturnType<typeof prepareQuote>>,
) {
  const client = ctx.actor ? await ctx.tx.get('client', ctx.actor.id) : undefined;
  const [bySlug] = i.driverSlug ? await ctx.tx.find('driver', { slug: i.driverSlug }, { limit: 1 }) : [];
  const driver = bySlug ?? (i.driverId ? await ctx.tx.get('driver', i.driverId) : undefined);
  if ((i.driverId || i.driverSlug) && !driver) fail('not_found');
  const origin = client?.originKind
    ? originOf(client, driver?.id ?? null)
    : driver && (!client || client.invitedBy === driver.id)
      ? 'own'
      : 'robert';
  const detail = price({
    tariff: driver?.tariff ?? PARAMS.defaultTariff,
    distanceM: route.distanceM,
    durationS: route.durationS,
    pickupAt: i.pickupAt,
    takeRate: takeRate(origin),
  });
  const quote: Row<'quote'> = {
    id: ctx.id(),
    from: i.from,
    to: i.to,
    pickupAt: i.pickupAt,
    distanceM: route.distanceM,
    durationS: route.durationS,
    line: route.line,
    estimated: route.estimated,
    driverId: driver?.id ?? null,
    price: detail.total,
    detail,
    expiresAt: iso(ms(ctx.now) + QUOTE_MIN * MIN),
  };
  await ctx.tx.insert('quote', quote);
  // Le client voit ce que son chauffeur touche : la transparence fait partie du service.
  return {
    ...quote,
    origin,
    driverNet: detail.total - Math.round(detail.total * takeRate(origin)),
    driver: driver?.displayName ?? null,
  };
}

const mine = async (ctx: Ctx, id: string, lock = false) => {
  const ride = await must(ctx, 'ride', id, lock);
  if (ride.clientId === ctx.me.id) return { ride, viewer: 'client' as const };
  if (ride.driverId === ctx.me.id) return { ride, viewer: 'driver' as const };
  // Une demande reçue par lien reste sur le téléphone du chauffeur : il y prend la réponse à renvoyer, même après un refus.
  if (ride.remote && ride.chosenDriverId === ctx.me.id) return { ride, viewer: 'driver' as const };
  const asked = await ctx.tx.find('proposal', { rideId: id, driverId: ctx.me.id, answer: 'pending' }, { limit: 1 });
  if (asked[0]) return { ride, viewer: 'driver' as const };
  if (ctx.me.roles.includes('operator')) return { ride, viewer: 'operator' as const };
  return fail('not_found');
};

export { mine as rideFor };

export const bookingOps = {
  'geo.search': op({
    method: 'GET',
    path: '/v1/geo/search',
    role: 'public',
    tag: 'Adresses',
    summary: 'Recherche une adresse en France. Le fournisseur se change dans la configuration du serveur.',
    input: s.obj({ text: s.text({ min: 3, max: 200 }), lat: s.opt(s.num(-90, 90)), lon: s.opt(s.num(-180, 180)) }),
    before: ({ ports }, i) =>
      ports.geo.search(i.text, i.lat !== undefined && i.lon !== undefined ? { lat: i.lat, lon: i.lon } : undefined),
    run: async (_ctx, _i, found) => found,
  }),
  'geo.reverse': op({
    method: 'GET',
    path: '/v1/geo/reverse',
    role: 'public',
    tag: 'Adresses',
    summary: 'Adresse la plus proche d’une position.',
    input: s.obj({ lat: s.num(-90, 90), lon: s.num(-180, 180) }),
    before: ({ ports }, i) => ports.geo.reverse(i),
    run: async (_ctx, _i, found) => ({ address: found }),
  }),
  'quotes.create': op({
    method: 'POST',
    path: '/v1/quotes',
    role: 'public',
    tag: 'Réservation',
    summary: 'Prix ferme d’un trajet, valable 20 minutes.',
    mode: 'light',
    input: quoteInput(),
    before: prepareQuote,
    run: makeQuote,
  }),
  'rides.create': op({
    method: 'POST',
    path: '/v1/rides',
    role: 'client',
    tag: 'Réservation',
    summary: 'Réserve au prix annoncé. La demande part au chauffeur choisi, puis à ses confrères.',
    // Le client et le prix sont verrouillés ; l'agenda du chauffeur n'est engagé qu'à son acceptation, elle en mode strict.
    mode: 'light',
    input: s.obj({
      quoteId: s.text({ max: 40 }),
      options: options(),
      passengerName: s.opt(s.text({ max: 120, label: 'Passager' })),
      passengerPhone: s.opt(phoneField()),
      payMethod: s.oneOf(['onboard', 'link', 'invoice']),
      relayAllowed: s.bool(),
    }),
    run: async (ctx, i) => {
      const client = await myClient(ctx, true);
      if (client.kind === 'company' && client.companyStatus !== 'accepted')
        fail('forbidden', { message: 'Votre compte entreprise est en cours de validation.' });
      const quote = await ctx.tx.get('quote', i.quoteId);
      if (!quote) fail('quote_expired');
      checkDate(ctx.now, quote!.pickupAt, (await yearKm(ctx, client.id)) >= PARAMS.loyalty.levels[1].from);
      const own = client.company ?? `${ctx.me.firstName} ${ctx.me.lastName}`;
      const ride = await book(ctx, client, {
        quoteId: i.quoteId,
        options: i.options,
        passenger: { name: i.passengerName ?? own, phone: i.passengerPhone ?? ctx.me.phone },
        payMethod: client.kind === 'company' ? 'invoice' : i.payMethod,
        relayAllowed: i.relayAllowed,
      });
      if (i.relayAllowed && !client.relayApproved) await ctx.tx.update('client', client.id, { relayApproved: true });
      return rideView(ctx, await must(ctx, 'ride', ride.id), 'client');
    },
  }),
  'rides.list': op({
    method: 'GET',
    path: '/v1/rides',
    role: 'client',
    tag: 'Réservation',
    summary: 'Trajets du client, à venir puis passés.',
    input: s.obj({}),
    run: async (ctx) => {
      const rides = await ctx.tx.find(
        'ride',
        { clientId: ctx.me.id },
        { order: [['pickupAt', 'desc']], limit: 200, only: BRIEF },
      );
      return inTurn(rides, (r) => rideView(ctx, brief(r), 'client'));
    },
  }),
  'rides.statement': op({
    method: 'GET',
    path: '/v1/statements/{month}',
    role: 'client',
    tag: 'Réservation',
    summary:
      'Relevé d’un mois : courses terminées, numéro de facture, montant dû et chauffeur à régler. Prévu pour les entreprises.',
    input: s.obj({ month: s.text({ pattern: /^\d{4}-\d{2}$/ }) }),
    run: async (ctx, i) => {
      const first = ms(`${i.month}-01T00:00:00Z`);
      const rides = await ctx.tx.find(
        'ride',
        { clientId: ctx.me.id, status: 'completed', pickupAt: { gte: iso(first - DAY), lte: iso(first + 32 * DAY) } },
        { order: [['pickupAt', 'asc']], only: BRIEF },
      );
      const lines = await inTurn(
        rides.filter((r) => local(r.pickupAt).month === i.month),
        async (r) => {
          const [invoice] = await ctx.tx.find('invoice', { rideId: r.id }, { limit: 1 });
          return {
            rideId: r.id,
            pickupAt: r.pickupAt,
            passenger: r.passenger.name as string,
            from: r.from.label as string,
            to: r.to.label as string,
            seller: (invoice?.seller.name as string | undefined) ?? '',
            siren: (invoice?.seller.siren as string | undefined) ?? '',
            invoice: invoice?.number ?? '',
            amount: r.price + r.waitingFee - r.fundCredit,
            paid: r.paid,
          };
        },
      );
      return {
        month: i.month,
        lines,
        total: lines.reduce((t, l) => t + l.amount, 0),
        due: lines.reduce((t, l) => t + (l.paid ? 0 : l.amount), 0),
      };
    },
  }),
  'rides.get': op({
    method: 'GET',
    path: '/v1/rides/{id}',
    role: 'user',
    tag: 'Réservation',
    summary: 'Détail d’une course, pour son client, son chauffeur ou le pilotage.',
    input: s.obj({ id: s.text({ max: 40 }) }),
    run: async (ctx, i) => {
      const { ride, viewer } = await mine(ctx, i.id);
      return rideView(ctx, ride, viewer);
    },
  }),
  'rides.cancel': op({
    method: 'POST',
    path: '/v1/rides/{id}/cancel',
    role: 'client',
    tag: 'Réservation',
    summary: 'Annule une course. Gratuit jusqu’à 4 heures avant le départ, ou dans les 15 minutes qui suivent la réservation.',
    input: s.obj({ id: s.text({ max: 40 }), reason: s.opt(s.text({ max: 200 })) }),
    run: async (ctx, i) => {
      const { ride, viewer } = await mine(ctx, i.id, true);
      if (viewer !== 'client') fail('forbidden');
      onMap(ride);
      if (!['requested', 'confirmed', 'approaching', 'arrived', 'unassigned'].includes(ride.status)) fail('wrong_state');
      await cancelByClient(ctx, ride, i.reason ?? null);
      return rideView(ctx, await must(ctx, 'ride', i.id), 'client');
    },
  }),
  'rides.report': op({
    method: 'POST',
    path: '/v1/rides/{id}/report',
    role: 'user',
    tag: 'Réservation',
    summary: 'Signale un problème. Le pilotage répond dans l’application.',
    input: s.obj({ id: s.text({ max: 40 }), subject: s.text({ max: 80 }), message: s.text({ max: 1_000, lines: true }) }),
    run: async (ctx, i) => {
      await mine(ctx, i.id);
      const id = ctx.id();
      await ctx.tx.insert('ticket', {
        id,
        rideId: i.id,
        accountId: ctx.me.id,
        subject: i.subject,
        message: i.message,
        status: 'open',
        answer: null,
        at: ctx.now,
      });
      await notifyOperators(ctx, 'ticket', { subject: i.subject }, i.id);
      return { id };
    },
  }),
  'rides.sights': op({
    method: 'GET',
    path: '/v1/rides/{id}/sights',
    role: 'client',
    tag: 'Réservation',
    summary: 'Lieux à voir le long du trajet, à la demande et avec l’accord du client.',
    input: s.obj({ id: s.text({ max: 40 }) }),
    before: async ({ ports, actor, read }, i) => {
      const [ride, client] = await read(async (tx) => [await tx.get('ride', i.id), await tx.get('client', actor!.id)] as const);
      if (!ride || ride.clientId !== actor!.id) return fail('not_found');
      if (!client?.consents.sights) return { allowed: false, sights: [] };
      const points = [0.15, 0.35, 0.55, 0.75, 1].map((f) => pointAt(ride.line, f));
      return { allowed: true, sights: await ports.sights.around(points, 700) };
    },
    run: async (_ctx, _i, found) => found,
  }),
  'suggestions.list': op({
    method: 'GET',
    path: '/v1/suggestions',
    role: 'client',
    tag: 'Réservation',
    summary: 'Trajets habituels, déduits de l’historique du client et calculés sans service externe.',
    input: s.obj({}),
    run: async (ctx) => {
      const rides = await ctx.tx.find(
        'ride',
        { clientId: ctx.me.id, status: 'completed' },
        { order: [['pickupAt', 'desc']], limit: 60 },
      );
      const groups = new Map<string, { from: Address; to: Address; count: number; last: string; hour: string }>();
      for (const r of rides) {
        const key = [r.from, r.to].map((p: Address) => `${p.lat.toFixed(3)},${p.lon.toFixed(3)}`).join('>');
        const g = groups.get(key);
        if (g) g.count++;
        else groups.set(key, { from: r.from, to: r.to, count: 1, last: r.pickupAt, hour: r.pickupAt });
      }
      return [...groups.values()].sort((a, b) => b.count - a.count || b.last.localeCompare(a.last)).slice(0, 3);
    },
  }),
};
