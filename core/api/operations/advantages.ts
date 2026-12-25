import { distanceM } from '../../domain/geo.ts';
import { PARAMS } from '../../domain/params.ts';
import { DAY, iso, local, ms } from '../../domain/time.ts';
import { digits } from '../../ports.ts';
import { outstanding } from '../../rewards/cost.ts';
import type { Side } from '../../rewards/rules.ts';
import type { Row } from '../../store/schema.ts';
import { fail } from '../errors.ts';
import { must, myClient } from '../lib.ts';
import { type Ctx, op } from '../op.ts';
import { s } from '../schema.ts';

export const FLAGS = { loyalty: true, offers: true, sights: true } as const;
export type Flag = keyof typeof FLAGS;

/** Fonctions que le pilotage peut éteindre sans nouvelle version. */
export async function flags(ctx: Ctx): Promise<Record<Flag, boolean>> {
  const row = await ctx.tx.get('setting', 'flags');
  return { ...FLAGS, ...(row?.value ?? {}) };
}

export const fundTotals = async (ctx: Ctx) => {
  const fed = await ctx.tx.sum('fund', 'amount', { amount: { gt: 0 } });
  const spent = 0 - (await ctx.tx.sum('fund', 'amount', { amount: { lt: 0 } }));
  const promised = await ctx.tx.sum('voucher', 'cap', { status: 'active', expiresAt: { gt: ctx.now } });
  return { total: fed - spent, fed, spent, promised };
};

/**
 * Points encore utilisables et ce qu'ils coûteraient, pour régler la part versée à la cagnotte ou le catalogue.
 * Un échange consomme d'abord les points les plus vieux, dont une partie a pu expirer depuis : ceux-là ne se retranchent pas.
 * Le résultat est un plafond, exact tant qu'aucun point n'a expiré.
 */
export async function circulating(ctx: Ctx) {
  const yearAgo = iso(ms(ctx.now) - 365 * DAY);
  const of = async (side: Side) => {
    const usable = await ctx.tx.sum('point', 'points', { side, points: { gt: 0 }, expiresAt: { gt: ctx.now } });
    const expired = await ctx.tx.sum('point', 'points', { side, points: { gt: 0 }, expiresAt: { gt: yearAgo, lte: ctx.now } });
    const spent = 0 - (await ctx.tx.sum('point', 'points', { side, points: { lt: 0 }, at: { gt: yearAgo } }));
    return usable - Math.max(0, spent - expired);
  };
  const points = { client: await of('client'), driver: await of('driver') };
  return { ...points, ...outstanding(points) };
}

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
      do code = digits(6);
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
