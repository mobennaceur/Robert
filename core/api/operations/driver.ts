import { DOCUMENTS, type DocumentKind, missing, nextExpiry, plate, validSiren } from '../../domain/compliance.ts';
import { PARAMS } from '../../domain/params.ts';
import { price, takeRate } from '../../domain/pricing.ts';
import { canAdvance, type Status } from '../../domain/ride.ts';
import { approachMin, defaultWeekly } from '../../domain/schedule.ts';
import { DAY, iso, local, minutesBetween, ms } from '../../domain/time.ts';
import type { Row } from '../../store/schema.ts';
import { fail } from '../errors.ts';
import { commissionUsed, complete, confirm, propose, release, withdraw } from '../flow.ts';
import {
  ACTIVE,
  audit,
  BRIEF,
  brief,
  type Client,
  type Driver,
  fitFor,
  inTurn,
  must,
  myDriver,
  notify,
  notifyOperators,
  originOf,
  type Ride,
  rideNumber,
  rideView,
  vehicleOf,
} from '../lib.ts';
import { type Ctx, op } from '../op.ts';
import { s } from '../schema.ts';
import { createAccount, createClient, phoneField } from './account.ts';
import { address, options, prepareQuote } from './booking.ts';

const text = (label: string, max = 120) => s.text({ max, label });
const id = () => s.text({ max: 40 });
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
  createdAt: ctx.now,
});

const docsOf = (ctx: Ctx, driverId: string) => ctx.tx.find('document', { driverId });
const today = (ctx: Ctx) => local(ctx.now).date;

/** Le jour de la course, toutes les pièces doivent être valables : accepter une course après une échéance est impossible. */
async function requireVerified(ctx: Ctx, driver: Driver, pickupAt: string) {
  if (driver.status !== 'verified') fail('driver_not_verified');
  if (missing(await docsOf(ctx, driver.id), local(pickupAt).date).length)
    fail('driver_not_verified', {
      message: 'Une de vos pièces sera périmée le jour de la course. Mettez-la à jour pour accepter.',
    });
}

const myRide = async (ctx: Ctx, rideId: string) => {
  const ride = await must(ctx, 'ride', rideId, true);
  if (ride.driverId !== ctx.me.id) fail('not_found');
  return ride;
};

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
      if (v) await ctx.tx.update('vehicle', v.id, i);
      else await ctx.tx.insert('vehicle', { id: ctx.id(), driverId: driver.id, ...i });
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
        co2G: 0,
        remote: false,
        createdAt: ctx.now,
      };
      await ctx.tx.insert('ride', ride);
      return rideView(ctx, await confirm(ctx, ride, driver), 'driver');
    },
  }),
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
