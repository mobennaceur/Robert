import { documentLabel, missing } from '../../domain/compliance.ts';
import { PARAMS } from '../../domain/params.ts';
import { gateZero, type PilotFacts } from '../../domain/pilot.ts';
import { cancelFee, type Status } from '../../domain/ride.ts';
import { local, minutesBetween } from '../../domain/time.ts';
import { digits } from '../../ports.ts';
import type { TableName } from '../../store/schema.ts';
import { fail } from '../errors.ts';
import { confirm, propose, release, tick, withdraw } from '../flow.ts';
import { audit, BRIEF, brief, fitFor, groupBy, inTurn, must, notify, rideView } from '../lib.ts';
import { type Ctx, op } from '../op.ts';
import { s } from '../schema.ts';
import { circulating, FLAGS, flags, fundTotals } from './advantages.ts';

const id = () => s.text({ max: 40 });

/** Mesures de la porte 0. Les comptes fictifs du banc d'essai en sont exclus : un essai ne doit jamais ressembler à un résultat. */
async function pilotFacts(ctx: Ctx): Promise<PilotFacts & { drivers: number; fictional: number }> {
  const fictional = new Set((await ctx.tx.find('account', { fictional: true }, { only: ['id'] })).map((a) => a.id));
  const drivers = (await ctx.tx.find('driver', { remote: false })).filter((d) => !fictional.has(d.id));
  const clients = await ctx.tx.find('client', {}, { only: ['id', 'kind', 'companyStatus', 'originDriverId'] });
  const all = await ctx.tx.find(
    'ride',
    {},
    {
      only: [
        'id',
        'clientId',
        'driverId',
        'chosenDriverId',
        'status',
        'paid',
        'relayAsked',
        'price',
        'pickupAt',
        'times',
        'split',
        'waitingFee',
      ],
    },
  );
  // Sur le téléphone d'un client, les courses d'un chauffeur distant ne sont que des copies : elles ne comptent pas.
  const elsewhere = new Set((await ctx.tx.find('driver', { remote: true }, { only: ['id'] })).map((d) => d.id));
  const real = all.filter(
    (r) => !fictional.has(r.clientId) && !fictional.has(r.driverId ?? '') && !elsewhere.has(r.chosenDriverId ?? ''),
  );
  const done = real.filter((r) => r.status === 'completed');
  const paid = done.filter((r) => r.paid);
  const asked = real.filter((r) => r.relayAsked);
  const riders = new Set(real.map((r) => r.clientId));
  const active = clients.filter((c) => !fictional.has(c.id) && riders.has(c.id));
  const perDriver = drivers.map((d) => active.filter((c) => c.originDriverId === d.id).length);
  return {
    drivers: drivers.filter((d) => d.status === 'verified').length,
    fictional: all.length - real.length,
    clientsPerDriver: perDriver,
    paidRides: paid.length,
    averagePrice: paid.length ? Math.round(paid.reduce((t, r) => t + r.price, 0) / paid.length) : 0,
    relayAsked: asked.length,
    relayFound: asked.filter((r) => r.driverId && r.driverId !== r.chosenDriverId).length,
    companies: active.filter((c) => c.kind === 'company' && c.companyStatus === 'accepted').length,
    hourly: drivers.map((d) => {
      const mine = done.filter((r) => r.driverId === d.id);
      const minutes = mine.reduce((t, r) => t + minutesBetween(r.times.approaching ?? r.pickupAt, r.times.completed), 0);
      const net = mine.reduce((t, r) => t + (r.split?.driverNet ?? 0) + r.waitingFee, 0);
      return { robert: minutes ? Math.round((net / minutes) * 60) : 0, usual: d.usualHourly ?? 0 };
    }),
    commitments: drivers.filter((d) => d.commitment).length,
  };
}

/** Données exportables en CSV. Le contenu des pièces et les empreintes de mot de passe n'en sortent jamais. */
const EXPORTS = {
  rides: 'ride',
  ledger: 'ledger',
  proposals: 'proposal',
  invoices: 'invoice',
  drivers: 'driver',
  audit: 'audit',
} as const satisfies Record<string, TableName>;

export const opsOps = {
  'ops.overview': op({
    method: 'GET',
    path: '/v1/ops/overview',
    role: 'operator',
    tag: 'Pilotage',
    summary: 'Ce qui demande une action, l’avancement du test terrain et l’état de la cagnotte.',
    input: s.obj({}),
    run: async (ctx) => {
      const facts = await pilotFacts(ctx);
      const stuck = await ctx.tx.find(
        'ride',
        { status: { in: ['unassigned', 'requested'] } },
        { order: [['pickupAt', 'asc']], only: BRIEF },
      );
      const upcoming = await ctx.tx.find(
        'ride',
        { status: { in: ['confirmed', 'approaching', 'arrived', 'onboard'] } },
        { order: [['pickupAt', 'asc']], limit: 50, only: BRIEF },
      );
      const drivers = await ctx.tx.find('driver', { remote: false }, { order: [['createdAt', 'desc']] });
      const documents = groupBy(
        await ctx.tx.find('document', {}, { only: ['driverId', 'kind', 'status', 'expiresOn'] }),
        (d) => d.driverId,
      );
      const brought = groupBy(
        await ctx.tx.find('client', { originDriverId: { not: null } }, { only: ['originDriverId'] }),
        (c) => c.originDriverId,
      );
      const fictional = new Set((await ctx.tx.find('account', { fictional: true }, { only: ['id'] })).map((a) => a.id));
      const today = local(ctx.now).date;
      const files = drivers.map((d) => ({
        id: d.id,
        name: d.displayName,
        slug: d.slug,
        status: d.status,
        reason: d.statusReason,
        paused: d.paused,
        clients: brought.get(d.id)?.length ?? 0,
        missing: missing(documents.get(d.id) ?? [], today).length,
        pending: (documents.get(d.id) ?? []).filter((x) => x.status === 'pending').length,
        fictional: fictional.has(d.id),
      }));
      const companies = await ctx.tx.find('client', { kind: 'company' });
      return {
        checks: gateZero(facts),
        pilot: { drivers: facts.drivers, target: PARAMS.pilot.drivers, excluded: facts.fictional },
        stuck: await inTurn(stuck, (r) => rideView(ctx, brief(r), 'operator')),
        upcoming: await inTurn(upcoming, (r) => rideView(ctx, brief(r), 'operator')),
        drivers: files,
        companies: companies.map((c) => ({ id: c.id, name: c.company, siren: c.siren, status: c.companyStatus })),
        partners: await ctx.tx.find('partner', {}, { order: [['name', 'asc']] }),
        tickets: await ctx.tx.find('ticket', { status: 'open' }, { order: [['at', 'asc']] }),
        fund: await fundTotals(ctx),
        points: await circulating(ctx),
        flags: await flags(ctx),
      };
    },
  }),
  'ops.driver': op({
    method: 'GET',
    path: '/v1/ops/drivers/{id}',
    role: 'operator',
    tag: 'Pilotage',
    summary: 'Dossier d’un chauffeur avec le contenu de ses pièces. Chaque consultation est tracée.',
    mode: 'light',
    input: s.obj({ id: id() }),
    run: async (ctx, i) => {
      const driver = await must(ctx, 'driver', i.id);
      const account = await must(ctx, 'account', i.id);
      await audit(ctx, 'ops.driver.read', i.id);
      const documents = await inTurn(await ctx.tx.find('document', { driverId: i.id }), async (d) => ({
        ...d,
        content: (await ctx.tx.get('scan', d.id))?.content ?? null,
      }));
      return {
        driver,
        contact: {
          name: `${account.firstName} ${account.lastName}`,
          phone: account.phone,
          email: account.email,
          fictional: account.fictional,
        },
        vehicle: (await ctx.tx.find('vehicle', { driverId: i.id }, { limit: 1 }))[0] ?? null,
        documents,
        missing: missing(documents, local(ctx.now).date),
      };
    },
  }),
  'ops.ride': op({
    method: 'GET',
    path: '/v1/ops/rides/{id}',
    role: 'operator',
    tag: 'Pilotage',
    summary: 'Détail d’une course, avec les coordonnées des deux parties.',
    input: s.obj({ id: id() }),
    run: async (ctx, i) => rideView(ctx, await must(ctx, 'ride', i.id), 'operator'),
  }),
  'ops.document': op({
    method: 'POST',
    path: '/v1/ops/documents/{id}',
    role: 'operator',
    tag: 'Pilotage',
    summary: 'Accepte ou refuse une pièce. Le dossier est accepté quand toutes les pièces le sont.',
    input: s.obj({ id: id(), accept: s.bool(), reason: s.opt(s.text({ max: 200, label: 'Motif' })) }),
    run: async (ctx, i) => {
      const doc = await must(ctx, 'document', i.id, true);
      if (!i.accept && !i.reason)
        fail('invalid', { field: 'reason', message: 'Indiquez le motif du refus : le chauffeur le verra.' });
      await ctx.tx.update('document', doc.id, {
        status: i.accept ? 'accepted' : 'rejected',
        reason: i.accept ? null : i.reason,
        updatedAt: ctx.now,
      });
      await audit(ctx, 'ops.document', doc.driverId, { kind: doc.kind, accept: i.accept });
      const driver = await must(ctx, 'driver', doc.driverId, true);
      const label = documentLabel(doc.kind);
      if (!i.accept) {
        await ctx.tx.update('driver', driver.id, { status: 'draft', statusReason: `${label} : ${i.reason}` });
        await notify(ctx, driver.id, 'document_rejected', { document: label, reason: i.reason });
        return { status: 'draft' };
      }
      const absent = missing(await ctx.tx.find('document', { driverId: driver.id }), local(ctx.now).date);
      if (absent.length || driver.status === 'suspended') return { status: driver.status };
      await ctx.tx.update('driver', driver.id, { status: 'verified', statusReason: null });
      await notify(ctx, driver.id, 'verified', {});
      return { status: 'verified' };
    },
  }),
  'ops.driverStatus': op({
    method: 'POST',
    path: '/v1/ops/drivers/{id}/status',
    role: 'operator',
    tag: 'Pilotage',
    summary: 'Suspend ou rétablit un chauffeur. La décision est motivée et prise par une personne.',
    input: s.obj({ id: id(), status: s.oneOf(['suspended', 'submitted']), reason: s.text({ max: 300, label: 'Motif' }) }),
    run: async (ctx, i) => {
      const driver = await must(ctx, 'driver', i.id, true);
      const absent = missing(await ctx.tx.find('document', { driverId: driver.id }), local(ctx.now).date);
      const status = i.status === 'submitted' && !absent.length ? 'verified' : i.status;
      await ctx.tx.update('driver', driver.id, { status, statusReason: i.reason });
      await audit(ctx, 'ops.driverStatus', driver.id, { status, reason: i.reason });
      if (status === 'suspended')
        for (const r of await ctx.tx.find('ride', { driverId: driver.id, status: { in: ['confirmed', 'approaching'] } }))
          await release(ctx, r, 'Chauffeur suspendu');
      await notify(ctx, driver.id, status === 'verified' ? 'verified' : 'suspended', { reason: i.reason });
      return { status };
    },
  }),
  'ops.candidates': op({
    method: 'GET',
    path: '/v1/ops/rides/{id}/candidates',
    role: 'operator',
    tag: 'Pilotage',
    summary: 'Chauffeurs acceptés, avec leur disponibilité pour une course sans solution.',
    input: s.obj({ id: id() }),
    run: async (ctx, i) => {
      const ride = await must(ctx, 'ride', i.id);
      const out = [];
      for (const d of await ctx.tx.find('driver', { status: 'verified' })) {
        const fit = await fitFor(ctx, d, ride);
        const phone = (await ctx.tx.get('account', d.id))?.phone ?? null;
        out.push({ id: d.id, name: d.displayName, phone, free: fit.ok && !d.paused, approachKm: fit.ok ? fit.approachKm : null });
      }
      return out.sort((a, b) => Number(b.free) - Number(a.free) || (a.approachKm ?? 1e9) - (b.approachKm ?? 1e9));
    },
  }),
  'ops.assign': op({
    method: 'POST',
    path: '/v1/ops/rides/{id}/assign',
    role: 'operator',
    tag: 'Pilotage',
    summary: 'Affecte une course à un chauffeur, avec son accord obtenu par téléphone.',
    input: s.obj({ id: id(), driverId: id(), agreed: s.bool() }),
    run: async (ctx, i) => {
      const ride = await must(ctx, 'ride', i.id, true);
      if (!['requested', 'unassigned'].includes(ride.status)) fail('wrong_state');
      if (!i.agreed) fail('invalid', { message: 'Obtenez d’abord l’accord du chauffeur : aucune course n’est imposée.' });
      const driver = await must(ctx, 'driver', i.driverId, true);
      if (driver.status !== 'verified') fail('driver_not_verified');
      await withdraw(ctx, ride.id);
      await audit(ctx, 'ops.assign', ride.id, { driverId: driver.id });
      return rideView(ctx, await confirm(ctx, ride, driver), 'operator');
    },
  }),
  'ops.retry': op({
    method: 'POST',
    path: '/v1/ops/rides/{id}/retry',
    role: 'operator',
    tag: 'Pilotage',
    summary: 'Relance la recherche d’un chauffeur.',
    input: s.obj({ id: id() }),
    run: async (ctx, i) => {
      const ride = await must(ctx, 'ride', i.id, true);
      if (!['requested', 'unassigned'].includes(ride.status)) fail('wrong_state');
      for (const p of await ctx.tx.find('proposal', { rideId: ride.id, answer: 'expired' }))
        await ctx.tx.remove('proposal', p.id);
      await propose(ctx, ride);
      return rideView(ctx, await must(ctx, 'ride', ride.id), 'operator');
    },
  }),
  'ops.taxi': op({
    method: 'POST',
    path: '/v1/ops/rides/{id}/taxi',
    role: 'operator',
    tag: 'Pilotage',
    summary: 'Remplace le chauffeur par un taxi et enregistre l’écart de prix pris en charge.',
    input: s.obj({ id: id(), extra: s.int(0, PARAMS.dispatch.taxiGuarantee, 'Écart de prix pris en charge') }),
    run: async (ctx, i) => {
      const ride = await must(ctx, 'ride', i.id, true);
      if (!['requested', 'unassigned'].includes(ride.status)) fail('wrong_state');
      await withdraw(ctx, ride.id);
      await ctx.tx.update('ride', ride.id, {
        status: 'taxi',
        times: { ...ride.times, taxi: ctx.now },
        reason: `Taxi, écart pris en charge : ${i.extra} centimes`,
      });
      await notify(ctx, ride.clientId, 'taxi', {}, ride.id);
      await audit(ctx, 'ops.taxi', ride.id, { extra: i.extra });
      return { status: 'taxi' };
    },
  }),
  'ops.cancel': op({
    method: 'POST',
    path: '/v1/ops/rides/{id}/cancel',
    role: 'operator',
    tag: 'Pilotage',
    summary: 'Annule une course à la demande d’une partie. Les frais prévus au client peuvent être abandonnés.',
    input: s.obj({ id: id(), reason: s.text({ max: 200, label: 'Motif' }), waive: s.bool() }),
    run: async (ctx, i) => {
      const ride = await must(ctx, 'ride', i.id, true);
      if (['completed', 'cancelled', 'noshow', 'taxi'].includes(ride.status)) fail('wrong_state');
      const fee = i.waive
        ? 0
        : cancelFee({
            price: ride.price,
            status: ride.status as Status,
            bookedAt: ride.createdAt,
            pickupAt: ride.pickupAt,
            now: ctx.now,
          });
      await withdraw(ctx, ride.id);
      await ctx.tx.update('ride', ride.id, {
        status: 'cancelled',
        cancelFee: fee,
        reason: i.reason,
        times: { ...ride.times, cancelled: ctx.now },
      });
      if (ride.driverId)
        await notify(
          ctx,
          ride.driverId,
          'cancelled_by_client',
          { number: ride.number, pickupAt: ride.pickupAt, fee: null },
          ride.id,
        );
      await audit(ctx, 'ops.cancel', ride.id, { reason: i.reason, fee });
      return { status: 'cancelled' };
    },
  }),
  'ops.company': op({
    method: 'POST',
    path: '/v1/ops/companies/{id}',
    role: 'operator',
    tag: 'Pilotage',
    summary: 'Accepte ou refuse un compte entreprise.',
    input: s.obj({ id: id(), accept: s.bool() }),
    run: async (ctx, i) => {
      const c = await must(ctx, 'client', i.id, true);
      if (c.kind !== 'company') fail('not_found');
      await ctx.tx.update('client', c.id, { companyStatus: i.accept ? 'accepted' : 'refused' });
      await audit(ctx, 'ops.company', c.id, { accept: i.accept });
      return { status: i.accept ? 'accepted' : 'refused' };
    },
  }),
  'ops.partner': op({
    method: 'POST',
    path: '/v1/ops/partners',
    role: 'operator',
    tag: 'Pilotage',
    summary: 'Crée ou modifie un commerce et son avantage. Le code personnel du commerce est renvoyé une seule fois.',
    input: s.obj({
      id: s.opt(id()),
      name: s.text({ max: 80, label: 'Nom du commerce' }),
      category: s.oneOf(['table', 'culture', 'hotel', 'shop', 'service']),
      address: s.text({ max: 200, label: 'Adresse' }),
      lat: s.num(-90, 90),
      lon: s.num(-180, 180),
      text: s.text({ max: 160, label: 'Avantage' }),
      contribution: s.int(0, 10_000, 'Montant déduit'),
      minimum: s.int(0, 100_000, 'Achat minimal'),
      active: s.bool(),
    }),
    run: async (ctx, { id: known, ...i }) => {
      await audit(ctx, 'ops.partner', known ?? null, { name: i.name });
      if (known) {
        await must(ctx, 'partner', known, true);
        await ctx.tx.update('partner', known, i);
        return { id: known, pin: null };
      }
      const pin = digits(8);
      const partnerId = ctx.id();
      await ctx.tx.insert('partner', { id: partnerId, kind: 'visit', pin, fictional: false, createdAt: ctx.now, ...i });
      return { id: partnerId, pin };
    },
  }),
  'ops.ticket': op({
    method: 'POST',
    path: '/v1/ops/tickets/{id}',
    role: 'operator',
    tag: 'Pilotage',
    summary: 'Répond à un signalement et le clôt.',
    input: s.obj({ id: id(), answer: s.text({ max: 1_000, lines: true, label: 'Réponse' }) }),
    run: async (ctx, i) => {
      const t = await must(ctx, 'ticket', i.id, true);
      await ctx.tx.update('ticket', t.id, { status: 'closed', answer: i.answer });
      await notify(ctx, t.accountId, 'answer', { answer: i.answer }, t.rideId ?? undefined);
      return { status: 'closed' };
    },
  }),
  'ops.flags': op({
    method: 'PUT',
    path: '/v1/ops/flags',
    role: 'operator',
    tag: 'Pilotage',
    summary: 'Allume ou éteint la fidélité, les offres et les lieux à voir.',
    input: s.obj({ loyalty: s.bool(), offers: s.bool(), sights: s.bool() }),
    run: async (ctx, i) => {
      if (await ctx.tx.get('setting', 'flags')) await ctx.tx.update('setting', 'flags', { value: i });
      else await ctx.tx.insert('setting', { id: 'flags', value: { ...FLAGS, ...i } });
      await audit(ctx, 'ops.flags', null, i);
      return i;
    },
  }),
  'ops.export': op({
    method: 'GET',
    path: '/v1/ops/exports/{table}',
    role: 'operator',
    tag: 'Pilotage',
    summary: 'Lignes brutes d’une table, pour un tableur ou un comptable.',
    // Chaque export est inscrit au journal.
    mode: 'light',
    input: s.obj({ table: s.oneOf(Object.keys(EXPORTS) as (keyof typeof EXPORTS)[]) }),
    run: async (ctx, i) => {
      await audit(ctx, 'ops.export', i.table);
      return (await ctx.tx.find(EXPORTS[i.table], {})) as Record<string, unknown>[];
    },
  }),
  'system.tick': op({
    method: 'POST',
    path: '/v1/system/tick',
    role: 'system',
    tag: 'Système',
    summary: 'Traite les délais dépassés, les rappels et les pièces bientôt périmées. Appelé chaque minute par le serveur.',
    input: s.obj({}),
    run: (ctx) => tick(ctx),
  }),
};
