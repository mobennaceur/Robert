import type { Address } from '../domain/geo.ts';
import { CONSENTS, PREFERENCES } from '../domain/params.ts';
import { defaultWeekly } from '../domain/schedule.ts';
import type { DriverCard } from './lib.ts';
import type { Ctx } from './op.ts';

/** Il reste la commune et un point au kilomètre près : assez pour les comptes, trop peu pour retrouver un domicile. */
const blur = (a: Address): Address => ({
  label: a.label.match(/\d{5} .+$/)?.[0] ?? 'Adresse effacée',
  lat: Math.round(a.lat * 100) / 100,
  lon: Math.round(a.lon * 100) / 100,
});

/**
 * Efface une personne. Les factures gardent les mentions que la loi impose pendant dix ans ; tout le reste perd ce qui permet
 * de la reconnaître. Les courses restent, sans nom, pour les comptes du chauffeur et les mesures du service.
 */
export async function forget(ctx: Ctx, id: string) {
  const { tx } = ctx;
  for (const t of ['session', 'notice', 'push'] as const)
    for (const r of await tx.find(t, { accountId: id }, { only: ['id'] })) await tx.remove(t, r.id);
  for (const t of await tx.find('ticket', { accountId: id }, { only: ['id'] }))
    await tx.update('ticket', t.id, { message: 'Message effacé avec le compte.', answer: null });
  await tx.update('account', id, {
    firstName: 'Compte',
    lastName: 'supprimé',
    email: null,
    phone: null,
    passwordHash: null,
    status: 'deleted',
    roles: [],
  });
  for (const n of await tx.find('notice', { kind: { in: ['submitted', 'company'] } }, { only: ['id', 'data'] }))
    if (n.data.about === id) await tx.remove('notice', n.id);
  if (await tx.get('client', id)) await forgetClient(ctx, id);
  if (await tx.get('driver', id)) await forgetDriver(ctx, id);
}

/** Les avis reçus par l'autre personne nomment la course, l'adresse ou le chauffeur : ils partent aussi. */
async function forgetNotices(ctx: Ctx, rides: { id: string }[]) {
  if (!rides.length) return;
  for (const n of await ctx.tx.find('notice', { rideId: { in: rides.map((r) => r.id) } }, { only: ['id'] }))
    await ctx.tx.remove('notice', n.id);
}

async function forgetClient(ctx: Ctx, id: string) {
  const { tx } = ctx;
  for (const t of ['place', 'kilometer', 'voucher'] as const)
    for (const r of await tx.find(t, { clientId: id }, { only: ['id'] })) await tx.remove(t, r.id);
  await tx.update('client', id, {
    company: null,
    siren: null,
    preferences: PREFERENCES,
    consents: CONSENTS,
    favoriteDriverId: null,
    invitedBy: null,
    relayApproved: false,
  });
  const rides = await tx.find('ride', { clientId: id }, { only: ['id', 'from', 'to', 'options'] });
  await forgetNotices(ctx, rides);
  for (const r of rides) {
    const { passengers, bags, electric } = r.options;
    await tx.update('ride', r.id, {
      passenger: { name: 'Client supprimé', phone: null },
      from: blur(r.from),
      to: blur(r.to),
      line: [],
      options: { passengers, bags, electric },
      reason: null,
      // Le lien de suivi envoyé à un proche ne mène plus nulle part.
      token: ctx.id(),
    });
  }
}

async function forgetDriver(ctx: Ctx, id: string) {
  const { tx } = ctx;
  for (const d of await tx.find('document', { driverId: id }, { only: ['id'] })) {
    await tx.remove('scan', d.id);
    await tx.remove('document', d.id);
  }
  for (const v of await tx.find('vehicle', { driverId: id }, { only: ['id'] })) await tx.remove('vehicle', v.id);
  const name = 'Chauffeur parti';
  await tx.update('driver', id, {
    slug: ctx.id(),
    displayName: name,
    legalName: '',
    siren: '',
    vtcCard: '',
    registryNumber: '',
    address: '',
    base: null,
    status: 'closed',
    statusReason: null,
    bio: '',
    payLink: null,
    acceptsNetwork: false,
    weekly: defaultWeekly(),
    exceptions: {},
    relayIds: [],
    position: null,
    usualHourly: null,
    commitment: null,
  });
  const rides = await tx.find('ride', { driverId: id }, { only: ['id', 'driverCard'] });
  await forgetNotices(ctx, rides);
  for (const r of rides) {
    const card = r.driverCard as DriverCard | null;
    if (card)
      await tx.update('ride', r.id, {
        driverCard: {
          ...card,
          slug: '',
          name,
          phone: null,
          plate: '',
          registryNumber: '',
          legalName: '',
          siren: '',
          address: '',
          payLink: null,
        },
      });
  }
  // Ses clients doivent pouvoir en choisir un autre.
  for (const c of await tx.find('client', { favoriteDriverId: id }, { only: ['id'] }))
    await tx.update('client', c.id, { favoriteDriverId: null });
}
