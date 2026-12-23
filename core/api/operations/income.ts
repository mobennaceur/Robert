import { PARAMS } from '../../domain/params.ts';
import { local, minutesBetween } from '../../domain/time.ts';
import { fail } from '../errors.ts';
import { BRIEF, brief, inTurn, must, myDriver, rideView } from '../lib.ts';
import { op } from '../op.ts';
import { s } from '../schema.ts';

const id = () => s.text({ max: 40 });

/** Ce que le chauffeur en retire : revenus, historique, clientèle et factures. */
export const incomeOps = {
  'driver.earnings': op({
    method: 'GET',
    path: '/v1/driver/earnings',
    role: 'driver',
    tag: 'Chauffeur',
    summary: 'Revenus d’un mois : courses, prélèvements, apports, plafond et répartition par origine.',
    input: s.obj({ month: s.text({ pattern: /^\d{4}-\d{2}$/ }) }),
    run: async (ctx, i) => {
      const driver = await myDriver(ctx);
      const lines = await ctx.tx.find('ledger', { driverId: driver.id, month: i.month }, { order: [['at', 'desc']] });
      const sum = (kind: string) => lines.filter((l) => l.kind === kind).reduce((t, l) => t + l.amount, 0);
      const done = (await ctx.tx.find('ride', { driverId: driver.id, status: 'completed' })).filter(
        (r) => local(r.times.completed).month === i.month,
      );
      const byOrigin = { own: 0, peer: 0, robert: 0 };
      const days: Record<string, number> = {};
      let minutes = 0;
      let km = 0;
      for (const r of done) {
        byOrigin[r.originKind as keyof typeof byOrigin] += r.split.driverNet;
        const d = local(r.pickupAt).date;
        days[d] = (days[d] ?? 0) + r.split.driverNet;
        km += r.distanceM / 1000;
        minutes += minutesBetween(r.times.approaching ?? r.pickupAt, r.times.completed);
      }
      const net = lines.reduce((t, l) => t + l.amount, 0);
      return {
        month: i.month,
        rides: done.length,
        fares: sum('fare'),
        waiting: sum('waiting') + sum('cancellation'),
        technical: 0 - sum('technical'),
        commission: 0 - sum('commission'),
        introducer: sum('introducer'),
        visits: sum('visit'),
        net,
        cap: { used: 0 - sum('commission'), max: PARAMS.fees.monthlyCap },
        byOrigin,
        days,
        km: Math.round(km),
        perKm: km ? Math.round(net / km) : 0,
        perHour: minutes ? Math.round((net / minutes) * 60) : 0,
        unpaid: done
          .filter((r) => !r.paid)
          .map((r) => ({ id: r.id, number: r.number, name: r.passenger.name, amount: r.price + r.waitingFee - r.fundCredit })),
      };
    },
  }),
  'driver.history': op({
    method: 'GET',
    path: '/v1/driver/rides',
    role: 'driver',
    tag: 'Chauffeur',
    summary: 'Courses effectuées, annulées ou non honorées.',
    input: s.obj({}),
    run: async (ctx) => {
      const rides = await ctx.tx.find(
        'ride',
        { driverId: ctx.me.id, status: { in: ['completed', 'cancelled', 'noshow'] } },
        { order: [['pickupAt', 'desc']], limit: 300, only: BRIEF },
      );
      return inTurn(rides, (r) => rideView(ctx, brief(r), 'driver'));
    },
  }),
  'driver.clients': op({
    method: 'GET',
    path: '/v1/driver/clients',
    role: 'driver',
    tag: 'Chauffeur',
    summary: 'Clientèle amenée par le chauffeur. Elle lui appartient et s’exporte à tout moment.',
    input: s.obj({}),
    run: async (ctx) => {
      const clients = await ctx.tx.find('client', { originDriverId: ctx.me.id });
      const out = [];
      for (const c of clients) {
        const a = await ctx.tx.get('account', c.id);
        if (a?.status === 'deleted') continue;
        const rides = await ctx.tx.find('ride', { clientId: c.id, status: 'completed' }, { order: [['pickupAt', 'desc']] });
        out.push({
          id: c.id,
          name: c.company ?? `${a?.firstName ?? ''} ${a?.lastName ?? ''}`.trim(),
          phone: a?.phone ?? null,
          email: a?.email ?? null,
          since: c.originSince,
          rides: rides.length,
          spent: rides.reduce((t, r) => t + r.price, 0),
          last: rides[0]?.pickupAt ?? null,
          withPeers: rides.filter((r) => r.driverId !== ctx.me.id).length,
          relayApproved: c.relayApproved,
        });
      }
      return out.sort((a, b) => b.rides - a.rides || a.name.localeCompare(b.name));
    },
  }),
  'driver.invoices': op({
    method: 'GET',
    path: '/v1/driver/invoices',
    role: 'driver',
    tag: 'Chauffeur',
    summary: 'Factures émises au nom du chauffeur.',
    input: s.obj({ year: s.int(2024, 2100) }),
    run: (ctx, i) => ctx.tx.find('invoice', { driverId: ctx.me.id, year: i.year }, { order: [['seq', 'desc']] }),
  }),
  'invoices.forRide': op({
    method: 'GET',
    path: '/v1/rides/{id}/invoice',
    role: 'user',
    tag: 'Réservation',
    summary: 'Facture d’une course, pour son client ou son chauffeur.',
    input: s.obj({ id: id() }),
    run: async (ctx, i) => {
      const ride = await must(ctx, 'ride', i.id);
      if (ride.clientId !== ctx.me.id && ride.driverId !== ctx.me.id && !ctx.me.roles.includes('operator')) fail('not_found');
      return (await ctx.tx.find('invoice', { rideId: i.id }, { limit: 1 }))[0] ?? fail('not_found');
    },
  }),
};
