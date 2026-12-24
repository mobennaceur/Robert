import { phone, validSiren } from '../../domain/compliance.ts';
import { CONSENTS, PREFERENCES } from '../../domain/params.ts';
import { DAY, iso, ms } from '../../domain/time.ts';
import type { Row } from '../../store/schema.ts';
import { fail } from '../errors.ts';
import { forget } from '../forget.ts';
import { audit, myClient, notifyOperators } from '../lib.ts';
import { type Ctx, op } from '../op.ts';
import { s } from '../schema.ts';

const SESSION_DAYS = 30;
export const email = () =>
  s.text({ max: 160, pattern: /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/, clean: (v) => v.toLowerCase(), label: 'Adresse e-mail' });
export const phoneField = () => s.text({ max: 24, clean: phone, label: 'Téléphone' });
const name = (label: string) => s.text({ max: 60, label });
const password = () => s.text({ min: 10, max: 200, label: 'Mot de passe (10 caractères au moins)' });

/** Empreinte du jeton : la base ne contient jamais le jeton lui-même. */
export async function tokenHash(token: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function openSession(ctx: Ctx, accountId: string, device: string) {
  const token = ctx.id() + ctx.id();
  const expiresAt = iso(ms(ctx.now) + SESSION_DAYS * DAY);
  await ctx.tx.insert('session', {
    id: await tokenHash(token),
    accountId,
    device: device.slice(0, 120),
    createdAt: ctx.now,
    expiresAt,
  });
  return { token, expiresAt };
}

/** Une session utilisée se prolonge : personne n'est déconnecté au milieu d'une course. Elle s'éteint après 30 jours sans ouverture. */
async function keepOpen(ctx: Ctx) {
  const session = ctx.sessionId ? await ctx.tx.get('session', ctx.sessionId) : null;
  if (!session || ms(session.expiresAt) - ms(ctx.now) > (SESSION_DAYS - 1) * DAY) return;
  await ctx.tx.update('session', session.id, { expiresAt: iso(ms(ctx.now) + SESSION_DAYS * DAY) });
}

export async function createClient(
  ctx: Ctx,
  id: string,
  kind: 'person' | 'company' | 'guest',
  extra: Partial<Row<'client'>> = {},
) {
  await ctx.tx.insert('client', {
    id,
    kind,
    company: null,
    siren: null,
    companyStatus: kind === 'company' ? 'pending' : null,
    preferences: PREFERENCES,
    consents: CONSENTS,
    originKind: null,
    originDriverId: null,
    originSince: null,
    invitedBy: null,
    favoriteDriverId: null,
    relayApproved: false,
    ...extra,
  });
}

export async function createAccount(
  ctx: Ctx,
  a: {
    firstName: string;
    lastName: string;
    phone?: string;
    email?: string;
    passwordHash?: string;
    roles: string[];
    fictional?: boolean;
  },
) {
  const id = ctx.id();
  await ctx.tx.insert('account', {
    id,
    email: a.email ?? null,
    phone: a.phone ?? null,
    firstName: a.firstName,
    lastName: a.lastName,
    passwordHash: a.passwordHash ?? null,
    roles: a.roles,
    status: 'active',
    fictional: a.fictional ?? false,
    createdAt: ctx.now,
  });
  return id;
}

/** Relie un nouveau client au chauffeur dont il a utilisé le lien. L'origine n'est fixée qu'à la première réservation. */
export async function invitation(ctx: Ctx, slug: string | undefined) {
  if (!slug) return {};
  const [driver] = await ctx.tx.find('driver', { slug }, { limit: 1 });
  return driver ? { invitedBy: driver.id, favoriteDriverId: driver.id } : {};
}

export const me = async (ctx: Ctx) => {
  const a = ctx.me;
  const client = await ctx.tx.get('client', a.id);
  const driver = await ctx.tx.get('driver', a.id);
  const favorite = client?.favoriteDriverId ? await ctx.tx.get('driver', client.favoriteDriverId) : undefined;
  const unread = await ctx.tx.find('notice', { accountId: a.id, read: false }, { limit: 100 });
  return {
    id: a.id,
    firstName: a.firstName,
    lastName: a.lastName,
    email: a.email,
    phone: a.phone,
    roles: a.roles as string[],
    fictional: a.fictional,
    client: client ?? null,
    favorite: favorite
      ? { id: favorite.id, slug: favorite.slug, name: favorite.displayName, relays: favorite.relayIds.length }
      : null,
    driver: driver
      ? { id: driver.id, slug: driver.slug, status: driver.status, name: driver.displayName, paused: driver.paused }
      : null,
    unread: unread.length,
  };
};

/** Services de notification des navigateurs. Toute autre adresse est refusée : le serveur ne doit pas écrire à n'importe quelle machine. */
const PUSH_SERVICES =
  /^https:\/\/([\w-]+\.)*(push\.apple\.com|fcm\.googleapis\.com|jmt17\.google\.com|push\.services\.mozilla\.com|notify\.windows\.com)\//;

export const accountOps = {
  'account.register': op({
    method: 'POST',
    path: '/v1/accounts',
    role: 'public',
    tag: 'Comptes',
    summary: 'Crée un compte client, entreprise ou chauffeur et ouvre une session.',
    input: s.obj({
      firstName: name('Prénom'),
      lastName: name('Nom'),
      phone: phoneField(),
      email: s.opt(email()),
      password: s.opt(password()),
      kind: s.oneOf(['person', 'company', 'driver']),
      company: s.opt(name('Raison sociale')),
      siren: s.opt(
        s.text({ max: 14, clean: (v) => (validSiren(v.replace(/\s/g, '')) ? v.replace(/\s/g, '') : null), label: 'SIREN' }),
      ),
      invitedBy: s.opt(s.text({ max: 80 })),
      device: s.opt(s.text({ max: 120 })),
    }),
    before: async ({ ports }, i) => {
      if (ports.mode === 'server' && (!i.email || !i.password))
        fail('invalid', { field: 'password', message: 'L’adresse e-mail et le mot de passe sont obligatoires.' });
      return i.password ? await ports.hash(i.password) : undefined;
    },
    run: async (ctx, i, passwordHash) => {
      if (i.email && (await ctx.tx.find('account', { email: i.email }, { limit: 1 }))[0]) fail('email_taken');
      if (i.kind === 'company' && (!i.company || !i.siren))
        fail('invalid', { field: 'siren', message: 'Indiquez la raison sociale et le SIREN de l’entreprise.' });
      const roles = i.kind === 'driver' ? ['driver'] : ['client'];
      const id = await createAccount(ctx, { ...i, passwordHash, roles });
      if (i.kind !== 'driver') {
        await createClient(ctx, id, i.kind, {
          company: i.company ?? null,
          siren: i.siren ?? null,
          ...(await invitation(ctx, i.invitedBy)),
        });
        if (i.kind === 'company') await notifyOperators(ctx, 'company', { company: i.company, about: id });
      }
      await audit(ctx, 'account.register', id, { kind: i.kind });
      return { accountId: id, ...(await openSession(ctx, id, i.device ?? 'Appareil')) };
    },
  }),
  'account.addRole': op({
    method: 'POST',
    path: '/v1/me/roles',
    role: 'user',
    tag: 'Comptes',
    summary: 'Ajoute l’espace client ou chauffeur à un compte existant.',
    input: s.obj({ role: s.oneOf(['client', 'driver']) }),
    run: async (ctx, i) => {
      const roles = new Set<string>(ctx.me.roles);
      roles.add(i.role);
      await ctx.tx.update('account', ctx.me.id, { roles: [...roles] });
      if (i.role === 'client' && !(await ctx.tx.get('client', ctx.me.id))) await createClient(ctx, ctx.me.id, 'person');
      return { roles: [...roles] };
    },
  }),
  'session.open': op({
    method: 'POST',
    path: '/v1/sessions',
    role: 'public',
    tag: 'Comptes',
    summary: 'Ouvre une session avec une adresse e-mail et un mot de passe.',
    input: s.obj({ email: email(), password: s.text({ max: 200 }), device: s.opt(s.text({ max: 120 })) }),
    run: async (ctx, i) => {
      const [a] = await ctx.tx.find('account', { email: i.email }, { limit: 1 });
      // Un compte inconnu coûte le même temps qu'un mauvais mot de passe : la réponse ne révèle pas les adresses inscrites.
      const ok = await ctx.ports.verify(i.password, a?.passwordHash ?? '');
      if (!a || !ok || a.status !== 'active') fail('bad_credentials');
      return { accountId: a.id, ...(await openSession(ctx, a.id, i.device ?? 'Appareil')) };
    },
  }),
  'session.close': op({
    method: 'POST',
    path: '/v1/sessions/close',
    role: 'user',
    tag: 'Comptes',
    summary: 'Ferme la session en cours, ou toutes les sessions du compte. L’appareil cité ne reçoit plus de notification.',
    input: s.obj({ everywhere: s.opt(s.bool()), endpoint: s.opt(s.text({ max: 600 })) }),
    run: async (ctx, i) => {
      const mine = await ctx.tx.find('session', { accountId: ctx.me.id });
      for (const x of mine) if (i.everywhere || x.id === ctx.sessionId) await ctx.tx.remove('session', x.id);
      for (const p of await ctx.tx.find('push', { accountId: ctx.me.id }))
        if (i.everywhere || p.endpoint === i.endpoint) await ctx.tx.remove('push', p.id);
      return { closed: true };
    },
  }),
  me: op({
    method: 'GET',
    path: '/v1/me',
    role: 'user',
    tag: 'Comptes',
    summary: 'Profil, espaces ouverts et notifications non lues.',
    // Prolonge la session, une fois par jour au plus.
    mode: 'light',
    input: s.obj({}),
    run: async (ctx) => {
      await keepOpen(ctx);
      return me(ctx);
    },
  }),
  'me.update': op({
    method: 'PATCH',
    path: '/v1/me',
    role: 'user',
    tag: 'Comptes',
    summary: 'Modifie l’identité et les coordonnées.',
    input: s.obj({
      firstName: s.opt(name('Prénom')),
      lastName: s.opt(name('Nom')),
      phone: s.opt(phoneField()),
      email: s.opt(email()),
    }),
    run: async (ctx, i) => {
      if (i.email && i.email !== ctx.me.email && (await ctx.tx.find('account', { email: i.email }, { limit: 1 }))[0])
        fail('email_taken');
      await ctx.tx.update('account', ctx.me.id, i);
      return { saved: true };
    },
  }),
  'me.password': op({
    method: 'PUT',
    path: '/v1/me/password',
    role: 'user',
    tag: 'Comptes',
    summary: 'Change le mot de passe et déconnecte les autres appareils du compte.',
    input: s.obj({ current: s.text({ max: 200, label: 'Mot de passe actuel' }), next: password() }),
    before: async ({ ports, actor }, i) => {
      if (!(await ports.verify(i.current, actor?.passwordHash ?? '')))
        fail('bad_credentials', { field: 'current', message: 'Le mot de passe actuel est incorrect.' });
      return ports.hash(i.next);
    },
    run: async (ctx, _i, passwordHash) => {
      await ctx.tx.update('account', ctx.me.id, { passwordHash });
      for (const x of await ctx.tx.find('session', { accountId: ctx.me.id }))
        if (x.id !== ctx.sessionId) await ctx.tx.remove('session', x.id);
      await audit(ctx, 'me.password', ctx.me.id);
      return { saved: true };
    },
  }),
  'me.client': op({
    method: 'PATCH',
    path: '/v1/me/client',
    role: 'client',
    tag: 'Comptes',
    summary: 'Préférences de voyage, consentements et accord pour le relais.',
    input: s.obj({
      music: s.opt(s.oneOf(['none', 'soft', 'any'])),
      talk: s.opt(s.oneOf(['quiet', 'any'])),
      temperature: s.opt(s.int(16, 28)),
      notes: s.opt(s.text({ min: 0, max: 300, lines: true })),
      offers: s.opt(s.bool()),
      sights: s.opt(s.bool()),
      relayApproved: s.opt(s.bool()),
      favoriteDriverId: s.opt(s.text({ max: 40 })),
    }),
    run: async (ctx, i) => {
      const c = await myClient(ctx, true);
      const { offers, sights, relayApproved, favoriteDriverId, ...preferences } = i;
      const patch: Partial<Row<'client'>> = { preferences: { ...c.preferences, ...preferences } };
      if (offers !== undefined || sights !== undefined)
        patch.consents = {
          ...c.consents,
          ...(offers === undefined ? {} : { offers }),
          ...(sights === undefined ? {} : { sights }),
          at: ctx.now,
        };
      if (relayApproved !== undefined) patch.relayApproved = relayApproved;
      if (favoriteDriverId) patch.favoriteDriverId = (await ctx.tx.get('driver', favoriteDriverId))?.id ?? fail('not_found');
      await ctx.tx.update('client', c.id, patch);
      return { saved: true };
    },
  }),
  'me.export': op({
    method: 'GET',
    path: '/v1/me/export',
    role: 'user',
    tag: 'Comptes',
    summary: 'Copie de toutes les données de la personne, au format JSON (droit à la portabilité).',
    // Chaque export est inscrit au journal.
    mode: 'light',
    input: s.obj({}),
    run: async (ctx) => {
      const id = ctx.me.id;
      const { passwordHash: _hidden, ...account } = ctx.me;
      const one = async (t: 'client' | 'driver') => (await ctx.tx.get(t, id)) ?? null;
      await audit(ctx, 'me.export', id);
      return {
        exportedAt: ctx.now,
        account,
        client: await one('client'),
        places: await ctx.tx.find('place', { clientId: id }),
        rides: [...(await ctx.tx.find('ride', { clientId: id })), ...(await ctx.tx.find('ride', { driverId: id }))],
        points: await ctx.tx.find('point', { accountId: id }),
        vouchers: await ctx.tx.find('voucher', { accountId: id }),
        shares: await ctx.tx.find('share', { accountId: id }),
        alarms: await ctx.tx.find('alarm', { accountId: id }),
        incidents: await ctx.tx.find('incident', { accountId: id }),
        driver: await one('driver'),
        vehicles: await ctx.tx.find('vehicle', { driverId: id }),
        documents: await ctx.tx.find('document', { driverId: id }),
        trips: await ctx.tx.find('trip', { driverId: id }),
        drivingEvents: await ctx.tx.find('motion', { driverId: id }),
        expenses: await ctx.tx.find('expense', { driverId: id }),
        elsewhere: await ctx.tx.find('elsewhere', { driverId: id }),
        upkeep: await ctx.tx.find('upkeep', { driverId: id }),
        shifts: await ctx.tx.find('shift', { driverId: id }),
        ledger: await ctx.tx.find('ledger', { driverId: id }),
        invoices: await ctx.tx.find('invoice', { driverId: id }),
        notices: await ctx.tx.find('notice', { accountId: id }),
      };
    },
  }),
  'me.delete': op({
    method: 'DELETE',
    path: '/v1/me',
    role: 'user',
    tag: 'Comptes',
    summary: 'Supprime le compte et les données personnelles. Seules les factures restent, pour la durée légale de conservation.',
    input: s.obj({ confirm: s.oneOf(['SUPPRIMER']) }),
    run: async (ctx) => {
      const id = ctx.me.id;
      const open = await ctx.tx.find(
        'ride',
        { clientId: id, status: { in: ['requested', 'confirmed', 'approaching', 'arrived', 'onboard'] } },
        { limit: 1 },
      );
      const driving = await ctx.tx.find(
        'ride',
        { driverId: id, status: { in: ['confirmed', 'approaching', 'arrived', 'onboard'] } },
        { limit: 1 },
      );
      if (open[0] || driving[0])
        fail('wrong_state', { message: 'Terminez ou annulez vos courses en cours avant de supprimer le compte.' });
      await forget(ctx, id);
      await audit(ctx, 'me.delete', id);
      return { deleted: true };
    },
  }),
  'places.list': op({
    method: 'GET',
    path: '/v1/places',
    role: 'client',
    tag: 'Comptes',
    summary: 'Adresses enregistrées.',
    input: s.obj({}),
    run: (ctx) => ctx.tx.find('place', { clientId: ctx.me.id }, { order: [['label', 'asc']] }),
  }),
  'places.save': op({
    method: 'POST',
    path: '/v1/places',
    role: 'client',
    tag: 'Comptes',
    summary: 'Enregistre une adresse, 20 au maximum.',
    input: s.obj({
      id: s.opt(s.text({ max: 40 })),
      label: name('Nom de l’adresse'),
      address: s.text({ max: 200 }),
      lat: s.num(-90, 90),
      lon: s.num(-180, 180),
    }),
    run: async (ctx, { id, ...place }) => {
      const mine = await ctx.tx.find('place', { clientId: ctx.me.id });
      if (id && mine.some((p) => p.id === id)) await ctx.tx.update('place', id, place);
      else if (mine.length >= 20) fail('invalid', { message: 'Vous avez déjà 20 adresses enregistrées.' });
      else await ctx.tx.insert('place', { id: ctx.id(), clientId: ctx.me.id, ...place });
      return { saved: true };
    },
  }),
  'places.remove': op({
    method: 'DELETE',
    path: '/v1/places/{id}',
    role: 'client',
    tag: 'Comptes',
    summary: 'Supprime une adresse enregistrée.',
    input: s.obj({ id: s.text({ max: 40 }) }),
    run: async (ctx, i) => {
      const p = await ctx.tx.get('place', i.id);
      if (p?.clientId === ctx.me.id) await ctx.tx.remove('place', i.id);
      return { removed: true };
    },
  }),
  'notices.list': op({
    method: 'GET',
    path: '/v1/notices',
    role: 'user',
    tag: 'Notifications',
    summary: 'Cinquante dernières notifications.',
    input: s.obj({}),
    run: (ctx) => ctx.tx.find('notice', { accountId: ctx.me.id }, { order: [['at', 'desc']], limit: 50 }),
  }),
  'notices.read': op({
    method: 'POST',
    path: '/v1/notices/read',
    role: 'user',
    tag: 'Notifications',
    summary: 'Marque les notifications comme lues.',
    mode: 'light',
    input: s.obj({}),
    run: async (ctx) => {
      for (const n of await ctx.tx.find('notice', { accountId: ctx.me.id, read: false }))
        await ctx.tx.update('notice', n.id, { read: true });
      return { read: true };
    },
  }),
  'push.save': op({
    method: 'POST',
    path: '/v1/push',
    role: 'user',
    tag: 'Notifications',
    summary: 'Enregistre un appareil pour les notifications système.',
    input: s.obj({
      endpoint: s.text({ max: 600, pattern: PUSH_SERVICES }),
      p256dh: s.text({ max: 200 }),
      auth: s.text({ max: 60 }),
    }),
    run: async (ctx, i) => {
      // Un téléphone n'est lié qu'au dernier compte ouvert : l'ancien n'y affiche plus rien.
      for (const p of await ctx.tx.find('push', { endpoint: i.endpoint })) await ctx.tx.remove('push', p.id);
      await ctx.tx.insert('push', {
        id: ctx.id(),
        accountId: ctx.me.id,
        endpoint: i.endpoint,
        keys: { p256dh: i.p256dh, auth: i.auth },
        createdAt: ctx.now,
      });
      return { saved: true };
    },
  }),
};
