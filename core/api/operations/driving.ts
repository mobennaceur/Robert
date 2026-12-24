import { missing } from '../../domain/compliance.ts';
import { PARAMS } from '../../domain/params.ts';
import { price, takeRate } from '../../domain/pricing.ts';
import { canAdvance, type Status } from '../../domain/ride.ts';
import { approachMin } from '../../domain/schedule.ts';
import { DAY, iso, local, minutesBetween, ms } from '../../domain/time.ts';
import { fail } from '../errors.ts';
import { complete, confirm, propose, release, withdraw } from '../flow.ts';
import {
  ACTIVE,
  audit,
  BRIEF,
  brief,
  type Client,
  commissionUsed,
  type Driver,
  fitFor,
  inTurn,
  must,
  myDriver,
  notify,
  onMap,
  originOf,
  type Ride,
  rideNumber,
  rideView,
} from '../lib.ts';
import { type Ctx, op } from '../op.ts';
import { s } from '../schema.ts';
import { createAccount, createClient, phoneField } from './account.ts';
import { address, options, prepareQuote } from './booking.ts';

const text = (label: string, max = 120) => s.text({ max, label });
const id = () => s.text({ max: 40 });
const cents = (max: number, label?: string) => s.int(0, max, label);

/** Le jour de la course, toutes les pièces doivent être valables : accepter une course après une échéance est impossible. */
async function requireVerified(ctx: Ctx, driver: Driver, pickupAt: string) {
  if (driver.status !== 'verified') fail('driver_not_verified');
  const documents = await ctx.tx.find('document', { driverId: driver.id });
  if (missing(documents, local(pickupAt).date).length)
    fail('driver_not_verified', {
      message: 'Une de vos pièces sera périmée le jour de la course. Mettez-la à jour pour accepter.',
    });
}

const myRide = async (ctx: Ctx, rideId: string) => {
  const ride = await must(ctx, 'ride', rideId, true);
  if (ride.driverId !== ctx.me.id) fail('not_found');
  onMap(ride);
  return ride;
};

/** Le travail du jour : agenda, demandes et conduite d'une course, de l'acceptation au paiement. */
export const drivingOps = {
  'driver.agenda': op({
    method: 'GET',
    path: '/v1/driver/agenda',
    role: 'driver',
    tag: 'Chauffeur',
    summary: 'Courses d’une journée, avec l’approche estimée entre deux courses.',
    input: s.obj({ date: s.date() }),
    run: async (ctx, i) => {
      const driver = await myDriver(ctx);
      const noon = ms(`${i.date}T12:00:00Z`);
      const near = await ctx.tx.find(
        'ride',
        {
          driverId: driver.id,
          status: { in: ['confirmed', 'approaching', 'arrived', 'onboard', 'completed', 'noshow'] },
          pickupAt: { gte: iso(noon - DAY), lte: iso(noon + DAY) },
        },
        { order: [['pickupAt', 'asc']], only: BRIEF },
      );
      const rides = near.filter((r) => local(r.pickupAt).date === i.date);
      const views = await inTurn(rides, (r) => rideView(ctx, brief(r), 'driver'));
      const ahead = await ctx.tx.find('ride', { driverId: driver.id, status: { in: ACTIVE } }, { only: ['pickupAt'] });
      const weekday = local(`${i.date}T12:00:00Z`).weekday;
      const nets = rides.reduce(
        (sum, r) => sum + (r.split?.driverNet ?? r.price - Math.round(r.price * takeRate(r.originKind as any))),
        0,
      );
      return {
        date: i.date,
        slots: driver.exceptions[i.date] ?? driver.weekly[weekday] ?? [],
        rides: views.map((v, k) => ({
          ...v,
          approachMin: k
            ? approachMin(rides[k - 1].to, rides[k].from)
            : driver.base
              ? approachMin(driver.base, rides[k].from)
              : 0,
        })),
        net: nets,
        /** Jours où une course est promise, pour les repères du calendrier. */
        days: [...new Set(ahead.map((r) => local(r.pickupAt).date))],
      };
    },
  }),
  'driver.proposals': op({
    method: 'GET',
    path: '/v1/driver/proposals',
    role: 'driver',
    tag: 'Chauffeur',
    summary: 'Demandes en attente. Le revenu net et la raison de l’attribution sont affichés avant toute réponse.',
    input: s.obj({}),
    run: async (ctx) => {
      const driver = await myDriver(ctx);
      const pending = await ctx.tx.find(
        'proposal',
        { driverId: driver.id, answer: 'pending', expiresAt: { gt: ctx.now } },
        { order: [['expiresAt', 'asc']] },
      );
      const month = local(ctx.now).month;
      const capUsed = await commissionUsed(ctx, driver.id, month);
      return inTurn(pending, async (p) => {
        const ride = await must(ctx, 'ride', p.rideId);
        const client = (await ctx.tx.get('client', ride.clientId)) as Client;
        const origin = originOf(client, driver.id);
        const technical = Math.round(ride.price * PARAMS.fees.technical);
        const commission = Math.min(
          Math.round(ride.price * takeRate(origin)) - technical,
          Math.max(0, PARAMS.fees.monthlyCap - capUsed),
        );
        const by =
          p.reason === 'relay' && ride.chosenDriverId ? (await ctx.tx.get('driver', ride.chosenDriverId))?.displayName : null;
        return {
          id: p.id,
          reason: p.reason,
          approachKm: p.approachKm,
          expiresAt: p.expiresAt,
          by: by ?? null,
          origin,
          technical,
          commission,
          net: ride.price - technical - commission,
          ride: await rideView(ctx, ride, 'driver'),
        };
      });
    },
  }),
  'proposals.accept': op({
    method: 'POST',
    path: '/v1/proposals/{id}/accept',
    role: 'driver',
    tag: 'Chauffeur',
    summary: 'Accepte une demande.',
    input: s.obj({ id: id() }),
    run: async (ctx, i) => {
      const p = await must(ctx, 'proposal', i.id, true);
      if (p.driverId !== ctx.me.id) fail('not_found');
      const ride = await must(ctx, 'ride', p.rideId, true);
      if (p.answer !== 'pending' || ride.status !== 'requested' || p.expiresAt <= ctx.now) fail('wrong_state');
      const driver = await myDriver(ctx, true);
      if (!driver.remote) await requireVerified(ctx, driver, ride.pickupAt);
      if (!(await fitFor(ctx, driver, ride)).ok)
        fail('driver_unavailable', { message: 'Cette course chevauche une autre course de votre agenda.' });
      await ctx.tx.update('proposal', p.id, { answer: 'accepted', answeredAt: ctx.now });
      return rideView(ctx, await confirm(ctx, ride, driver), 'driver');
    },
  }),
  'proposals.decline': op({
    method: 'POST',
    path: '/v1/proposals/{id}/decline',
    role: 'driver',
    tag: 'Chauffeur',
    summary: 'Refuse une demande. Un refus n’a aucune conséquence sur les demandes suivantes.',
    input: s.obj({ id: id() }),
    run: async (ctx, i) => {
      const p = await must(ctx, 'proposal', i.id, true);
      if (p.driverId !== ctx.me.id) fail('not_found');
      if (p.answer !== 'pending') fail('wrong_state');
      await ctx.tx.update('proposal', p.id, { answer: 'declined', answeredAt: ctx.now });
      const ride = await must(ctx, 'ride', p.rideId, true);
      if (ride.status === 'requested') {
        // Une demande reçue par lien n'a pas de réseau derrière elle : le client recevra la réponse par message.
        if (ride.remote)
          await ctx.tx.update('ride', ride.id, {
            status: 'cancelled',
            reason: 'Refusée par le chauffeur',
            times: { ...ride.times, cancelled: ctx.now },
          });
        else await propose(ctx, ride);
      }
      return { declined: true, rideId: ride.id };
    },
  }),
  'driver.advance': op({
    method: 'POST',
    path: '/v1/rides/{id}/advance',
    role: 'driver',
    tag: 'Chauffeur',
    summary: 'Passe à l’étape suivante : en route, arrivé, à bord, ou client absent.',
    input: s.obj({ id: id(), to: s.oneOf(['approaching', 'arrived', 'onboard', 'noshow']) }),
    run: async (ctx, i) => {
      const ride = await myRide(ctx, i.id);
      if (!canAdvance(ride.status as Status, i.to)) fail('wrong_state');
      if (i.to === 'approaching' && minutesBetween(ctx.now, ride.pickupAt) > PARAMS.booking.leaveWithinMin)
        fail('wrong_state', { message: 'Le départ se signale dans les 3 heures qui précèdent la course.' });
      if (i.to === 'noshow' && minutesBetween(ride.pickupAt, ctx.now) < 15)
        fail('wrong_state', { message: 'Attendez 15 minutes après l’heure prévue avant de signaler une absence.' });
      const patch: Partial<Ride> = { status: i.to, times: { ...ride.times, [i.to]: ctx.now } };
      if (i.to === 'noshow') {
        patch.cancelFee = Math.round(ride.price * PARAMS.booking.lateCancelRate);
        await ctx.tx.insert('ledger', {
          id: ctx.id(),
          driverId: ctx.me.id,
          rideId: ride.id,
          kind: 'cancellation',
          amount: patch.cancelFee,
          month: local(ctx.now).month,
          at: ctx.now,
        });
      }
      await ctx.tx.update('ride', ride.id, patch);
      const card = ride.driverCard;
      if (i.to === 'approaching' || i.to === 'arrived') {
        await notify(ctx, ride.clientId, i.to, { driver: card.name, car: card.car, plate: card.plate }, ride.id);
      } else ctx.events.push({ accountId: ride.clientId, kind: i.to, rideId: ride.id });
      return rideView(ctx, { ...ride, ...patch } as Ride, 'driver');
    },
  }),
  'driver.complete': op({
    method: 'POST',
    path: '/v1/rides/{id}/complete',
    role: 'driver',
    tag: 'Chauffeur',
    summary: 'Termine la course, enregistre le paiement et émet la facture.',
    input: s.obj({ id: id(), method: s.oneOf(['card', 'cash', 'link', 'invoice']), paid: s.bool(), waiveWaiting: s.bool() }),
    run: async (ctx, i) => {
      const ride = await myRide(ctx, i.id);
      if (ride.status !== 'onboard') fail('wrong_state');
      return rideView(ctx, await complete(ctx, ride, i), 'driver');
    },
  }),
  'driver.paid': op({
    method: 'POST',
    path: '/v1/rides/{id}/paid',
    role: 'driver',
    tag: 'Chauffeur',
    summary: 'Enregistre un paiement reçu après la course.',
    input: s.obj({ id: id() }),
    run: async (ctx, i) => {
      const ride = await myRide(ctx, i.id);
      if (ride.status !== 'completed') fail('wrong_state');
      await ctx.tx.update('ride', ride.id, { paid: true });
      return { paid: true };
    },
  }),
  'driver.release': op({
    method: 'POST',
    path: '/v1/rides/{id}/release',
    role: 'driver',
    tag: 'Chauffeur',
    summary: 'Se retire d’une course confirmée. Elle passe aussitôt aux confrères désignés.',
    input: s.obj({ id: id(), reason: text('Motif', 200) }),
    run: async (ctx, i) => {
      const ride = await myRide(ctx, i.id);
      if (!['confirmed', 'approaching'].includes(ride.status)) fail('wrong_state');
      await withdraw(ctx, ride.id);
      await release(ctx, ride, i.reason);
      await audit(ctx, 'driver.release', ride.id, { reason: i.reason });
      return { released: true };
    },
  }),
  'driver.book': op({
    method: 'POST',
    path: '/v1/driver/rides',
    role: 'driver',
    tag: 'Chauffeur',
    summary:
      'Ajoute une course prise par téléphone. Le client rejoint la clientèle du chauffeur s’il n’avait pas encore de compte.',
    input: s.obj({
      from: address(),
      to: address(),
      pickupAt: s.when(),
      options: options(),
      firstName: text('Prénom', 60),
      lastName: text('Nom', 60),
      phone: phoneField(),
      /** Prix convenu avec le client. Sans cette valeur, le tarif du chauffeur s'applique. */
      price: s.opt(cents(200_000, 'Prix convenu')),
    }),
    before: prepareQuote,
    run: async (ctx, i, route) => {
      const driver = await myDriver(ctx, true);
      await requireVerified(ctx, driver, i.pickupAt);
      const client = await clientByPhone(ctx, driver, i);
      const wanted = { pickupAt: i.pickupAt, durationS: route.durationS, from: i.from, to: i.to };
      if (!(await fitFor(ctx, driver, wanted)).ok)
        fail('driver_unavailable', { message: 'Cette heure ne tient pas dans votre agenda.' });
      const origin = originOf(client, driver.id);
      const detail = price({
        tariff: driver.tariff,
        distanceM: route.distanceM,
        durationS: route.durationS,
        pickupAt: i.pickupAt,
        takeRate: takeRate(origin),
      });
      const rideId = ctx.id();
      const ride: Ride = {
        id: rideId,
        number: rideNumber(ctx.now, rideId),
        token: ctx.id(),
        clientId: client.id,
        passenger: { name: `${i.firstName} ${i.lastName}`, phone: i.phone },
        from: i.from,
        to: i.to,
        pickupAt: i.pickupAt,
        distanceM: route.distanceM,
        durationS: route.durationS,
        line: route.line,
        estimated: route.estimated,
        options: i.options,
        price: i.price ?? detail.total,
        detail,
        tariff: driver.tariff,
        company: false,
        originKind: origin,
        originDriverId: client.originDriverId,
        chosenDriverId: driver.id,
        relayAllowed: client.relayApproved,
        relayAsked: false,
        driverId: null,
        driverCard: null,
        status: 'requested',
        times: { requested: ctx.now },
        reason: null,
        cancelFee: 0,
        payMethod: 'onboard',
        paid: false,
        waitedMin: 0,
        waitingFee: 0,
        fundCredit: 0,
        split: null,
        energy: null,
        emptyM: 0,
        carbon: null,
        safety: null,
        remote: false,
        createdAt: ctx.now,
      };
      await ctx.tx.insert('ride', ride);
      return rideView(ctx, await confirm(ctx, ride, driver), 'driver');
    },
  }),
};

/** Retrouve un client par son téléphone, ou le crée. Un client déjà connu garde son origine : le code à bord n'y change rien. */
export async function clientByPhone(
  ctx: Ctx,
  driver: Driver,
  i: { firstName: string; lastName: string; phone: string },
): Promise<Client> {
  for (const a of await ctx.tx.find('account', { phone: i.phone, status: 'active' })) {
    const c = await ctx.tx.get('client', a.id);
    if (!c) continue;
    if (!c.originKind) {
      const origin = {
        originKind: 'driver',
        originDriverId: driver.id,
        originSince: ctx.now,
        favoriteDriverId: c.favoriteDriverId ?? driver.id,
      };
      await ctx.tx.update('client', c.id, origin);
      Object.assign(c, origin);
    }
    return c;
  }
  const accountId = await createAccount(ctx, { firstName: i.firstName, lastName: i.lastName, phone: i.phone, roles: ['client'] });
  await createClient(ctx, accountId, 'guest', {
    originKind: 'driver',
    originDriverId: driver.id,
    originSince: ctx.now,
    invitedBy: driver.id,
    favoriteDriverId: driver.id,
  });
  return (await ctx.tx.get('client', accountId))!;
}
