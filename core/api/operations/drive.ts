import { DAY, iso, ms } from '../../domain/time.ts';
import type { DriveEvent } from '../../drive/events.ts';
import { CLASSES, ENOUGH_KM, type Exposure, merge, PARTS, SCORE_DAYS, score } from '../../drive/score.ts';
import type { Drive } from '../../drive/session.ts';
import type { LngLat } from '../../live/grid.ts';
import { fail } from '../errors.ts';
import { audit, must, myDriver, notify } from '../lib.ts';
import { type Ctx, op } from '../op.ts';
import { s } from '../schema.ts';
import { asEvent, counted, type DriveRow, driving, refreshStanding } from '../standing.ts';

const KINDS = ['brake', 'start', 'turn', 'speed'] as const;
/** Raisons qu'un chauffeur peut donner. Une contestation retire l'événement du calcul aussitôt, en attendant la réponse. */
export const CONTEST = ['danger', 'passenger', 'phone', 'limit', 'gps', 'other'] as const;
const KEEP_DAYS = 180;

const eventView = (e: DriveRow) => ({
  id: e.id,
  kind: e.kind,
  at: e.at,
  lat: e.lat,
  lon: e.lon,
  peak: e.peak,
  seconds: e.seconds,
  speed: e.speed,
  allowed: e.allowed,
  sure: e.sure,
  status: e.status,
  reason: e.reason,
  answer: e.answer,
});

/** Enregistre une conduite analysée dans le téléphone. Le tracé n'arrive jamais jusqu'ici. */
export async function recordDrive(ctx: Ctx, driverId: string, d: Drive, rideId: string | null, source: string): Promise<string> {
  const id = ctx.id();
  await ctx.tx.insert('trip', {
    id,
    driverId,
    rideId,
    startedAt: iso(d.startedAt),
    endedAt: iso(d.endedAt),
    exposure: d.exposure,
    score: score(d.exposure, d.events).value,
    source,
  });
  for (const e of d.events)
    await ctx.tx.insert('motion', {
      id: ctx.id(),
      tripId: id,
      driverId,
      kind: e.kind,
      at: iso(e.t),
      // La rue suffit pour se souvenir : la position est arrondie à une dizaine de mètres.
      lat: Math.round(e.lat * 1e4) / 1e4,
      lon: Math.round(e.lon * 1e4) / 1e4,
      peak: e.peak,
      seconds: e.seconds,
      weight: e.weight,
      speed: e.from,
      allowed: e.limit,
      sure: e.sure,
      status: e.status,
      reason: null,
      answer: null,
      reviewedAt: null,
    });
  await refreshStanding(ctx, driverId);
  return id;
}

export const driveOps = {
  'drive.record': op({
    method: 'POST',
    path: '/v1/driver/trips',
    role: 'driver',
    tag: 'Conduite',
    summary:
      'Enregistre une conduite analysée par le téléphone : distances, durées et événements. Le tracé GPS n’est pas envoyé.',
    input: s.obj({
      rideId: s.opt(s.text({ max: 40 })),
      startedAt: s.when(),
      endedAt: s.when(),
      exposure: s.obj({
        meters: s.num(0, 1_500_000),
        movingS: s.num(0, 90_000),
        knownS: s.num(0, 90_000),
        surge: s.num(0, 1e7),
        touches: s.int(0, 5_000),
        trips: s.int(1, 1),
      }),
      events: s.list(
        s.obj({
          kind: s.oneOf(KINDS),
          t: s.num(0, 1e14),
          lon: s.num(-180, 180),
          lat: s.num(-90, 90),
          peak: s.num(0, 200),
          seconds: s.num(0, 20_000),
          weight: s.int(0, 100_000),
          from: s.num(0, 300),
          limit: s.orNull(s.num(5, 130)),
          sure: s.bool(),
          status: s.oneOf(['counted', 'spared']),
        }),
        400,
      ),
    }),
    run: async (ctx, i) => {
      const driver = await myDriver(ctx, true);
      const [from, to] = [ms(i.startedAt), ms(i.endedAt)];
      const { exposure } = i;
      // Une conduite impossible n'entre pas : plus de temps que l'horloge, ou plus de 130 km/h de moyenne.
      if (
        to <= from ||
        to > ms(ctx.now) + 60_000 ||
        exposure.movingS > (to - from) / 1000 + 5 ||
        exposure.knownS > exposure.movingS + 1
      )
        fail('invalid', { message: 'Cette conduite n’est pas cohérente.' });
      if (exposure.movingS && exposure.meters / exposure.movingS > 37)
        fail('invalid', { message: 'Cette conduite n’est pas cohérente.' });
      if (i.rideId) {
        const ride = await must(ctx, 'ride', i.rideId);
        if (ride.driverId !== driver.id) fail('not_found');
        if ((await ctx.tx.find('trip', { rideId: ride.id }, { limit: 1 })).length) return { saved: false, id: null };
      }
      const events = i.events.map((e) => ({ ...e, seconds: Math.round(e.seconds), from: Math.round(e.from) })) as DriveEvent[];
      const id = await recordDrive(ctx, driver.id, { exposure, events, startedAt: from, endedAt: to }, i.rideId ?? null, 'phone');
      return { saved: true, id };
    },
  }),
  'drive.limits': op({
    method: 'GET',
    path: '/v1/driver/limits',
    role: 'driver',
    tag: 'Conduite',
    summary:
      'Limitations de vitesse du trajet en cours, segment par segment. Le service reçoit le trajet prévu, jamais la trace du chauffeur.',
    input: s.obj({}),
    before: async ({ ports, actor }) => {
      const ride = actor && ports.live?.follow(actor.id)?.ride;
      const { limits } = ports;
      if (!ride || !limits) return null;
      const { line } = ride.state === 'approach' && ride.approach ? ride.approach : (ride.guide ?? ride.route);
      try {
        // La limitation d'un segment est celle de son milieu : aux carrefours, une extrémité appartient à deux rues.
        const middles = line.slice(1).map((p, i): LngLat => [(line[i][0] + p[0]) / 2, (line[i][1] + p[1]) / 2]);
        return { line, limits: middles.length > 1 ? await limits.along(middles) : [] };
      } catch (error) {
        ports.log('warn', 'limitations indisponibles', { error });
        return { line, limits: [] };
      }
    },
    run: async (ctx, _, found) => ({
      connected: !!ctx.ports.limits,
      source: found?.limits.find((l) => l)?.source ?? null,
      line: found?.line ?? [],
      /** Zéro : rue sans valeur documentée. */
      kmh: (found?.limits ?? []).map((l) => (l?.sure === 'documented' ? l.kmh : 0)),
    }),
  }),
  'drive.score': op({
    method: 'GET',
    path: '/v1/driver/score',
    role: 'driver',
    tag: 'Conduite',
    summary: 'Score de conduite, fourchette, détail, évolution, événements et conseil chiffré.',
    input: s.obj({}),
    run: async (ctx) => {
      const driver = await myDriver(ctx);
      const { trips, events, exposure, score: now } = await driving(ctx, driver.id);
      // Évolution : le score de chaque semaine, calculé sur les seules conduites de cette semaine.
      const weeks = Array.from({ length: 8 }, (_, k) => {
        const [from, to] = [ms(ctx.now) - (8 - k) * 7 * DAY, ms(ctx.now) - (7 - k) * 7 * DAY];
        const mine = trips.filter((t) => ms(t.startedAt) >= from && ms(t.startedAt) < to);
        if (!mine.length) return null;
        const ids = new Set(mine.map((t) => t.id));
        const e = merge(mine.map((t) => t.exposure as Exposure));
        const one = score(e, events.filter((x) => ids.has(x.tripId)).map(asEvent));
        return { from: iso(from), value: one.value, low: one.low, high: one.high, km: one.km };
      }).filter((w) => w !== null);
      return {
        score: now,
        exposure,
        days: SCORE_DAYS,
        enoughKm: ENOUGH_KM,
        weeks,
        trips: trips.length,
        /** Dernières conduites, chacune avec son propre score : une course se juge seule, le score se juge sur deux mois. */
        last: trips
          .slice(-8)
          .reverse()
          .map((t) => ({
            id: t.id,
            rideId: t.rideId,
            at: t.startedAt,
            km: Math.round((t.exposure as Exposure).meters / 100) / 10,
            score: t.score,
            events: events.filter((e) => e.tripId === t.id && counted(e)).length,
          })),
        events: events.slice(0, 40).map(eventView),
        rules: { parts: PARTS, classes: CLASSES },
      };
    },
  }),
  'drive.contest': op({
    method: 'POST',
    path: '/v1/driver/events/{id}/contest',
    role: 'driver',
    tag: 'Conduite',
    summary: 'Conteste un événement de conduite. Il cesse aussitôt de compter ; une personne répond ensuite.',
    input: s.obj({ id: s.text({ max: 40 }), reason: s.oneOf(CONTEST), text: s.opt(s.text({ max: 400, lines: true })) }),
    run: async (ctx, i) => {
      const driver = await myDriver(ctx, true);
      const e = await must(ctx, 'motion', i.id, true);
      if (e.driverId !== driver.id) fail('not_found');
      if (e.status !== 'counted')
        fail('wrong_state', { message: 'Cet événement ne compte pas, ou une réponse a déjà été donnée.' });
      await ctx.tx.update('motion', e.id, { status: 'contested', reason: i.text ? `${i.reason} : ${i.text}` : i.reason });
      return { standing: await refreshStanding(ctx, driver.id) };
    },
  }),
  'ops.contests': op({
    method: 'GET',
    path: '/v1/ops/contests',
    role: 'operator',
    tag: 'Pilotage',
    summary: 'Événements de conduite contestés, en attente d’une réponse.',
    input: s.obj({}),
    run: async (ctx) =>
      (await ctx.tx.find('motion', { status: 'contested' }, { order: [['at', 'asc']], limit: 200 })).map((e) => ({
        ...eventView(e),
        driverId: e.driverId,
      })),
  }),
  'ops.contest': op({
    method: 'POST',
    path: '/v1/ops/contests/{id}',
    role: 'operator',
    tag: 'Pilotage',
    summary: 'Répond à une contestation : retire l’événement ou le maintient, avec une explication.',
    input: s.obj({ id: s.text({ max: 40 }), keep: s.bool(), answer: s.text({ max: 400, lines: true }) }),
    run: async (ctx, i) => {
      const e = await must(ctx, 'motion', i.id, true);
      if (e.status !== 'contested') fail('wrong_state');
      await ctx.tx.update('motion', e.id, { status: i.keep ? 'kept' : 'removed', answer: i.answer, reviewedAt: ctx.now });
      await audit(ctx, 'ops.contest', e.id, { keep: i.keep });
      await notify(ctx, e.driverId, 'contest', { answer: i.answer, kept: i.keep });
      return { standing: await refreshStanding(ctx, e.driverId) };
    },
  }),
};

/** Efface les conduites de plus de six mois, avec leurs événements : elles ne comptent plus depuis longtemps. */
export async function forgetDrives(ctx: Ctx) {
  const before = iso(ms(ctx.now) - KEEP_DAYS * DAY);
  for (const t of await ctx.tx.find('trip', { endedAt: { lt: before } }, { only: ['id'], limit: 200 })) {
    for (const e of await ctx.tx.find('motion', { tripId: t.id }, { only: ['id'] })) await ctx.tx.remove('motion', e.id);
    await ctx.tx.remove('trip', t.id);
  }
}
