import { addMonths, HOUR, iso, ms } from '../../domain/time.ts';
import { CATEGORIES, type Category, canMove, type IncidentStatus, KEEP, PROCEDURES } from '../../safe/incidents.ts';
import { SHARE_AFTER_MS, snapshotOf } from '../../safe/share.ts';
import type { Row } from '../../store/schema.ts';
import { fail } from '../errors.ts';
import { audit, must, notify, notifyOperators, type Ride } from '../lib.ts';
import { type Ctx, op } from '../op.ts';
import { s } from '../schema.ts';

const id = () => s.text({ max: 40 });
const roleIn = (ctx: Ctx, ride: Pick<Ride, 'clientId' | 'driverId'>) =>
  ride.clientId === ctx.me.id ? 'client' : ride.driverId === ctx.me.id ? 'driver' : null;
const MOVING = ['confirmed', 'approaching', 'arrived', 'onboard'];
const PROOF = /^data:(image\/(jpeg|png|webp)|application\/pdf);base64,/;

/** Ce qui est joint d'office à un dossier : la course telle qu'elle s'est passée, sans le numéro de téléphone de l'autre personne. */
const contextOf = (r: Ride) => ({
  number: r.number,
  from: r.from,
  to: r.to,
  times: r.times,
  price: r.price,
  car: r.driverCard ? { model: r.driverCard.car, color: r.driverCard.color, plate: r.driverCard.plate } : null,
  driver: r.driverCard?.name ?? null,
  safety: r.safety ?? null,
});

const publicShare = (sh: Row<'share'>) => ({
  id: sh.id,
  rideId: sh.rideId,
  name: sh.name,
  seenAt: sh.seenAt,
  createdAt: sh.createdAt,
});
async function openShare(ctx: Ctx, token: string) {
  const share = await ctx.tx.get('share', token);
  if (!share || share.revoked || share.expiresAt <= ctx.now) return fail('not_found', { message: 'Ce partage est terminé.' });
  return share;
}
const views = (
  rows: Row<'incident'>[],
  notes: Row<'incidentNote'>[],
  proofs: Pick<Row<'proof'>, 'id' | 'incidentId' | 'name' | 'at'>[],
) =>
  rows.map((r) => ({
    ...r,
    label: PROCEDURES[r.category as Category].label,
    steps: PROCEDURES[r.category as Category].steps,
    notes: notes.filter((n) => n.incidentId === r.id),
    proofs: proofs.filter((p) => p.incidentId === r.id),
  }));
async function dossiers(ctx: Ctx, rows: Row<'incident'>[]) {
  const ids = rows.map((r) => r.id);
  if (!ids.length) return [];
  const notes = await ctx.tx.find('incidentNote', { incidentId: { in: ids } }, { order: [['at', 'asc']] });
  const proofs = await ctx.tx.find('proof', { incidentId: { in: ids } }, { only: ['id', 'incidentId', 'name', 'at'] });
  return views(rows, notes, proofs);
}

export const safeOps = {
  'safe.share': op({
    method: 'POST',
    path: '/v1/rides/{id}/shares',
    role: 'user',
    tag: 'Protection',
    summary: 'Crée un lien de suivi pour un proche. Il montre la course en cours, puis s’éteint trente minutes après l’arrivée.',
    input: s.obj({ id: id(), name: s.text({ max: 40, label: 'Nom du proche' }) }),
    run: async (ctx, i) => {
      const ride = await must(ctx, 'ride', i.id);
      if (!roleIn(ctx, ride)) fail('not_found');
      if (!MOVING.includes(ride.status)) fail('wrong_state', { message: 'Une course terminée ne se partage plus.' });
      const mine = await ctx.tx.find('share', { rideId: ride.id, accountId: ctx.me.id, revoked: false });
      if (mine.length >= 5) fail('invalid', { message: 'Cinq proches au maximum pour une course.' });
      const share = {
        // Deux tirages : le lien vaut autorisation, il doit être impossible à deviner.
        id: ctx.id() + ctx.id(),
        rideId: ride.id,
        accountId: ctx.me.id,
        name: i.name,
        revoked: false,
        seenAt: null,
        createdAt: ctx.now,
        expiresAt: iso(ms(ride.pickupAt) + ride.durationS * 1000 + 6 * HOUR),
      };
      await ctx.tx.insert('share', share);
      return publicShare(share);
    },
  }),
  'safe.unshare': op({
    method: 'DELETE',
    path: '/v1/shares/{id}',
    role: 'user',
    tag: 'Protection',
    summary: 'Coupe un partage. Le lien ne montre plus rien.',
    input: s.obj({ id: s.text({ max: 80 }) }),
    run: async (ctx, i) => {
      const share = await must(ctx, 'share', i.id, true);
      if (share.accountId !== ctx.me.id) fail('not_found');
      await ctx.tx.update('share', share.id, { revoked: true });
      return { revoked: true };
    },
  }),
  'safe.watch': op({
    method: 'GET',
    path: '/v1/public/shares/{id}',
    role: 'public',
    tag: 'Protection',
    summary: 'Course partagée, vue par un proche : trajet, voiture, prénom du chauffeur, progression et heure d’arrivée.',
    input: s.obj({ id: s.text({ min: 40, max: 80 }) }),
    run: async (ctx, i) => {
      const share = await openShare(ctx, i.id);
      const ride = await must(ctx, 'ride', share.rideId);
      const live = ctx.ports.live?.follow(share.accountId) ?? null;
      const now = live && live.ride.id === ride.id ? snapshotOf({ realm: 'real', ...live }) : null;
      const who = await ctx.tx.get('account', share.accountId);
      return {
        for: share.name,
        who: who?.firstName ?? '',
        now,
        ended: ['completed', 'cancelled', 'noshow', 'taxi'].includes(ride.status) ? ride.status : null,
      };
    },
  }),
  'safe.seen': op({
    method: 'POST',
    path: '/v1/public/shares/{id}/seen',
    role: 'public',
    tag: 'Protection',
    summary: 'Le proche a ouvert le suivi, ou vu l’alerte. La personne à bord le sait aussitôt.',
    mode: 'light',
    input: s.obj({ id: s.text({ min: 40, max: 80 }) }),
    run: async (ctx, i) => {
      const share = await openShare(ctx, i.id);
      if (!share.seenAt) await ctx.tx.update('share', share.id, { seenAt: ctx.now });
      const [open] = await ctx.tx.find(
        'alarm',
        { rideId: share.rideId, accountId: share.accountId, closedAt: null },
        { limit: 1 },
      );
      if (open && !open.seen.some((x: { name: string }) => x.name === share.name))
        await ctx.tx.update('alarm', open.id, { seen: [...open.seen, { name: share.name, at: ctx.now }] });
      ctx.ports.live?.seen(share.accountId, share.name);
      ctx.events.push({ accountId: share.accountId, kind: 'share', rideId: share.rideId });
      return { name: share.name, rideId: share.rideId };
    },
  }),
  'safe.overview': op({
    method: 'GET',
    path: '/v1/safe',
    role: 'user',
    tag: 'Protection',
    summary: 'Partages de la course en cours, alertes passées et dossiers ouverts par la personne.',
    input: s.obj({}),
    run: async (ctx) => {
      const shares = await ctx.tx.find('share', { accountId: ctx.me.id, revoked: false, expiresAt: { gt: ctx.now } });
      const alarms = await ctx.tx.find('alarm', { accountId: ctx.me.id }, { order: [['openedAt', 'desc']], limit: 20 });
      const incidents = await ctx.tx.find('incident', { accountId: ctx.me.id }, { order: [['createdAt', 'desc']], limit: 50 });
      return { shares: shares.map(publicShare), alarms, incidents: await dossiers(ctx, incidents) };
    },
  }),
  'incidents.create': op({
    method: 'POST',
    path: '/v1/incidents',
    role: 'user',
    tag: 'Protection',
    summary:
      'Déclare un incident. La course, ses horaires et ses vérifications sont joints ; une mise à l’écart prend effet aussitôt si la situation l’exige.',
    input: s.obj({
      category: s.oneOf(CATEGORIES),
      rideId: s.opt(id()),
      text: s.text({ min: 3, max: 2_000, lines: true, label: 'Ce qui s’est passé' }),
    }),
    run: async (ctx, i) => {
      const rule = PROCEDURES[i.category];
      const ride = i.rideId ? await must(ctx, 'ride', i.rideId) : null;
      const role = ride ? roleIn(ctx, ride) : ctx.me.roles.includes('driver') ? 'driver' : 'client';
      if (!role) return fail('not_found');
      if (!rule.who.includes(role)) fail('invalid', { field: 'category', message: 'Cette catégorie ne vous concerne pas.' });
      const newId = ctx.id();
      const row: Row<'incident'> = {
        id: newId,
        number: `S${ctx.now.slice(2, 10).replaceAll('-', '')}-${newId.slice(0, 4).toUpperCase()}`,
        rideId: ride?.id ?? null,
        accountId: ctx.me.id,
        role,
        category: i.category,
        severity: rule.severity,
        text: i.text,
        status: 'received',
        dueAt: iso(ms(ctx.now) + rule.answerH * HOUR),
        context: ride ? contextOf(ride) : {},
        outcome: null,
        createdAt: ctx.now,
        updatedAt: ctx.now,
      };
      await ctx.tx.insert('incident', row);
      if (rule.apart && ride?.driverId) await keepApart(ctx, ride.clientId, ride.driverId, newId);
      await notifyOperators(ctx, 'incident', { number: row.number, label: rule.label, severity: rule.severity }, ride?.id);
      await audit(ctx, 'incident.create', newId, { category: i.category });
      return (await dossiers(ctx, [row]))[0];
    },
  }),
  'incidents.add': op({
    method: 'POST',
    path: '/v1/incidents/{id}/notes',
    role: 'user',
    tag: 'Protection',
    summary: 'Ajoute un message ou une pièce à un dossier : photo ou PDF, 1,5 Mo au maximum, cinq pièces.',
    input: s.obj({
      id: id(),
      text: s.opt(s.text({ max: 2_000, lines: true })),
      proof: s.opt(s.obj({ name: s.text({ max: 120 }), content: s.text({ max: 2_100_000, pattern: PROOF, label: 'Pièce' }) })),
    }),
    run: async (ctx, i) => {
      const row = await must(ctx, 'incident', i.id, true);
      const team = ctx.me.roles.includes('operator');
      if (row.accountId !== ctx.me.id && !team) fail('not_found');
      if (i.text)
        await ctx.tx.insert('incidentNote', {
          id: ctx.id(),
          incidentId: row.id,
          author: row.accountId === ctx.me.id ? 'person' : 'team',
          kind: 'message',
          text: i.text,
          at: ctx.now,
        });
      if (i.proof) {
        if ((await ctx.tx.find('proof', { incidentId: row.id }, { only: ['id'] })).length >= 5)
          fail('invalid', { message: 'Cinq pièces au maximum.' });
        await ctx.tx.insert('proof', {
          id: ctx.id(),
          incidentId: row.id,
          name: i.proof.name,
          content: i.proof.content,
          at: ctx.now,
        });
      }
      // Un dossier clos se rouvre quand la personne y ajoute quelque chose.
      const status = row.status === 'closed' || row.status === 'waiting' ? 'review' : row.status;
      await ctx.tx.update('incident', row.id, { status, updatedAt: ctx.now });
      return (await dossiers(ctx, [{ ...row, status, updatedAt: ctx.now }]))[0];
    },
  }),
  'ops.incidents': op({
    method: 'GET',
    path: '/v1/ops/incidents',
    role: 'operator',
    tag: 'Pilotage',
    summary: 'Dossiers de sécurité, les plus graves et les plus urgents d’abord.',
    input: s.obj({}),
    run: async (ctx) => {
      const rows = await ctx.tx.find('incident', {}, { order: [['createdAt', 'desc']], limit: 200 });
      const open = (r: Row<'incident'>) => (r.status === 'closed' ? 1 : 0);
      rows.sort((a, b) => open(a) - open(b) || b.severity - a.severity || a.dueAt.localeCompare(b.dueAt));
      return dossiers(ctx, rows);
    },
  }),
  'ops.incident': op({
    method: 'POST',
    path: '/v1/ops/incidents/{id}',
    role: 'operator',
    tag: 'Pilotage',
    summary: 'Fait avancer un dossier : étude, question à la personne, clôture motivée. Chaque passage est daté et conservé.',
    input: s.obj({
      id: id(),
      status: s.oneOf(['review', 'waiting', 'closed']),
      text: s.text({ max: 2_000, lines: true }),
      /** Rend possible la mise en relation des deux personnes, si le dossier le justifie. */
      reunite: s.opt(s.bool()),
    }),
    run: async (ctx, i) => {
      const row = await must(ctx, 'incident', i.id, true);
      if (!canMove(row.status as IncidentStatus, i.status)) fail('wrong_state');
      await ctx.tx.update('incident', row.id, {
        status: i.status,
        outcome: i.status === 'closed' ? i.text : row.outcome,
        updatedAt: ctx.now,
      });
      await ctx.tx.insert('incidentNote', {
        id: ctx.id(),
        incidentId: row.id,
        author: 'team',
        kind: i.status,
        text: i.text,
        at: ctx.now,
      });
      if (i.reunite) for (const a of await ctx.tx.find('apart', { incidentId: row.id })) await ctx.tx.remove('apart', a.id);
      await audit(ctx, 'ops.incident', row.id, { status: i.status, reunite: !!i.reunite });
      await notify(ctx, row.accountId, 'incident_answer', { number: row.number, text: i.text }, row.rideId ?? undefined);
      return { status: i.status };
    },
  }),
};

async function keepApart(ctx: Ctx, clientId: string, driverId: string, incidentId: string) {
  const pair = `${clientId}|${driverId}`;
  if (!(await ctx.tx.get('apart', pair))) await ctx.tx.insert('apart', { id: pair, clientId, driverId, incidentId, at: ctx.now });
}
/** Personnes qu'une déclaration sépare de celle-ci, sous la forme attendue par la carte. */
export async function apartFrom(ctx: Ctx, accountId: string): Promise<string[]> {
  const rows = [
    ...(await ctx.tx.find('apart', { clientId: accountId })),
    ...(await ctx.tx.find('apart', { driverId: accountId })),
  ];
  return rows.map((r) => r.id);
}

/** Fin d'un partage à l'arrivée, puis effacement des pièces et des dossiers au terme de leur durée de conservation. */
export async function tidySafety(ctx: Ctx) {
  const old = await ctx.tx.find(
    'incident',
    { status: 'closed', updatedAt: { lt: addMonths(ctx.now, -KEEP.proofsMonths) } },
    { only: ['id', 'updatedAt'], limit: 200 },
  );
  for (const i of old) {
    for (const p of await ctx.tx.find('proof', { incidentId: i.id }, { only: ['id'] })) await ctx.tx.remove('proof', p.id);
    if (i.updatedAt >= addMonths(ctx.now, -KEEP.fileMonths)) continue;
    for (const n of await ctx.tx.find('incidentNote', { incidentId: i.id }, { only: ['id'] }))
      await ctx.tx.remove('incidentNote', n.id);
    for (const a of await ctx.tx.find('apart', { incidentId: i.id }, { only: ['id'] })) await ctx.tx.remove('apart', a.id);
    await ctx.tx.remove('incident', i.id);
  }
}
export async function endShares(ctx: Ctx, rideId: string) {
  const until = iso(ms(ctx.now) + SHARE_AFTER_MS);
  for (const sh of await ctx.tx.find('share', { rideId, revoked: false }))
    if (sh.expiresAt > until) await ctx.tx.update('share', sh.id, { expiresAt: until });
}
