import { PARAMS } from '../../domain/params.ts';
import { addMonths, DAY, iso, local, ms } from '../../domain/time.ts';
import { CLASSES } from '../../drive/score.ts';
import { GREEN_LEVELS } from '../../green/levels.ts';
import { digits } from '../../ports.ts';
import { covers } from '../../rewards/cost.ts';
import { balance, level, loyalty, priceIn } from '../../rewards/ledger.ts';
import { CHALLENGE, EARN, type Line, REWARDS, type Reward, type RewardId, type Side } from '../../rewards/rules.ts';
import { fail } from '../errors.ts';
import { type Ctx, op } from '../op.ts';
import { challengeOf, missionsOf, spend } from '../points.ts';
import { s } from '../schema.ts';
import type { Standing } from '../standing.ts';
import { flags, fundTotals } from './advantages.ts';

const side = () => s.oneOf(['client', 'driver']);
const mine = async (ctx: Ctx, as: Side) => {
  if (!ctx.me.roles.includes(as)) fail('forbidden');
  if (as === 'driver')
    return { standing: ((await ctx.tx.get('driver', ctx.me.id))?.standing ?? null) as Standing | null, company: false };
  return { standing: null, company: (await ctx.tx.get('client', ctx.me.id))?.kind === 'company' };
};
const rank = <T extends string>(list: { id: T }[], id: string | null | undefined) => list.findIndex((x) => x.id === id);
/** Niveau exigé et pas encore atteint, ou rien. */
const locked = (r: Reward, st: Standing | null) =>
  (r.green && rank(GREEN_LEVELS, st?.green) < rank(GREEN_LEVELS, r.green)) ||
  (r.drive && rank(CLASSES, st?.class) < rank(CLASSES, r.drive));

/** Date du prochain échange possible, pour un avantage limité dans le temps. */
const again = (r: Reward, taken: { kind: string; createdAt: string }[], now: string) => {
  const last = r.everyDays ? taken.find((v) => v.kind === r.id) : undefined;
  const next = last ? iso(ms(last.createdAt) + (r.everyDays as number) * DAY) : null;
  return next && next > now ? next : null;
};

export const pointsOps = {
  'points.wallet': op({
    method: 'GET',
    path: '/v1/points',
    role: 'user',
    tag: 'Points',
    summary: 'Portefeuille : solde, niveau, missions, défi collectif, avantages et historique. Un point n’est pas de l’argent.',
    input: s.obj({ side: side() }),
    run: async (ctx, i) => {
      const { standing, company } = await mine(ctx, i.side);
      const entries = await ctx.tx.find('point', { accountId: ctx.me.id, side: i.side }, { order: [['at', 'desc']] });
      const vouchers = await ctx.tx.find('voucher', { accountId: ctx.me.id }, { order: [['createdAt', 'desc']], limit: 20 });
      const fund = await fundTotals(ctx);
      const points = balance(entries, ctx.now);
      const done = loyalty(i.side, entries, ctx.now);
      const soon = entries.filter((e) => e.points > 0 && e.expiresAt > ctx.now).map((e) => e.expiresAt);
      const partners = new Set((await ctx.tx.find('benefit', { active: true })).map((b) => b.category));
      const { month } = local(ctx.now);
      const paid = new Set(entries.map((e) => e.id));
      return {
        side: i.side,
        enabled: (await flags(ctx)).loyalty && !company,
        points,
        /** Un client monte avec les points de l'année, un chauffeur avec ses mois d'activité. */
        level: level(i.side, done),
        nextExpiry: soon.sort()[0] ?? null,
        months: EARN.months,
        standing,
        missions: (await missionsOf(ctx, ctx.me.id, i.side)).map((m) => ({
          ...m,
          paid: paid.has(`mission:${ctx.me.id}:${month}:${m.id}`),
        })),
        challenge: i.side === 'client' ? { now: await challengeOf(ctx), ...CHALLENGE } : null,
        rewards: REWARDS.filter((r) => r.side === i.side).map((r) => {
          const cost = priceIn(r.points, i.side, done);
          const from = again(r, vouchers, ctx.now);
          const state = locked(r, standing)
            ? 'level'
            : r.paidBy === 'partner' && !partners.has(PARTNER[r.id] as string)
              ? 'partner'
              : points < cost
                ? 'points'
                : from
                  ? 'later'
                  : r.paidBy === 'fund' && !covers(fund.total, fund.promised, r.cap)
                    ? 'fund'
                    : 'ready';
          return { ...r, points: cost, state, from };
        }),
        vouchers: vouchers
          .filter((v) => REWARDS.find((r) => r.id === v.kind)?.side === i.side)
          .map((v) => ({
            id: v.id,
            kind: v.kind,
            label: REWARDS.find((r) => r.id === v.kind)?.label ?? v.kind,
            code: v.code,
            cap: v.cap,
            cost: v.cost,
            expiresAt: v.expiresAt,
            status: v.status === 'active' && v.expiresAt <= ctx.now ? 'expired' : v.status,
          })),
        history: entries.slice(0, 40).map((e) => ({
          id: e.id,
          kind: e.kind,
          points: e.points,
          at: e.at,
          rideId: e.rideId,
          lines: (e.lines ?? []) as Line[],
        })),
        /** D'où vient l'argent des avantages : la personne peut vérifier que la promesse est tenue. */
        fund: { ...fund, share: PARAMS.loyalty.fundShare },
      };
    },
  }),
  'points.redeem': op({
    method: 'POST',
    path: '/v1/points/redeem',
    role: 'user',
    tag: 'Points',
    summary:
      'Échange des points contre un avantage. La cagnotte doit déjà le couvrir : le programme ne promet jamais plus qu’elle ne contient.',
    input: s.obj({ side: side(), id: s.oneOf(REWARDS.map((r) => r.id) as [RewardId, ...RewardId[]]) }),
    run: async (ctx, i) => {
      if (!(await flags(ctx)).loyalty) fail('forbidden');
      const { standing, company } = await mine(ctx, i.side);
      const rule = REWARDS.find((r) => r.id === i.id && r.side === i.side);
      if (!rule || company) return fail('not_found');
      if (locked(rule, standing)) fail('wrong_state', { message: 'Cet avantage demande un niveau que vous n’avez pas encore.' });
      const entries = await ctx.tx.find('point', { accountId: ctx.me.id, side: i.side });
      const cost = priceIn(rule.points, i.side, loyalty(i.side, entries, ctx.now));
      if (balance(entries, ctx.now) < cost) fail('not_enough_points');
      const taken = await ctx.tx.find(
        'voucher',
        { accountId: ctx.me.id, kind: rule.id },
        { order: [['createdAt', 'desc']], limit: 1 },
      );
      if (again(rule, taken, ctx.now))
        fail('wrong_state', { message: `Cet avantage s’échange une fois tous les ${rule.everyDays} jours.` });
      if (rule.paidBy === 'partner' && !(await ctx.tx.find('benefit', { active: true, category: PARTNER[rule.id] })).length)
        fail('wrong_state', { message: 'Aucun partenaire n’a encore signé pour cet avantage.' });
      if (rule.paidBy === 'fund') {
        const fund = await fundTotals(ctx);
        if (!covers(fund.total, fund.promised, rule.cap)) fail('fund_empty');
      }
      const id = ctx.id();
      const cash = rule.id === 'commission';
      await spend(ctx, ctx.me.id, i.side, cost);
      await ctx.tx.insert('voucher', {
        id,
        accountId: ctx.me.id,
        kind: rule.id,
        cap: rule.cap,
        points: cost,
        code: rule.paidBy === 'partner' ? digits(8) : null,
        // Une part de prélèvement rendue s'ajoute aux revenus tout de suite ; les autres avantages attendent leur occasion.
        status: cash ? 'used' : 'active',
        rideId: null,
        cost: cash ? rule.cap : 0,
        createdAt: ctx.now,
        expiresAt: addMonths(ctx.now, rule.months),
      });
      if (cash) {
        await ctx.tx.insert('fund', { id: ctx.id(), rideId: null, voucherId: id, amount: -rule.cap, at: ctx.now });
        await ctx.tx.insert('ledger', {
          id: ctx.id(),
          driverId: ctx.me.id,
          rideId: null,
          kind: 'reward',
          amount: rule.cap,
          month: local(ctx.now).month,
          at: ctx.now,
        });
      }
      return { id };
    },
  }),
};
/** Famille d'offre partenaire dont dépend chaque avantage qu'un partenaire paie. */
const PARTNER: Partial<Record<RewardId, string>> = { charge: 'charge', wash: 'wash', checkup: 'upkeep' };
