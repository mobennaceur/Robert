import { distanceM } from '../../domain/geo.ts';
import { balance, fundCovers, level, missions, voucherKm } from '../../domain/loyalty.ts';
import { PARAMS } from '../../domain/params.ts';
import { addMonths, local } from '../../domain/time.ts';
import type { Row } from '../../store/schema.ts';
import { fail } from '../errors.ts';
import { must, myClient } from '../lib.ts';
import { type Ctx, op } from '../op.ts';
import { s } from '../schema.ts';
import { yearKm } from './booking.ts';

export const FLAGS = { loyalty: true, offers: true, sights: true } as const;
export type Flag = keyof typeof FLAGS;

/** Fonctions que le pilotage peut éteindre sans nouvelle version. */
export async function flags(ctx: Ctx): Promise<Record<Flag, boolean>> {
  const row = await ctx.tx.get('setting', 'flags');
  return { ...FLAGS, ...(row?.value ?? {}) };
}

export const fundTotals = async (ctx: Ctx) => {
  const lines = await ctx.tx.find('fund', {});
  const active = await ctx.tx.find('voucher', { status: 'active', expiresAt: { gt: ctx.now } });
  return {
    total: lines.reduce((t, l) => t + l.amount, 0),
    fed: lines.filter((l) => l.amount > 0).reduce((t, l) => t + l.amount, 0),
    spent: -lines.filter((l) => l.amount < 0).reduce((t, l) => t + l.amount, 0),
    promised: active.reduce((t, v) => t + v.cap, 0),
  };
};

const offerView = (p: Row<'partner'>, away: number, offer?: Row<'offer'>) => ({
  id: p.id,
  name: p.name,
  category: p.category,
  address: p.address,
  lat: p.lat,
  lon: p.lon,
  kind: p.kind,
  text: p.text,
  contribution: p.contribution,
  minimum: p.minimum,
  fictional: p.fictional,
  away: Math.round(away),
  code: offer?.code ?? null,
  status: offer?.status ?? null,
});

export const advantageOps = {
  loyalty: op({
    method: 'GET',
    path: '/v1/loyalty',
    role: 'client',
    tag: 'Avantages',
    summary: 'Kilomètres, niveau, missions du mois, bons et CO2 évité.',
    input: s.obj({}),
    run: async (ctx) => {
      const client = await myClient(ctx);
      const entries = await ctx.tx.find('kilometer', { clientId: client.id }, { order: [['at', 'desc']] });
      const rides = await ctx.tx.find('ride', { clientId: client.id, status: 'completed' });
      const vouchers = await ctx.tx.find('voucher', { clientId: client.id }, { order: [['createdAt', 'desc']], limit: 20 });
      const fund = await fundTotals(ctx);
      const km = balance(entries, ctx.now);
      const overYear = await yearKm(ctx, client.id);
      const soon = entries
        .filter((e) => e.km > 0 && e.expiresAt > ctx.now)
        .sort((a, b) => a.expiresAt.localeCompare(b.expiresAt))[0];
      return {
        enabled: (await flags(ctx)).loyalty && client.kind !== 'company',
        km,
        overYear,
        level: level(overYear),
        nextExpiry: soon?.expiresAt ?? null,
        missions: missions(
          rides.map((r) => ({ pickupAt: r.pickupAt, bookedAt: r.createdAt, energy: r.energy ?? '' })),
          local(ctx.now).month,
        ),
        services: (Object.keys(PARAMS.loyalty.vouchers) as (keyof typeof PARAMS.loyalty.vouchers)[]).map((kind) => {
          const v = PARAMS.loyalty.vouchers[kind];
          const cost = voucherKm(kind, overYear);
          return {
            kind,
            km: cost,
            cap: v.cap,
            months: v.months,
            reachable: km >= cost,
            covered: fundCovers(fund.total, fund.promised, v.cap),
          };
        }),
        vouchers: vouchers.map((v) => ({
          id: v.id,
          kind: v.kind,
          cap: v.cap,
          expiresAt: v.expiresAt,
          status: v.status === 'active' && v.expiresAt <= ctx.now ? 'expired' : v.status,
          cost: v.cost,
        })),
        history: entries.slice(0, 30).map((e) => ({ id: e.id, kind: e.kind, km: e.km, at: e.at })),
        co2: {
          grams: rides.reduce((t, r) => t + r.co2G, 0),
          distanceM: rides.reduce((t, r) => t + r.distanceM, 0),
          electric: rides.filter((r) => r.energy === 'electric').length,
          rides: rides.length,
        },
        fund,
      };
    },
  }),
  'vouchers.create': op({
    method: 'POST',
    path: '/v1/vouchers',
    role: 'client',
    tag: 'Avantages',
    summary: 'Échange des kilomètres contre un bon, si la cagnotte commune peut le payer.',
    input: s.obj({ kind: s.oneOf(['waiting', 'cancellation']) }),
    run: async (ctx, i) => {
      if (!(await flags(ctx)).loyalty) fail('forbidden');
      const client = await myClient(ctx, true);
      const rule = PARAMS.loyalty.vouchers[i.kind];
      const entries = await ctx.tx.find('kilometer', { clientId: client.id });
      const cost = voucherKm(i.kind, await yearKm(ctx, client.id));
      if (balance(entries, ctx.now) < cost) fail('not_enough_km');
      const fund = await fundTotals(ctx);
      if (!fundCovers(fund.total, fund.promised, rule.cap)) fail('fund_empty');
      const id = ctx.id();
      const expiresAt = addMonths(ctx.now, rule.months);
      await ctx.tx.insert('voucher', {
        id,
        clientId: client.id,
        kind: i.kind,
        cap: rule.cap,
        status: 'active',
        rideId: null,
        cost: 0,
        createdAt: ctx.now,
        expiresAt,
      });
      await ctx.tx.insert('kilometer', {
        id: ctx.id(),
        clientId: client.id,
        rideId: null,
        kind: 'voucher',
        km: -cost,
        at: ctx.now,
        expiresAt,
      });
      return { id };
    },
  }),
  'offers.forRide': op({
    method: 'GET',
    path: '/v1/rides/{id}/offers',
    role: 'client',
    tag: 'Avantages',
    summary: 'Avantages des commerces proches de la destination, si le client a donné son accord.',
    input: s.obj({ id: s.text({ max: 40 }) }),
    run: async (ctx, i) => {
      const ride = await must(ctx, 'ride', i.id);
      if (ride.clientId !== ctx.me.id) fail('not_found');
      const client = await myClient(ctx);
      if (!(await flags(ctx)).offers) return { allowed: false, enabled: false, offers: [] };
      if (!client.consents.offers) return { allowed: false, enabled: true, offers: [] };
      const taken = await ctx.tx.find('offer', { rideId: ride.id });
      const partners = await ctx.tx.find('partner', { active: true });
      const near = partners
        .map((p) => ({ p, away: distanceM(p, ride.to) }))
        .filter((x) => x.away <= PARAMS.partners.radiusM)
        .sort((a, b) => a.away - b.away)
        .slice(0, 12);
      return {
        allowed: true,
        enabled: true,
        offers: near.map(({ p, away }) =>
          offerView(
            p,
            away,
            taken.find((t) => t.partnerId === p.id),
          ),
        ),
      };
    },
  }),
  'offers.take': op({
    method: 'POST',
    path: '/v1/rides/{id}/offers',
    role: 'client',
    tag: 'Avantages',
    summary: 'Demande le code à présenter au commerce.',
    input: s.obj({ id: s.text({ max: 40 }), partnerId: s.text({ max: 40 }) }),
    run: async (ctx, i) => {
      const ride = await must(ctx, 'ride', i.id);
      const partner = await must(ctx, 'partner', i.partnerId);
      if (ride.clientId !== ctx.me.id || !partner.active) fail('not_found');
      const [old] = await ctx.tx.find('offer', { rideId: ride.id, partnerId: partner.id }, { limit: 1 });
      if (old) return { code: old.code, status: old.status };
      const used = new Set((await ctx.tx.find('offer', { partnerId: partner.id })).map((o) => o.code));
      let code = '';
      do code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, '0');
      while (used.has(code));
      await ctx.tx.insert('offer', {
        id: ctx.id(),
        partnerId: partner.id,
        rideId: ride.id,
        clientId: ctx.me.id,
        code,
        status: 'given',
        contribution: partner.contribution,
        createdAt: ctx.now,
        usedAt: null,
      });
      return { code, status: 'given' };
    },
  }),
  'partner.public': op({
    method: 'GET',
    path: '/v1/public/partners/{id}',
    role: 'public',
    tag: 'Commerces',
    summary: 'Nom du commerce et avantage proposé, pour sa page de validation.',
    input: s.obj({ id: s.text({ max: 40 }) }),
    run: async (ctx, i) => {
      const p = await must(ctx, 'partner', i.id);
      return { id: p.id, name: p.name, text: p.text, minimum: p.minimum, contribution: p.contribution, active: p.active };
    },
  }),
  'partner.validate': op({
    method: 'POST',
    path: '/v1/public/partners/{id}/validate',
    role: 'public',
    tag: 'Commerces',
    summary:
      'Le commerce constate la visite avec son code personnel et déduit lui-même l’avantage de l’addition. Le chauffeur reçoit la moitié des frais de visite.',
    input: s.obj({ id: s.text({ max: 40 }), pin: s.text({ min: 6, max: 12 }), code: s.text({ pattern: /^\d{6}$/ }) }),
    run: async (ctx, i) => {
      const partner = await must(ctx, 'partner', i.id);
      const [offer] = await ctx.tx.find('offer', { partnerId: partner.id, code: i.code }, { limit: 1 });
      if (partner.pin !== i.pin || !offer || offer.status !== 'given') return fail('bad_code');
      await ctx.tx.update('offer', offer.id, { status: 'used', usedAt: ctx.now });
      const ride = await must(ctx, 'ride', offer.rideId, true);
      const share = Math.round(PARAMS.partners.visitFee * PARAMS.partners.driverShare);
      if (ride.driverId && !ride.remote)
        await ctx.tx.insert('ledger', {
          id: ctx.id(),
          driverId: ride.driverId,
          rideId: ride.id,
          kind: 'visit',
          amount: share,
          month: local(ctx.now).month,
          at: ctx.now,
        });
      return { valid: true, text: partner.text, contribution: offer.contribution, minimum: partner.minimum };
    },
  }),
};
