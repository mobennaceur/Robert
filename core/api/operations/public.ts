import { PARAMS } from '../../domain/params.ts';
import type { Row } from '../../store/schema.ts';
import { fail } from '../errors.ts';
import { cancelByClient } from '../flow.ts';
import { type Client, driverCard, fitFor, must, rideView } from '../lib.ts';
import { type Ctx, op } from '../op.ts';
import { s } from '../schema.ts';
import { createAccount, createClient, phoneField } from './account.ts';
import { book, checkDate, options } from './booking.ts';

/** Page publique d'un chauffeur : ce qu'un client doit connaître pour réserver, et rien d'autre. */
export async function publicDriver(ctx: Ctx, slug: string) {
  const [driver] = await ctx.tx.find('driver', { slug: slug.toLowerCase() }, { limit: 1 });
  if (!driver || !['verified', 'submitted'].includes(driver.status)) return fail('not_found');
  const { phone: _p, plate: _q, payLink: _l, ...card } = await driverCard(ctx, driver);
  return {
    ...card,
    bio: driver.bio,
    tariff: driver.tariff,
    open: driver.status === 'verified' && !driver.paused,
    relays: driver.relayIds.length as number,
    base: driver.base?.label ?? null,
    noticeMin: PARAMS.booking.minNoticeMin,
  };
}

const byToken = async (ctx: Ctx, token: string, lock = false) => {
  const [found] = await ctx.tx.find('ride', { token }, { limit: 1 });
  return found ? must(ctx, 'ride', found.id, lock) : fail('not_found');
};

/** Client d'une réservation sans compte. Un numéro déjà connu garde son origine, sans révéler qu'il est connu. */
async function guest(
  ctx: Ctx,
  i: { firstName: string; lastName: string; phone: string },
  driver: Row<'driver'> | undefined,
): Promise<Client> {
  for (const a of await ctx.tx.find('account', { phone: i.phone, status: 'active' })) {
    const c = await ctx.tx.get('client', a.id);
    if (c?.kind === 'guest') return c;
  }
  const known = (await ctx.tx.find('account', { phone: i.phone, status: 'active' }))[0];
  const original = known && (await ctx.tx.get('client', known.id));
  const id = await createAccount(ctx, { ...i, roles: ['client'] });
  await createClient(ctx, id, 'guest', {
    invitedBy: driver?.id ?? null,
    favoriteDriverId: driver?.id ?? null,
    originKind: original?.originKind ?? null,
    originDriverId: original?.originDriverId ?? null,
    originSince: original?.originSince ?? null,
  });
  return (await ctx.tx.get('client', id))!;
}

export const publicOps = {
  'public.driver': op({
    method: 'GET',
    path: '/v1/public/drivers/{slug}',
    role: 'public',
    tag: 'Page de réservation',
    summary: 'Page publique d’un chauffeur.',
    input: s.obj({ slug: s.text({ max: 80 }) }),
    run: (ctx, i) => publicDriver(ctx, i.slug),
  }),
  'public.available': op({
    method: 'GET',
    path: '/v1/public/quotes/{quoteId}/availability',
    role: 'public',
    tag: 'Page de réservation',
    summary: 'Indique si l’horaire tient dans l’agenda du chauffeur, sans détailler ses courses.',
    input: s.obj({ quoteId: s.text({ max: 40 }) }),
    run: async (ctx, i) => {
      const quote = await ctx.tx.get('quote', i.quoteId);
      const driver = quote?.driverId ? await ctx.tx.get('driver', quote.driverId) : undefined;
      if (!quote || !driver) return { free: false, relays: 0 };
      const fit = await fitFor(ctx, driver, quote);
      return { free: driver.status === 'verified' && !driver.paused && fit.ok, relays: driver.relayIds.length as number };
    },
  }),
  'public.book': op({
    method: 'POST',
    path: '/v1/public/rides',
    role: 'public',
    tag: 'Page de réservation',
    summary: 'Réserve sans créer de compte. La réponse contient le lien de suivi.',
    input: s.obj({
      quoteId: s.text({ max: 40 }),
      firstName: s.text({ max: 60, label: 'Prénom' }),
      lastName: s.text({ max: 60, label: 'Nom' }),
      phone: phoneField(),
      options: options(),
      payMethod: s.oneOf(['onboard', 'link']),
      relayAllowed: s.bool(),
    }),
    run: async (ctx, i) => {
      const quote = await ctx.tx.get('quote', i.quoteId);
      if (!quote) return fail('quote_expired');
      checkDate(ctx.now, quote.pickupAt, false);
      const driver = quote.driverId ? await ctx.tx.get('driver', quote.driverId) : undefined;
      const client = await guest(ctx, i, driver);
      const recent = await ctx.tx.find('ride', { clientId: client.id, status: { in: ['requested', 'unassigned'] } });
      if (recent.length >= 3)
        fail('rate_limited', {
          message: 'Trois demandes sont déjà en attente pour ce numéro. Attendez une réponse ou annulez l’une d’elles.',
        });
      const ride = await book(ctx, client, {
        quoteId: i.quoteId,
        options: i.options,
        passenger: { name: `${i.firstName} ${i.lastName}`, phone: i.phone },
        payMethod: i.payMethod,
        relayAllowed: i.relayAllowed,
      });
      return { token: ride.token, number: ride.number };
    },
  }),
  'public.ride': op({
    method: 'GET',
    path: '/v1/public/rides/{token}',
    role: 'public',
    tag: 'Page de réservation',
    summary: 'Suivi d’une course à partir de son lien secret.',
    input: s.obj({ token: s.text({ min: 20, max: 40 }) }),
    run: async (ctx, i) => rideView(ctx, await byToken(ctx, i.token), 'client'),
  }),
  'public.cancel': op({
    method: 'POST',
    path: '/v1/public/rides/{token}/cancel',
    role: 'public',
    tag: 'Page de réservation',
    summary: 'Annule une course à partir de son lien secret.',
    input: s.obj({ token: s.text({ min: 20, max: 40 }), reason: s.opt(s.text({ max: 200 })) }),
    run: async (ctx, i) => {
      const ride = await byToken(ctx, i.token, true);
      if (!['requested', 'confirmed', 'approaching', 'arrived', 'unassigned'].includes(ride.status)) fail('wrong_state');
      await cancelByClient(ctx, ride, i.reason ?? null);
      return rideView(ctx, await must(ctx, 'ride', ride.id), 'client');
    },
  }),
  'public.invoice': op({
    method: 'GET',
    path: '/v1/public/rides/{token}/invoice',
    role: 'public',
    tag: 'Page de réservation',
    summary: 'Facture d’une course à partir de son lien secret.',
    input: s.obj({ token: s.text({ min: 20, max: 40 }) }),
    run: async (ctx, i) => {
      const ride = await byToken(ctx, i.token);
      return (await ctx.tx.find('invoice', { rideId: ride.id }, { limit: 1 }))[0] ?? fail('not_found');
    },
  }),
  /**
   * Rattache à un compte les courses réservées auparavant sans compte. Le lien secret sert de preuve :
   * connaître un numéro de téléphone ne suffit pas.
   */
  'rides.claim': op({
    method: 'POST',
    path: '/v1/rides/claim',
    role: 'client',
    tag: 'Réservation',
    summary: 'Rattache au compte une course réservée sans compte, à partir de son lien secret.',
    input: s.obj({ token: s.text({ min: 20, max: 40 }) }),
    run: async (ctx, i) => {
      const ride = await byToken(ctx, i.token, true);
      const former = await must(ctx, 'client', ride.clientId, true);
      const mine = await must(ctx, 'client', ctx.me.id, true);
      if (former.id === mine.id) return { claimed: 0 };
      if (former.kind !== 'guest') fail('forbidden');
      const rides = await ctx.tx.find('ride', { clientId: former.id });
      for (const r of rides) await ctx.tx.update('ride', r.id, { clientId: mine.id });
      for (const k of await ctx.tx.find('kilometer', { clientId: former.id }))
        await ctx.tx.update('kilometer', k.id, { clientId: mine.id });
      if (!mine.originKind)
        await ctx.tx.update('client', mine.id, {
          originKind: former.originKind,
          originDriverId: former.originDriverId,
          originSince: former.originSince,
          invitedBy: mine.invitedBy ?? former.invitedBy,
          favoriteDriverId: mine.favoriteDriverId ?? former.favoriteDriverId,
        });
      return { claimed: rides.length };
    },
  }),
};
