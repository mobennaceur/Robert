import { PARAMS } from '../../domain/params.ts';
import { addDays, DAY, iso, local, ms } from '../../domain/time.ts';
import { type CostCard, costCard, EXPENSE_KINDS, EXPENSES, type ExpenseKind, perKm, profit, SOCIAL } from '../../life/costs.ts';
import { deadlines, USUAL } from '../../life/deadlines.ts';
import { compare, during, type Elsewhere } from '../../life/elsewhere.ts';
import { NAME } from '../../name.ts';
import type { Row } from '../../store/schema.ts';
import { fail } from '../errors.ts';
import { commissionUsed, type Driver, must, myDriver, notify } from '../lib.ts';
import { type Ctx, op } from '../op.ts';
import { s } from '../schema.ts';
import { energyCardOf, refreshStanding } from '../standing.ts';

const id = () => s.text({ max: 40 });
/** Familles d'achats groupés proposées à la négociation. */
export const BENEFITS = ['insurance', 'tyres', 'upkeep', 'wash', 'charge', 'finance', 'accounting'] as const;

const socialOf = (d: Pick<Driver, 'legalForm' | 'socialRate'>) =>
  d.socialRate ?? SOCIAL[d.legalForm as keyof typeof SOCIAL] ?? null;

/** Relevés d'autres plateformes qui touchent une période. */
const reported = async (ctx: Ctx, driverId: string, from: string, to: string) =>
  (await ctx.tx.find('elsewhere', { driverId, to: { gte: from } })).filter((e) => e.from <= to) as (Elsewhere & { id: string })[];

/** Activité d'une période : recettes au grand livre, kilomètres et heures au carnet de bord, puis ce qui a été fait ailleurs. */
async function activity(ctx: Ctx, driverId: string, from: string, to: string) {
  const [a, b] = [iso(ms(`${from}T00:00:00Z`) - 3 * 3_600_000), iso(ms(`${to}T00:00:00Z`) + DAY + 3 * 3_600_000)];
  const inside = (at: string) => {
    const { date } = local(at);
    return date >= from && date <= to;
  };
  const lines = (await ctx.tx.find('ledger', { driverId, at: { gte: a, lt: b } })).filter((l) => inside(l.at));
  const shifts = (await ctx.tx.find('shift', { driverId, startedAt: { gte: a, lt: b } })).filter((x) => inside(x.startedAt));
  const rides = (
    await ctx.tx.find(
      'ride',
      { driverId, status: 'completed', pickupAt: { gte: a, lt: b } },
      { only: ['id', 'pickupAt', 'distanceM', 'emptyM', 'durationS', 'price'] },
    )
  ).filter((r) => inside(r.pickupAt));
  const sum = (...kinds: string[]) => lines.filter((l) => kinds.includes(l.kind)).reduce((t, l) => t + l.amount, 0);
  const at = <K extends 'onlineS' | 'paidM' | 'emptyM'>(k: K) => shifts.reduce((t, x) => t + x[k], 0);
  const ridden = rides.reduce((t, r) => t + r.distanceM, 0);
  const toClient = rides.reduce((t, r) => t + r.emptyM, 0);
  const here = {
    fares: sum('fare'),
    fees: 0 - sum('technical', 'commission'),
    extras: sum('waiting', 'cancellation', 'introducer', 'visit', 'reward'),
    // Sans carnet de bord, il reste les kilomètres des courses elles-mêmes : l'écran dit que le vide est sous-estimé.
    paidM: Math.max(at('paidM'), ridden),
    emptyM: Math.max(at('emptyM'), toClient),
    onlineS: at('onlineS') || rides.reduce((t, r) => t + r.durationS + 600, 0),
    rides: rides.length,
  };
  const others = during(await reported(ctx, driverId, from, to), from, to);
  const all = (f: 'fares' | 'fees' | 'onlineS' | 'meters' | 'rides') => others.reduce((t, o) => t + o[f], 0);
  return {
    ...here,
    fares: here.fares + all('fares'),
    fees: here.fees + all('fees'),
    onlineS: here.onlineS + all('onlineS'),
    rides: here.rides + all('rides'),
    otherM: all('meters'),
    cut: here.fares ? here.fees / here.fares : 0,
    days: Math.max(1, Math.round((ms(to) - ms(from)) / DAY) + 1),
    logged: shifts.length > 0,
    sources: [
      {
        name: NAME,
        mine: true,
        fares: here.fares + here.extras,
        fees: here.fees,
        onlineS: here.onlineS,
        meters: here.paidM + here.emptyM,
        rides: here.rides,
      },
      ...others,
    ].filter((s) => s.rides || s.fares),
  };
}
/** Tout ce que des clients ont payé, attentes et apports compris : la base des cotisations d'un indépendant. */
const turnover = async (ctx: Ctx, driverId: string, from: string, to: string) => {
  const a = await activity(ctx, driverId, from, to);
  return a.fares + a.extras;
};
/** Premier jour du trimestre civil : une déclaration de chiffre d'affaires porte sur lui, toutes plateformes réunies. */
const quarterOf = (date: string) =>
  `${date.slice(0, 5)}${String(Math.floor((Number(date.slice(5, 7)) - 1) / 3) * 3 + 1).padStart(2, '0')}-01`;

/** Fiche de coût du chauffeur, tirée de ses dépenses des six derniers mois. */
export async function costsOf(ctx: Ctx, driver: Driver): Promise<CostCard> {
  const today = local(ctx.now).date;
  const since = addDays(today, -180);
  const expenses = await ctx.tx.find('expense', { driverId: driver.id });
  const shifts = await ctx.tx.find('shift', { driverId: driver.id, startedAt: { gte: iso(ms(ctx.now) - 180 * DAY) } });
  const card = await energyCardOf(ctx, driver.id);
  return costCard({
    expenses: expenses.filter((e) => e.every || e.on >= since),
    per100: card.per100,
    carrier: card.carrier,
    km: shifts.reduce((t, x) => t + x.paidM + x.emptyM, 0) / 1000,
    today,
    social: socialOf(driver),
  });
}

async function calendar(ctx: Ctx, driver: Driver) {
  const today = local(ctx.now).date;
  const documents = await ctx.tx.find('document', { driverId: driver.id }, { only: ['kind', 'status', 'expiresOn'] });
  const upkeep = await ctx.tx.find('upkeep', { driverId: driver.id }, { order: [['label', 'asc']] });
  const [v] = await ctx.tx.find('vehicle', { driverId: driver.id }, { limit: 1 });
  const month = await ctx.tx.find('shift', { driverId: driver.id, startedAt: { gte: iso(ms(ctx.now) - 30 * DAY) } });
  const km = month.reduce((t, x) => t + x.paidM + x.emptyM, 0) / 1000;
  return {
    upkeep,
    odometer: v?.odometer ?? null,
    list: deadlines({
      today,
      documents,
      upkeep,
      odometer: v?.odometer ?? null,
      kmPerDay: km / 30,
      micro: driver.legalForm === 'micro',
    }),
  };
}

const REMIND_DAYS = 14;
const BATCH = 100;
/**
 * Rappels d'entretien et de déclaration, une fois par jour et par petits groupes : mille chauffeurs ne tiennent pas dans une seule
 * transaction. Les pièces du dossier ont déjà leur propre rappel.
 */
export async function remindDeadlines(ctx: Ctx): Promise<void> {
  const { date } = local(ctx.now);
  const turn = ((await ctx.tx.get('setting', 'reminders'))?.value ?? null) as { date: string; after: string | null } | null;
  if (turn?.date === date && turn.after === null) return;
  const after = turn?.date === date ? (turn.after as string) : '';
  const drivers = await ctx.tx.find(
    'driver',
    { status: 'verified', id: { gt: after } },
    { order: [['id', 'asc']], limit: BATCH },
  );
  for (const d of drivers) {
    for (const x of (await calendar(ctx, d)).list) {
      if (x.kind === 'document' || x.level !== 'soon' || (x.inDays !== null && x.inDays > REMIND_DAYS)) continue;
      // Un entretien compté en kilomètres change de date chaque jour : son dernier passage l'identifie mieux.
      const key = `due:${d.id}:${x.id}:${x.kind === 'tax' ? x.on : x.since}`;
      if (await ctx.tx.get('setting', key)) continue;
      await ctx.tx.insert('setting', { id: key, value: true });
      await notify(ctx, d.id, 'due', { label: x.label, inDays: x.inDays, inKm: x.inKm });
    }
  }
  const value = { date, after: drivers.length === BATCH ? drivers[drivers.length - 1].id : null };
  if (turn) await ctx.tx.update('setting', 'reminders', { value });
  else await ctx.tx.insert('setting', { id: 'reminders', value });
}

export const lifeOps = {
  'life.overview': op({
    method: 'GET',
    path: '/v1/driver/life',
    role: 'driver',
    tag: 'Quotidien',
    summary:
      'Rentabilité réelle d’une période : ce qui reste par heure et par kilomètre, coût du vide, seuil de rentabilité, échéances.',
    input: s.obj({ from: s.date(), to: s.date() }),
    run: async (ctx, i) => {
      if (i.from > i.to) fail('invalid', { field: 'from', message: 'La période doit commencer avant sa fin.' });
      const driver = await myDriver(ctx);
      const costs = await costsOf(ctx, driver);
      const mine = await activity(ctx, driver.id, i.from, i.to);
      const length = Math.round((ms(i.to) - ms(i.from)) / DAY) + 1;
      const past = await activity(ctx, driver.id, addDays(i.from, -length), addDays(i.from, -1));
      const { list, odometer } = await calendar(ctx, driver);
      const today = local(ctx.now).date;
      const { sources, ...activityOnly } = mine;
      return {
        period: i,
        activity: activityOnly,
        /** Ce que laisse chaque plateforme par heure, avec les mêmes coûts partout. */
        platforms: compare(sources, costs),
        /** Prélèvement du mois en cours et son plafond : au-delà, le chauffeur garde tout. */
        cap: { used: await commissionUsed(ctx, driver.id, local(ctx.now).month), max: PARAMS.fees.monthlyCap },
        /** Prix payés par les clients depuis le début du trimestre : c'est ce montant qui se déclare, prélèvements compris. */
        turnover: { since: quarterOf(today), amount: await turnover(ctx, driver.id, quarterOf(today), today) },
        profit: profit(mine, costs),
        before: past.rides ? profit(past, costs) : null,
        costs: { ...costs, perKm: Math.round(perKm(costs) * 10) / 10 },
        deadlines: list,
        odometer,
        socialRate: socialOf(driver),
      };
    },
  }),
  'life.days': op({
    method: 'GET',
    path: '/v1/driver/logbook',
    role: 'driver',
    tag: 'Quotidien',
    summary: 'Carnet de bord : services, heures, kilomètres avec et sans client, avec un export.',
    input: s.obj({ from: s.date(), to: s.date() }),
    run: async (ctx, i) => {
      const driver = await myDriver(ctx);
      const rows = (
        await ctx.tx.find(
          'shift',
          {
            driverId: driver.id,
            startedAt: { gte: iso(ms(`${i.from}T00:00:00Z`) - DAY), lt: iso(ms(`${i.to}T00:00:00Z`) + 2 * DAY) },
          },
          { order: [['startedAt', 'desc']], limit: 400 },
        )
      ).filter((x) => local(x.startedAt).date >= i.from && local(x.startedAt).date <= i.to);
      const time = (at: string) => {
        const l = local(at);
        return `${String(l.hour).padStart(2, '0')}:${String(l.minute).padStart(2, '0')}`;
      };
      const km = (m: number) => (m / 1000).toFixed(1).replace('.', ',');
      const head = ['Date', 'Début', 'Fin', 'Heures en service', 'Courses', 'Km avec client', 'Km à vide'];
      const lines = [...rows]
        .reverse()
        .map((x) => [
          local(x.startedAt).date,
          time(x.startedAt),
          time(x.endedAt),
          (x.onlineS / 3600).toFixed(2).replace('.', ','),
          String(x.rides),
          km(x.paidM),
          km(x.emptyM),
        ]);
      return { shifts: rows, csv: [head, ...lines].map((l) => l.map((c) => `"${c}"`).join(';')).join('\r\n') };
    },
  }),
  'life.expenses': op({
    method: 'GET',
    path: '/v1/driver/expenses',
    role: 'driver',
    tag: 'Quotidien',
    summary: 'Dépenses professionnelles, les plus récentes d’abord.',
    input: s.obj({}),
    run: async (ctx) => {
      await myDriver(ctx);
      const rows = await ctx.tx.find('expense', { driverId: ctx.me.id }, { order: [['on', 'desc']], limit: 200 });
      const month = local(ctx.now).month;
      const now = rows.filter((e) => e.on.slice(0, 7) === month || (e.every && e.on.slice(0, 7) <= month));
      const byKind = EXPENSE_KINDS.map((k) => ({
        kind: k,
        label: EXPENSES[k].label,
        amount: now.filter((e) => e.kind === k).reduce((t, e) => t + e.amount, 0),
      })).filter((k) => k.amount);
      return { list: rows, month: { total: byKind.reduce((t, k) => t + k.amount, 0), byKind } };
    },
  }),
  'life.expense': op({
    method: 'POST',
    path: '/v1/driver/expenses',
    role: 'driver',
    tag: 'Quotidien',
    summary: 'Note une dépense. Un plein ou une recharge porte sa quantité : il sert aussi à mesurer les émissions.',
    input: s.obj({
      kind: s.oneOf(EXPENSE_KINDS as [ExpenseKind, ...ExpenseKind[]]),
      amount: s.int(1, 10_000_000, 'Montant'),
      on: s.date(),
      every: s.opt(s.bool()),
      quantity: s.opt(s.num(0.1, 500)),
      carrier: s.opt(s.oneOf(['electricity', 'e10', 'petrol', 'e85', 'diesel', 'lpg'])),
      odometer: s.opt(s.int(0, 2_000_000, 'Compteur')),
      note: s.opt(s.text({ max: 200 })),
    }),
    run: async (ctx, i) => {
      const driver = await myDriver(ctx, true);
      if (i.on > local(ctx.now).date) fail('invalid', { field: 'on', message: 'Cette date est dans le futur.' });
      const row: Row<'expense'> = {
        id: ctx.id(),
        driverId: driver.id,
        kind: i.kind,
        amount: i.amount,
        on: i.on,
        every: i.every ?? false,
        quantity: i.quantity ?? null,
        carrier: i.kind === 'energy' ? (i.carrier ?? (await energyCardOf(ctx, driver.id)).carrier) : null,
        odometer: i.odometer ?? null,
        note: i.note ?? '',
        createdAt: ctx.now,
      };
      await ctx.tx.insert('expense', row);
      const [v] = await ctx.tx.find('vehicle', { driverId: driver.id }, { limit: 1 });
      if (v && i.odometer && i.odometer > (v.odometer ?? 0)) await ctx.tx.update('vehicle', v.id, { odometer: i.odometer });
      // Une nouvelle mesure de consommation change les prochains bilans carbone, jamais les anciens.
      if (i.kind === 'energy') await refreshStanding(ctx, driver.id);
      return row;
    },
  }),
  'life.expenseRemove': op({
    method: 'DELETE',
    path: '/v1/driver/expenses/{id}',
    role: 'driver',
    tag: 'Quotidien',
    summary: 'Retire une dépense saisie par erreur.',
    input: s.obj({ id: id() }),
    run: async (ctx, i) => {
      const e = await must(ctx, 'expense', i.id);
      if (e.driverId !== ctx.me.id) fail('not_found');
      await ctx.tx.remove('expense', e.id);
      return { removed: true };
    },
  }),
  'life.elsewhere': op({
    method: 'GET',
    path: '/v1/driver/elsewhere',
    role: 'driver',
    tag: 'Quotidien',
    summary: 'Relevés saisis pour d’autres plateformes, les plus récents d’abord.',
    input: s.obj({}),
    run: async (ctx) => ctx.tx.find('elsewhere', { driverId: (await myDriver(ctx)).id }, { order: [['to', 'desc']], limit: 60 }),
  }),
  'life.elsewhereAdd': op({
    method: 'POST',
    path: '/v1/driver/elsewhere',
    role: 'driver',
    tag: 'Quotidien',
    summary:
      'Recopie le relevé d’une autre plateforme : prix payés, prélèvement, heures et kilomètres. Seul le chauffeur le voit.',
    input: s.obj({
      platform: s.text({ max: 40, label: 'Plateforme' }),
      from: s.date(),
      to: s.date(),
      fares: s.int(0, 10_000_000, 'Payé par les clients'),
      fees: s.int(0, 10_000_000, 'Prélèvement'),
      onlineS: s.int(0, 744 * 3_600, 'Heures en ligne'),
      meters: s.int(0, 30_000_000, 'Kilomètres'),
      rides: s.int(0, 2_000, 'Courses'),
    }),
    run: async (ctx, i) => {
      const driver = await myDriver(ctx, true);
      const days = (ms(i.to) - ms(i.from)) / DAY + 1;
      if (days < 1 || days > 31) fail('invalid', { field: 'to', message: 'Un relevé couvre d’un jour à un mois.' });
      if (i.to > local(ctx.now).date) fail('invalid', { field: 'to', message: 'Cette période n’est pas terminée.' });
      if (i.fees > i.fares) fail('invalid', { field: 'fees', message: 'Le prélèvement dépasse le prix payé.' });
      if (i.onlineS > days * 86_400) fail('invalid', { field: 'onlineS', message: 'Plus d’heures que la période n’en compte.' });
      const row = { id: ctx.id(), driverId: driver.id, ...i, platform: i.platform.trim(), createdAt: ctx.now };
      await ctx.tx.insert('elsewhere', row);
      return row;
    },
  }),
  'life.elsewhereRemove': op({
    method: 'DELETE',
    path: '/v1/driver/elsewhere/{id}',
    role: 'driver',
    tag: 'Quotidien',
    summary: 'Retire un relevé saisi par erreur.',
    input: s.obj({ id: id() }),
    run: async (ctx, i) => {
      const e = await must(ctx, 'elsewhere', i.id);
      if (e.driverId !== ctx.me.id) fail('not_found');
      await ctx.tx.remove('elsewhere', e.id);
      return { removed: true };
    },
  }),
  'life.upkeep': op({
    method: 'PUT',
    path: '/v1/driver/upkeep',
    role: 'driver',
    tag: 'Quotidien',
    summary:
      'Ajoute ou met à jour un entretien : intervalle, dernier passage. Sans intervalle donné, la liste usuelle est proposée.',
    input: s.obj({
      id: s.opt(id()),
      label: s.opt(s.text({ max: 60 })),
      everyKm: s.opt(s.int(1_000, 200_000)),
      everyMonths: s.opt(s.int(1, 120)),
      lastKm: s.opt(s.int(0, 2_000_000, 'Compteur')),
      lastOn: s.opt(s.date()),
    }),
    run: async (ctx, { id: known, ...i }) => {
      const driver = await myDriver(ctx, true);
      const patch = {
        label: i.label,
        everyKm: i.everyKm,
        everyMonths: i.everyMonths,
        lastKm: i.lastKm,
        lastOn: i.lastOn,
      };
      if (known) {
        const u = await must(ctx, 'upkeep', known, true);
        if (u.driverId !== driver.id) fail('not_found');
        await ctx.tx.update('upkeep', u.id, patch);
      } else if (i.label)
        await ctx.tx.insert('upkeep', {
          id: ctx.id(),
          driverId: driver.id,
          label: i.label,
          everyKm: i.everyKm ?? null,
          everyMonths: i.everyMonths ?? null,
          lastKm: i.lastKm ?? null,
          lastOn: i.lastOn ?? null,
        });
      else {
        const [v] = await ctx.tx.find('vehicle', { driverId: driver.id }, { limit: 1 });
        if (!(await ctx.tx.find('upkeep', { driverId: driver.id }, { limit: 1 })).length)
          for (const u of USUAL[v?.energy === 'electric' ? 'electric' : 'other'])
            await ctx.tx.insert('upkeep', { id: ctx.id(), driverId: driver.id, ...u, lastKm: null, lastOn: null });
      }
      return calendar(ctx, driver);
    },
  }),
  'life.settings': op({
    method: 'PUT',
    path: '/v1/driver/life',
    role: 'driver',
    tag: 'Quotidien',
    summary: 'Part du chiffre d’affaires mise de côté pour les cotisations. Pour un micro-entrepreneur, elle est connue.',
    input: s.obj({ socialRate: s.num(0, 0.6) }),
    run: async (ctx, i) => {
      await ctx.tx.update('driver', (await myDriver(ctx, true)).id, { socialRate: i.socialRate });
      return { saved: true };
    },
  }),
  'life.benefits': op({
    method: 'GET',
    path: '/v1/driver/benefits',
    role: 'driver',
    tag: 'Quotidien',
    summary: 'Avantages signés avec des partenaires, et nombre de chauffeurs intéressés par famille d’achat.',
    input: s.obj({}),
    run: async (ctx) => {
      const driver = await myDriver(ctx);
      const wishes = await ctx.tx.find('interest', {}, { only: ['id', 'driverId', 'category', 'detail'] });
      return {
        offers: await ctx.tx.find('benefit', { active: true }, { order: [['category', 'asc']] }),
        standing: driver.standing as { green?: string; class?: string | null } | null,
        groups: BENEFITS.map((category) => {
          const list = wishes.filter((w) => w.category === category);
          return {
            category,
            drivers: new Set(list.map((w) => w.driverId)).size,
            mine: list.find((w) => w.driverId === driver.id)?.detail ?? null,
          };
        }),
      };
    },
  }),
  'life.interest': op({
    method: 'POST',
    path: '/v1/driver/benefits/interest',
    role: 'driver',
    tag: 'Quotidien',
    summary: 'Se joint à un achat groupé, ou s’en retire. Le nombre de chauffeurs sert d’argument à la négociation.',
    input: s.obj({ category: s.oneOf(BENEFITS), detail: s.opt(s.text({ min: 0, max: 120 })), join: s.bool() }),
    run: async (ctx, i) => {
      const driver = await myDriver(ctx, true);
      const [old] = await ctx.tx.find('interest', { driverId: driver.id, category: i.category }, { limit: 1 });
      if (old) await ctx.tx.remove('interest', old.id);
      if (i.join)
        await ctx.tx.insert('interest', {
          id: ctx.id(),
          driverId: driver.id,
          category: i.category,
          detail: i.detail ?? '',
          at: ctx.now,
        });
      return { joined: i.join };
    },
  }),
  'ops.benefit': op({
    method: 'POST',
    path: '/v1/ops/benefits',
    role: 'operator',
    tag: 'Pilotage',
    summary: 'Enregistre une offre partenaire signée. Rien n’est montré aux chauffeurs sans contrat.',
    input: s.obj({
      category: s.oneOf(BENEFITS),
      partner: s.text({ max: 80 }),
      title: s.text({ max: 120 }),
      terms: s.text({ max: 400, lines: true }),
      green: s.opt(s.oneOf(['silver', 'gold', 'elite'])),
      drive: s.opt(s.oneOf(['safe', 'advanced', 'expert', 'elite'])),
    }),
    run: async (ctx, i) => {
      const newId = ctx.id();
      await ctx.tx.insert('benefit', {
        id: newId,
        category: i.category,
        partner: i.partner,
        title: i.title,
        terms: i.terms,
        green: i.green ?? null,
        drive: i.drive ?? null,
        active: true,
        fictional: false,
        createdAt: ctx.now,
      });
      return { id: newId };
    },
  }),
};

/** Un service terminé rejoint le carnet de bord. Une coupure de moins de vingt minutes prolonge le service précédent. */
export async function recordShift(
  ctx: Ctx,
  driverId: string,
  x: { startedAt: number; endedAt: number; onlineS: number; paidM: number; emptyM: number; rides: number; longestS: number },
) {
  if (x.onlineS < 60) return;
  const longestS = Math.round(x.longestS);
  const [last] = await ctx.tx.find('shift', { driverId }, { order: [['endedAt', 'desc']], limit: 1 });
  const row = { onlineS: Math.round(x.onlineS), paidM: Math.round(x.paidM), emptyM: Math.round(x.emptyM), rides: x.rides };
  if (last && x.startedAt - ms(last.endedAt) < 20 * 60_000 && x.startedAt >= ms(last.startedAt))
    await ctx.tx.update('shift', last.id, {
      endedAt: iso(x.endedAt),
      onlineS: last.onlineS + row.onlineS,
      paidM: last.paidM + row.paidM,
      emptyM: last.emptyM + row.emptyM,
      rides: last.rides + row.rides,
      longestS: Math.max(last.longestS, longestS),
    });
  else
    await ctx.tx.insert('shift', {
      id: ctx.id(),
      driverId,
      startedAt: iso(x.startedAt),
      endedAt: iso(x.endedAt),
      ...row,
      longestS,
    });
  const [v] = await ctx.tx.find('vehicle', { driverId }, { limit: 1 });
  if (v?.odometer) await ctx.tx.update('vehicle', v.id, { odometer: Math.round(v.odometer + (row.paidM + row.emptyM) / 1000) });
}
