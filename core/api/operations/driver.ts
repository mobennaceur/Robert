import { DOCUMENTS, type DocumentKind, missing, nextExpiry, plate, validSiren } from '../../domain/compliance.ts';
import { PARAMS } from '../../domain/params.ts';
import { defaultWeekly } from '../../domain/schedule.ts';
import { local } from '../../domain/time.ts';
import type { Row } from '../../store/schema.ts';
import { fail } from '../errors.ts';
import { audit, type Driver, myDriver, notifyOperators, vehicleOf } from '../lib.ts';
import { type Ctx, op } from '../op.ts';
import { s } from '../schema.ts';
import { address } from './booking.ts';

const text = (label: string, max = 120) => s.text({ max, label });
const cents = (max: number, label?: string) => s.int(0, max, label);
const slots = () => s.list(s.list(s.int(0, 1_620), 2), 4);

/** Adresse courte et lisible, propre à chaque chauffeur : prénom, puis quelques caractères. */
const slugFor = (name: string, seed: string) =>
  `${name
    .normalize('NFD')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase()
    .slice(0, 24)}-${seed.slice(0, 4)}`;

const emptyDriver = (ctx: Ctx, name: string): Row<'driver'> => ({
  id: ctx.me.id,
  slug: slugFor(name || 'chauffeur', ctx.id()),
  displayName: name,
  legalName: '',
  legalForm: 'company',
  siren: '',
  vatRegime: 'normal',
  vtcCard: '',
  registryNumber: '',
  address: '',
  base: null,
  status: 'draft',
  statusReason: null,
  bio: '',
  payLink: null,
  acceptsNetwork: true,
  paused: false,
  tariff: { ...PARAMS.defaultTariff },
  weekly: defaultWeekly(),
  exceptions: {},
  relayIds: [],
  position: null,
  usualHourly: null,
  commitment: null,
  remote: false,
  lastServedAt: null,
  standing: null,
  socialRate: null,
  createdAt: ctx.now,
});

const docsOf = (ctx: Ctx, driverId: string) => ctx.tx.find('document', { driverId });
const today = (ctx: Ctx) => local(ctx.now).date;

/** Le professionnel : dossier, véhicule, tarif, horaires, confrères et position. */
export const driverOps = {
  'driver.get': op({
    method: 'GET',
    path: '/v1/driver',
    role: 'driver',
    tag: 'Chauffeur',
    summary: 'Dossier complet du chauffeur : profil, véhicule, pièces, confrères.',
    // La première ouverture crée le dossier.
    mode: 'light',
    input: s.obj({}),
    run: async (ctx) => {
      let driver = await ctx.tx.get('driver', ctx.me.id);
      if (!driver) {
        driver = emptyDriver(ctx, `${ctx.me.firstName} ${ctx.me.lastName.slice(0, 1)}.`);
        await ctx.tx.insert('driver', driver);
      }
      const documents = await docsOf(ctx, driver.id);
      const relays = [];
      for (const r of driver.relayIds as string[]) {
        const peer = await ctx.tx.get('driver', r);
        if (peer)
          relays.push({
            id: peer.id,
            name: peer.displayName,
            slug: peer.slug,
            ready: peer.status === 'verified' && !peer.paused,
          });
      }
      return {
        driver,
        vehicle: await vehicleOf(ctx, driver.id),
        documents: DOCUMENTS.map((d) => {
          const f = documents.find((x) => x.kind === d.kind);
          return {
            kind: d.kind,
            needsDate: d.expires,
            needsNumber: d.number,
            number: f?.number ?? null,
            expiresOn: f?.expiresOn ?? null,
            fileName: f?.fileName ?? null,
            status: f?.status ?? 'absent',
            reason: f?.reason ?? null,
          };
        }),
        missing: missing(documents, today(ctx)),
        nextExpiry: nextExpiry(documents),
        relays,
      };
    },
  }),
  'driver.save': op({
    method: 'PUT',
    path: '/v1/driver',
    role: 'driver',
    tag: 'Chauffeur',
    summary: 'Enregistre le profil professionnel.',
    input: s.obj({
      displayName: s.opt(text('Nom affiché', 40)),
      legalName: s.opt(text('Nom de l’entreprise')),
      legalForm: s.opt(s.oneOf(['company', 'sole', 'micro'])),
      siren: s.opt(
        s.text({ max: 14, clean: (v) => (validSiren(v.replace(/\s/g, '')) ? v.replace(/\s/g, '') : null), label: 'SIREN' }),
      ),
      vatRegime: s.opt(s.oneOf(['normal', 'exempt'])),
      vtcCard: s.opt(text('Numéro de carte professionnelle', 40)),
      registryNumber: s.opt(text('Numéro au registre VTC', 40)),
      address: s.opt(text('Adresse de l’entreprise', 200)),
      base: s.opt(address()),
      bio: s.opt(s.text({ min: 0, max: 280, lines: true })),
      payLink: s.opt(s.text({ min: 0, max: 300, pattern: /^$|^https:\/\/[^\s]+$/, label: 'Lien de paiement (adresse https)' })),
      acceptsNetwork: s.opt(s.bool()),
      paused: s.opt(s.bool()),
      usualHourly: s.opt(cents(20_000, 'Revenu net horaire')),
      commitment: s.opt(s.oneOf(['A', 'B', 'C'])),
    }),
    run: async (ctx, i) => {
      const driver = await myDriver(ctx, true);
      await ctx.tx.update('driver', driver.id, i as Partial<Driver>);
      if (i.commitment) await audit(ctx, 'driver.commitment', driver.id, { formula: i.commitment });
      return { saved: true };
    },
  }),
  'driver.vehicle': op({
    method: 'PUT',
    path: '/v1/driver/vehicle',
    role: 'driver',
    tag: 'Chauffeur',
    summary: 'Enregistre le véhicule.',
    input: s.obj({
      make: text('Marque', 40),
      model: text('Modèle', 40),
      color: text('Couleur', 30),
      plate: s.text({ max: 12, clean: plate, label: 'Immatriculation' }),
      energy: s.oneOf(['electric', 'hybrid', 'plugin', 'thermal']),
      seats: s.int(1, 8, 'Places passagers'),
      bags: s.int(0, 10, 'Bagages'),
    }),
    run: async (ctx, i) => {
      const driver = await myDriver(ctx, true);
      const v = await vehicleOf(ctx, driver.id);
      // Une autre voiture, ou une autre énergie : le contrôle de la carte grise est à refaire.
      const same = v?.plate === i.plate && v.energy === i.energy;
      if (v) await ctx.tx.update('vehicle', v.id, same ? i : { ...i, fuel: null, per100: null, odometer: null, checkedAt: null });
      else
        await ctx.tx.insert('vehicle', {
          id: ctx.id(),
          driverId: driver.id,
          ...i,
          fuel: null,
          per100: null,
          odometer: null,
          checkedAt: null,
        });
      return { saved: true };
    },
  }),
  'driver.document': op({
    method: 'PUT',
    path: '/v1/driver/documents/{kind}',
    role: 'driver',
    tag: 'Chauffeur',
    summary: 'Dépose ou remplace une pièce. Toute modification relance la vérification.',
    input: s.obj({
      kind: s.oneOf(DOCUMENTS.map((d) => d.kind) as unknown as readonly DocumentKind[]),
      number: s.opt(text('Numéro', 60)),
      expiresOn: s.opt(s.date()),
      fileName: s.opt(text('Fichier', 120)),
      /** Image ou PDF encodé en base64, 1,5 Mo au maximum. */
      content: s.opt(
        s.text({ max: 2_100_000, pattern: /^data:(image\/(jpeg|png|webp)|application\/pdf);base64,/, label: 'Fichier' }),
      ),
    }),
    run: async (ctx, i) => {
      const driver = await myDriver(ctx, true);
      const rule = DOCUMENTS.find((d) => d.kind === i.kind)!;
      if (rule.number && !i.number) fail('invalid', { field: 'number', message: 'Indiquez le numéro de la pièce.' });
      if (rule.expires && !i.expiresOn) fail('invalid', { field: 'expiresOn', message: 'Indiquez la date de fin de validité.' });
      if (i.expiresOn && i.expiresOn < today(ctx))
        fail('invalid', { field: 'expiresOn', message: 'Cette pièce est déjà périmée.' });
      const [old] = await ctx.tx.find('document', { driverId: driver.id, kind: i.kind }, { limit: 1 });
      const row = {
        number: i.number ?? null,
        expiresOn: i.expiresOn ?? null,
        fileName: i.fileName ?? old?.fileName ?? null,
        status: 'pending',
        reason: null,
        updatedAt: ctx.now,
      };
      const id = old?.id ?? ctx.id();
      if (old) await ctx.tx.update('document', id, row);
      else await ctx.tx.insert('document', { id, driverId: driver.id, kind: i.kind, ...row });
      if (i.content) {
        await ctx.tx.remove('scan', id);
        await ctx.tx.insert('scan', { id, content: i.content });
      }
      await audit(ctx, 'driver.document', driver.id, { kind: i.kind });
      return { saved: true };
    },
  }),
  'driver.submit': op({
    method: 'POST',
    path: '/v1/driver/submit',
    role: 'driver',
    tag: 'Chauffeur',
    summary: 'Transmet le dossier pour vérification.',
    input: s.obj({}),
    run: async (ctx) => {
      const driver = await myDriver(ctx, true);
      const absent = missing(await docsOf(ctx, driver.id), today(ctx)).filter((m) => m.why !== 'pending');
      if (absent.length) fail('documents_missing');
      if (
        !driver.siren ||
        !driver.legalName ||
        !driver.vtcCard ||
        !driver.registryNumber ||
        !driver.address ||
        !(await vehicleOf(ctx, driver.id))
      )
        fail('documents_missing', { message: 'Complétez votre profil professionnel et votre véhicule avant l’envoi.' });
      if (driver.status !== 'verified') await ctx.tx.update('driver', driver.id, { status: 'submitted', statusReason: null });
      await notifyOperators(ctx, 'submitted', { driver: driver.displayName, about: driver.id });
      return { status: 'submitted' };
    },
  }),
  'driver.tariff': op({
    method: 'PUT',
    path: '/v1/driver/tariff',
    role: 'driver',
    tag: 'Chauffeur',
    summary: 'Fixe les prix appliqués à sa propre clientèle.',
    input: s.obj({
      base: cents(5_000, 'Prise en charge'),
      perKm: cents(1_000, 'Prix au kilomètre'),
      perMin: cents(300, 'Prix à la minute'),
      minimum: cents(20_000, 'Prix minimal'),
      nightRate: s.num(0, 1),
      waitingPerMin: cents(300, 'Attente à la minute'),
      freeWaitingMin: s.int(0, 60, 'Attente incluse'),
    }),
    run: async (ctx, tariff) => {
      await ctx.tx.update('driver', (await myDriver(ctx, true)).id, { tariff });
      return { saved: true };
    },
  }),
  'driver.schedule': op({
    method: 'PUT',
    path: '/v1/driver/schedule',
    role: 'driver',
    tag: 'Chauffeur',
    summary: 'Horaires de la semaine et jours particuliers. Les minutes sont comptées depuis minuit, heure de Paris.',
    input: s.obj({ weekly: s.list(slots(), 7), exceptions: s.map(/^\d{4}-\d{2}-\d{2}$/, slots(), 200) }),
    run: async (ctx, i) => {
      if (
        i.weekly.length !== 7 ||
        [...i.weekly, ...Object.values(i.exceptions)].some((d) => d.some((x) => x.length !== 2 || x[0] >= x[1]))
      )
        fail('invalid', { message: 'Une plage horaire doit commencer avant sa fin.' });
      const past = today(ctx);
      const exceptions = Object.fromEntries(Object.entries(i.exceptions).filter(([d]) => d >= past));
      await ctx.tx.update('driver', (await myDriver(ctx, true)).id, { weekly: i.weekly, exceptions });
      return { saved: true };
    },
  }),
  'driver.relays': op({
    method: 'PUT',
    path: '/v1/driver/relays',
    role: 'driver',
    tag: 'Chauffeur',
    summary: 'Désigne jusqu’à 5 confrères, dans l’ordre d’appel. Chaque confrère est reconnu par l’identifiant de sa page.',
    input: s.obj({ slugs: s.list(s.text({ max: 80 }), PARAMS.dispatch.maxRelays) }),
    run: async (ctx, i) => {
      const driver = await myDriver(ctx, true);
      const relayIds: string[] = [];
      for (const raw of i.slugs) {
        const slug = raw.split('/').pop()!.trim().toLowerCase();
        const [peer] = await ctx.tx.find('driver', { slug }, { limit: 1 });
        if (!peer || peer.id === driver.id) return fail('not_found', { message: `Aucun confrère ne correspond à « ${slug} ».` });
        if (!relayIds.includes(peer.id)) relayIds.push(peer.id);
      }
      await ctx.tx.update('driver', driver.id, { relayIds });
      return { relayIds };
    },
  }),
  'driver.position': op({
    method: 'POST',
    path: '/v1/driver/position',
    role: 'driver',
    tag: 'Chauffeur',
    summary:
      'Partage la position pendant l’approche et la course. Seule la dernière position est gardée, puis effacée à l’arrivée.',
    mode: 'light',
    input: s.obj({ lat: s.num(-90, 90), lon: s.num(-180, 180), heading: s.opt(s.num(0, 360)) }),
    run: async (ctx, i) => {
      const driver = await myDriver(ctx, true);
      const live = await ctx.tx.find('ride', { driverId: driver.id, status: { in: ['approaching', 'arrived', 'onboard'] } });
      if (!live.length) return { shared: false };
      await ctx.tx.update('driver', driver.id, { position: { lat: i.lat, lon: i.lon, heading: i.heading ?? null, at: ctx.now } });
      for (const r of live) ctx.events.push({ accountId: r.clientId, kind: 'position', rideId: r.id });
      return { shared: true };
    },
  }),
};
