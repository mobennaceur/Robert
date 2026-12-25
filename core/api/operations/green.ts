import { DAY, iso, local, ms } from '../../domain/time.ts';
import { FACTORS, METHOD, REFERENCE, SOURCES } from '../../green/factors.ts';
import { greenStanding, WINDOW_DAYS } from '../../green/levels.ts';
import {
  type CarbonRide,
  compare,
  factsOf,
  groupUp,
  inElectric,
  type Step,
  series,
  sumUp,
  toCsv,
  weekOf,
} from '../../green/report.ts';
import { fail } from '../errors.ts';
import { audit, must, myDriver } from '../lib.ts';
import { type Ctx, op } from '../op.ts';
import { challengeOf } from '../points.ts';
import { s } from '../schema.ts';
import {
  asCarbon,
  CARBON,
  type CarbonRow,
  carbonOf,
  carbonRides,
  energyCardOf,
  purchasesIn,
  refreshStanding,
} from '../standing.ts';

const method = { id: METHOD, reference: REFERENCE.label, sources: SOURCES };
const day = (now: string, back = 0) => local(iso(ms(now) - back * DAY)).date;
const since = (now: string, days: number) => iso(ms(now) - days * DAY);

/** Place parmi les chauffeurs qui ont assez roulé pour être comparés. Aucun nom, seulement un rang. */
async function rankOf(ctx: Ctx, driverId: string, perKm: number): Promise<{ rank: number; of: number } | null> {
  const rides = (await ctx.tx.find(
    'ride',
    { status: 'completed', pickupAt: { gte: since(ctx.now, WINDOW_DAYS) } },
    { only: [...CARBON] },
  )) as CarbonRow[];
  const all = groupUp(rides.map(asCarbon), (r) => r.driverId ?? '').filter((g) => g.key && g.paidM >= 100_000);
  if (!all.some((g) => g.key === driverId)) return null;
  return { rank: 1 + all.filter((g) => g.key !== driverId && g.total / (g.paidM / 1000) < perKm).length, of: all.length };
}

export const greenOps = {
  'green.driver': op({
    method: 'GET',
    path: '/v1/driver/green',
    role: 'driver',
    tag: 'Écologie',
    summary: 'Tableau de bord carbone du chauffeur : semaine, mois, cumul, évolution, niveau, rang et émissions mesurées.',
    input: s.obj({ step: s.opt(s.oneOf(['day', 'week', 'month'])) }),
    run: async (ctx, i) => {
      const driver = await myDriver(ctx);
      const all = (await carbonRides(ctx, { driverId: driver.id }, '1970-01-01T00:00:00Z')).map(asCarbon);
      const window = all.filter((r) => r.day >= day(ctx.now, WINDOW_DAYS));
      const today = day(ctx.now);
      const [vehicle] = await ctx.tx.find('vehicle', { driverId: driver.id }, { limit: 1 });
      const standing = greenStanding(factsOf(window, !!vehicle?.checkedAt));
      const month = all.filter((r) => r.day.slice(0, 7) === today.slice(0, 7));
      const expenses = await ctx.tx.find('expense', { driverId: driver.id, on: { gte: `${today.slice(0, 7)}-01`, lte: today } });
      const before = all.filter((r) => r.day.slice(0, 7) === day(ctx.now, Number(today.slice(8)) + 1).slice(0, 7));
      return {
        standing,
        window: WINDOW_DAYS,
        rank: await rankOf(ctx, driver.id, standing.perKm),
        week: sumUp(all.filter((r) => weekOf(r.day) === weekOf(today))),
        month: sumUp(month),
        before: sumUp(before),
        total: sumUp(all),
        series: series(all, (i.step ?? 'week') as Step).slice(-12),
        byVehicle: groupUp(all, (r) => r.vehicle),
        /** Énergie réellement achetée ce mois-ci, à côté de l'estimation. Les deux ne s'additionnent pas. */
        measured: compare(month, purchasesIn(expenses)),
        card: await energyCardOf(ctx, driver.id),
        checked: !!vehicle?.checkedAt,
        rides: all
          .slice(-12)
          .reverse()
          .map((r) => ({ id: r.id, day: r.day, ...r.footprint })),
        method,
      };
    },
  }),
  'green.client': op({
    method: 'GET',
    path: '/v1/green',
    role: 'client',
    tag: 'Écologie',
    summary: 'Empreinte des trajets d’un client : mois, année, évolution, part sans échappement et défi collectif.',
    input: s.obj({}),
    run: async (ctx) => {
      const all = (await carbonRides(ctx, { clientId: ctx.me.id }, '1970-01-01T00:00:00Z')).map(asCarbon);
      const today = day(ctx.now);
      return {
        month: sumUp(all.filter((r) => r.day.slice(0, 7) === today.slice(0, 7))),
        year: sumUp(all.filter((r) => r.day.slice(0, 4) === today.slice(0, 4))),
        series: series(all, 'month').slice(-6),
        challenge: await challengeOf(ctx),
        rides: all
          .slice(-12)
          .reverse()
          .map((r) => ({ id: r.id, day: r.day, ...r.footprint })),
        method,
      };
    },
  }),
  'green.ride': op({
    method: 'GET',
    path: '/v1/rides/{id}/carbon',
    role: 'user',
    tag: 'Écologie',
    summary: 'Bilan carbone d’une course, avec chaque étape du calcul et ses sources.',
    input: s.obj({ id: s.text({ max: 40 }) }),
    run: async (ctx, i) => {
      const ride = await must(ctx, 'ride', i.id);
      if (ride.clientId !== ctx.me.id && ride.driverId !== ctx.me.id && !ctx.me.roles.includes('operator')) fail('not_found');
      if (ride.status !== 'completed') fail('wrong_state', { message: 'Le bilan est établi à l’arrivée.' });
      const f = carbonOf(ride);
      return { ...f, factor: FACTORS[f.carrier], method };
    },
  }),
  'green.report': op({
    method: 'GET',
    path: '/v1/green/report',
    role: 'user',
    tag: 'Écologie',
    summary:
      'Bilan d’une période : par voyageur, véhicule, énergie et mois, avec un export pour le bilan d’émissions d’une entreprise.',
    input: s.obj({ from: s.date(), to: s.date() }),
    run: async (ctx, i) => report(ctx, i, ctx.me.roles.includes('driver') ? { driverId: ctx.me.id } : { clientId: ctx.me.id }),
  }),
  'green.vehicle': op({
    method: 'PUT',
    path: '/v1/driver/vehicle/energy',
    role: 'driver',
    tag: 'Écologie',
    summary: 'Carburant, consommation homologuée et compteur du véhicule. Ces valeurs entrent dans chaque bilan carbone.',
    input: s.obj({
      fuel: s.oneOf(['electricity', 'e10', 'petrol', 'e85', 'diesel', 'lpg']),
      per100: s.num(1, 60),
      odometer: s.opt(s.int(0, 2_000_000, 'Compteur')),
    }),
    run: async (ctx, i) => {
      const driver = await myDriver(ctx, true);
      const [v] = await ctx.tx.find('vehicle', { driverId: driver.id }, { limit: 1 });
      if (!v) return fail('not_found', { message: 'Enregistrez d’abord votre véhicule.' });
      const electric = v.energy === 'electric';
      if (electric !== (i.fuel === 'electricity'))
        fail('invalid', { field: 'fuel', message: 'Ce carburant ne correspond pas à l’énergie de votre véhicule.' });
      await ctx.tx.update('vehicle', v.id, { ...i, checkedAt: null });
      return { saved: true, standing: await refreshStanding(ctx, driver.id) };
    },
  }),
  'ops.green': op({
    method: 'GET',
    path: '/v1/ops/green',
    role: 'operator',
    tag: 'Pilotage',
    summary: 'Bilan carbone de toute la plateforme sur une période.',
    input: s.obj({ from: s.date(), to: s.date() }),
    run: (ctx, i) => report(ctx, i, {}),
  }),
  'ops.vehicle': op({
    method: 'POST',
    path: '/v1/ops/drivers/{id}/vehicle-check',
    role: 'operator',
    tag: 'Pilotage',
    summary:
      'Confirme l’énergie d’un véhicule après lecture de sa carte grise. Sans ce contrôle, aucun niveau écologique n’est attribué.',
    input: s.obj({ id: s.text({ max: 40 }) }),
    run: async (ctx, i) => {
      const [v] = await ctx.tx.find('vehicle', { driverId: i.id }, { limit: 1 });
      if (!v) return fail('not_found');
      await ctx.tx.update('vehicle', v.id, { checkedAt: ctx.now });
      await audit(ctx, 'ops.vehicle', i.id, { energy: v.energy });
      return { standing: await refreshStanding(ctx, i.id) };
    },
  }),
};

/** Un même bilan pour un chauffeur, un client, une entreprise ou toute la plateforme : seul le périmètre change. */
async function report(ctx: Ctx, period: { from: string; to: string }, who: { driverId?: string; clientId?: string }) {
  if (period.from > period.to) fail('invalid', { field: 'from', message: 'La période doit commencer avant sa fin.' });
  const rows = await carbonRides(
    ctx,
    who,
    iso(ms(`${period.from}T00:00:00Z`) - DAY),
    iso(ms(`${period.to}T00:00:00Z`) + 2 * DAY),
  );
  const list: CarbonRide[] = rows.map(asCarbon).filter((r) => r.day >= period.from && r.day <= period.to);
  const sorted = (key: (r: CarbonRide) => string) => groupUp(list, key).sort((a, b) => b.total - a.total);
  const byEnergy = sorted((r) => r.footprint.energy);
  return {
    period,
    total: sumUp(list),
    byMonth: series(list, 'month'),
    byEnergy,
    /** Trajets faits autrement qu'en voiture électrique, et ce qu'elle aurait évité. */
    electric: inElectric(byEnergy),
    byVehicle: sorted((r) => r.vehicle),
    byTraveller: who.driverId ? [] : sorted((r) => r.traveller ?? 'Sans nom').slice(0, 200),
    byDriver: who.driverId || who.clientId ? [] : sorted((r) => r.driverId ?? '').slice(0, 200),
    csv: toCsv(list),
    method,
  };
}
