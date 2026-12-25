import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AppError } from '../../core/api/errors.ts';
import { PARAMS } from '../../core/domain/params.ts';
import { TABLES, type TableName } from '../../core/store/schema.ts';
import type { Store } from '../../core/store/store.ts';
import { PLACES, World } from './world.ts';

const refuses = (code: string) => (e: unknown) => {
  assert.equal((e as AppError).code, code, (e as Error).stack);
  return true;
};
/** Cherche des données personnelles dans toute la base. Les factures en gardent, et elles seules. */
async function leavesNoTrace(w: World, traces: string[], except: TableName[] = []) {
  assert.ok(
    traces.every((t) => t?.length > 3),
    `traces à chercher : ${traces}`,
  );
  await w.store.tx(async (tx) => {
    for (const table of Object.keys(TABLES).filter((t) => t !== 'invoice' && !except.includes(t as TableName)) as TableName[]) {
      const text = JSON.stringify(await tx.find(table, {}));
      for (const trace of traces) assert.ok(!text.includes(trace), `« ${trace} » reste dans la table ${table}`);
    }
  });
}
const TUE = '2027-04-06';
const WED = '2027-04-07';

/** Parcours complets. Ils sont joués à l'identique sur le magasin en mémoire et sur PostgreSQL. */
export function scenarios(makeStore: () => Promise<Store>) {
  const world = async () => {
    const w = new World(await makeStore());
    await w.boot();
    return w;
  };

  test('course avec le chauffeur attitré : réservation, trajet, partage, facture et kilomètres', async () => {
    const w = await world();
    const karim = await w.driver('Karim');
    const claire = await w.client('Claire', { invitedBy: karim.slug });
    const ride = await w.book(claire, { date: WED, hour: 10, driverId: karim.id });
    assert.equal(ride.status, 'requested');
    assert.equal(ride.originKind, 'own');
    assert.equal(ride.asked?.name, 'Karim C.');

    const [demand] = await w.call(karim.id, 'driver.proposals');
    assert.equal(demand.reason, 'chosen');
    assert.equal(demand.net, ride.price - Math.round(ride.price * 0.04));
    assert.equal(demand.ride.passenger.phone, null, 'le téléphone du client reste masqué avant l’accord');
    const agreed = await w.call(karim.id, 'proposals.accept', { id: demand.id });
    assert.equal(agreed.status, 'confirmed');
    assert.match(agreed.passenger.phone ?? '', /^\+33/);

    const done = await w.drive(karim.id, ride.id, { waitMin: 14 });
    assert.equal(done.status, 'completed');
    assert.equal(done.waitedMin, 14);
    assert.equal(done.waitingFee, 4 * PARAMS.defaultTariff.waitingPerMin);
    assert.equal(done.due, done.price + done.waitingFee);

    const month = await w.call(karim.id, 'driver.earnings', { month: '2027-04' });
    assert.equal(month.rides, 1);
    assert.equal(month.net, done.price - done.split.technicalFee + done.waitingFee);
    assert.equal(month.commission, 0);
    assert.equal(month.byOrigin.own, done.split.driverNet);

    const invoice = await w.call(claire, 'invoices.forRide', { id: ride.id });
    assert.equal(invoice.number, 'F2027-0001');
    assert.equal(invoice.totals.ttc, done.price + done.waitingFee);
    assert.equal(invoice.lines.length, 2);

    const card = await w.call(claire, 'points.wallet', { side: 'client' });
    // Un point par kilomètre, un de plus sans échappement, et dix pour la mission « heures creuses ».
    assert.equal(card.points, 2 * Math.round(ride.distanceM / 1000) + 10);
    assert.deepEqual(card.missions.find((m) => m.id === 'offpeak')?.paid, true);
    assert.equal(done.carbon?.direct, 0);
    assert.ok((done.carbon?.upstream ?? 0) > 0 && (done.carbon?.avoided ?? 0) > 0);
    assert.equal(card.fund.total, done.split.fund);
    assert.equal((await w.call(claire, 'me')).favorite?.id, karim.id);
  });

  test('relais : le confrère désigné reçoit la demande, le chauffeur d’origine touche son droit d’apport', async () => {
    const w = await world();
    const karim = await w.driver('Karim');
    const sonia = await w.driver('Sonia', { energy: 'thermal' });
    await w.driver('Yanis');
    await w.call(karim.id, 'driver.relays', { slugs: [`https://exemple.fr/#/c/${sonia.slug}`] });
    const claire = await w.client('Claire', { invitedBy: karim.slug });
    const ride = await w.book(claire, { date: WED, hour: 10, driverId: karim.id });
    const [asked] = await w.call(karim.id, 'driver.proposals');
    await w.call(karim.id, 'proposals.decline', { id: asked.id });

    const [relay] = await w.call(sonia.id, 'driver.proposals');
    assert.equal(relay.reason, 'relay');
    assert.equal(relay.by, 'Karim C.');
    assert.equal(relay.origin, 'peer');
    assert.equal(relay.net, ride.price - Math.round(ride.price * 0.04) - Math.round(ride.price * 0.11));
    const done = await w.accept(sonia.id).then((r) => w.drive(sonia.id, r.id));
    assert.equal(done.price, ride.price, 'le prix annoncé ne change pas avec le relais');
    assert.equal(done.split.origin, 'peer');

    const karimMonth = await w.call(karim.id, 'driver.earnings', { month: '2027-04' });
    assert.equal(karimMonth.introducer, Math.round(ride.price * 0.03));
    assert.equal(karimMonth.rides, 0);
    const clients = await w.call(karim.id, 'driver.clients');
    assert.equal(clients.length, 1);
    assert.equal(clients[0].withPeers, 1);
    assert.equal((await w.call(sonia.id, 'driver.clients')).length, 0, 'le confrère n’hérite pas du client');
  });

  test('sans relais autorisé, la course reste au chauffeur demandé', async () => {
    const w = await world();
    const karim = await w.driver('Karim');
    await w.driver('Sonia');
    const claire = await w.client('Claire', { invitedBy: karim.slug });
    const ride = await w.book(claire, { date: WED, hour: 10, driverId: karim.id }, { relayAllowed: false });
    const [asked] = await w.call(karim.id, 'driver.proposals');
    await w.call(karim.id, 'proposals.decline', { id: asked.id });
    assert.equal((await w.call(claire, 'rides.get', { id: ride.id })).status, 'unassigned');
  });

  test('réseau : un client sans chauffeur attitré relève de ROBERT', async () => {
    const w = await world();
    const karim = await w.driver('Karim');
    const claire = await w.client();
    const ride = await w.book(claire, { date: WED, hour: 10 });
    assert.equal(ride.originKind, 'robert');
    const [p] = await w.call(karim.id, 'driver.proposals');
    assert.equal(p.reason, 'network');
    assert.equal(p.net, ride.price - Math.round(ride.price * 0.04) - Math.round(ride.price * 0.16));
    await w.accept(karim.id);
    const done = await w.drive(karim.id, ride.id);
    assert.equal(done.split.origin, 'robert');
    // La même personne reste cliente de ROBERT, même si elle réserve ensuite Karim par son lien.
    const again = await w.book(claire, { date: '2027-04-08', hour: 10, driverId: karim.id });
    assert.equal(again.originKind, 'robert');
  });

  test('délai dépassé : la demande passe au suivant, puis au pilotage', async () => {
    const w = await world();
    const karim = await w.driver('Karim');
    const sonia = await w.driver('Sonia');
    await w.call(karim.id, 'driver.relays', { slugs: [sonia.slug] });
    const claire = await w.client('Claire', { invitedBy: karim.slug });
    const ride = await w.book(claire, { date: WED, hour: 10, driverId: karim.id });
    w.wait(61);
    await w.tick();
    assert.equal((await w.call(karim.id, 'driver.proposals')).length, 0);
    assert.equal((await w.call(sonia.id, 'driver.proposals')).length, 1);
    w.wait(61);
    await w.tick();
    const view = await w.call(claire, 'rides.get', { id: ride.id });
    assert.equal(view.status, 'unassigned');
    const home = await w.call(w.operator, 'ops.overview');
    assert.equal(home.stuck.length, 1);
    await assert.rejects(
      w.call(w.operator, 'ops.assign', { id: ride.id, driverId: sonia.id, agreed: false }),
      refuses('invalid'),
    );
    const fixed = await w.call(w.operator, 'ops.assign', { id: ride.id, driverId: sonia.id, agreed: true });
    assert.equal(fixed.status, 'confirmed');
    assert.equal(fixed.driver?.name, 'Sonia C.');
  });

  test('deux courses ne se chevauchent jamais dans l’agenda d’un chauffeur', async () => {
    const w = await world();
    const karim = await w.driver('Karim');
    const claire = await w.client('Claire', { invitedBy: karim.slug });
    const paul = await w.client('Paul', { invitedBy: karim.slug });
    await w.book(claire, { date: WED, hour: 10, driverId: karim.id }, { relayAllowed: false });
    await w.book(paul, { date: WED, hour: 10, minute: 20, driverId: karim.id }, { relayAllowed: false });
    const both = await w.call(karim.id, 'driver.proposals');
    assert.equal(both.length, 2);
    await w.call(karim.id, 'proposals.accept', { id: both[0].id });
    await assert.rejects(w.call(karim.id, 'proposals.accept', { id: both[1].id }), refuses('driver_unavailable'));
  });

  test('retrait du chauffeur : la course repart vers un confrère au même prix', async () => {
    const w = await world();
    const karim = await w.driver('Karim');
    const sonia = await w.driver('Sonia');
    await w.call(karim.id, 'driver.relays', { slugs: [sonia.slug] });
    const claire = await w.client('Claire', { invitedBy: karim.slug });
    const ride = await w.book(claire, { date: WED, hour: 10, driverId: karim.id });
    await w.accept(karim.id);
    await w.call(karim.id, 'driver.release', { id: ride.id, reason: 'Panne du véhicule' });
    const after = await w.call(claire, 'rides.get', { id: ride.id });
    assert.equal(after.status, 'requested');
    assert.equal(after.driver, null);
    assert.equal((await w.accept(sonia.id)).price, ride.price);
    assert.ok(w.events.some((e) => e.accountId === claire && e.kind === 'released'));
  });

  test('annulation : gratuite tôt, à moitié prix tard, avec prise en charge par un bon', async () => {
    const w = await world();
    const karim = await w.driver('Karim');
    const claire = await w.client('Claire', { invitedBy: karim.slug });
    const early = await w.book(claire, { date: WED, hour: 10, driverId: karim.id });
    await w.accept(karim.id);
    assert.equal((await w.call(claire, 'rides.cancel', { id: early.id })).cancelFee, 0);

    const late = await w.book(claire, { date: WED, hour: 11, driverId: karim.id });
    await w.accept(karim.id);
    w.goto(WED, 9);
    assert.equal((await w.call(claire, 'rides.get', { id: late.id })).cancel.fee, Math.round(late.price / 2));
    const cancelled = await w.call(claire, 'rides.cancel', { id: late.id, reason: 'Train supprimé' });
    assert.equal(cancelled.cancelFee, Math.round(late.price / 2));
    assert.equal((await w.call(karim.id, 'driver.earnings', { month: '2027-04' })).net, cancelled.cancelFee);
    await assert.rejects(w.call(claire, 'rides.cancel', { id: late.id }), refuses('wrong_state'));

    await w.store.tx((tx) =>
      tx.insert('point', {
        id: 'k1',
        accountId: claire,
        side: 'client',
        rideId: null,
        kind: 'ride',
        lines: null,
        points: 1_600,
        at: w.at,
        expiresAt: '2028-04-06T10:00:00.000Z',
      }),
    );
    await w.store.tx((tx) => tx.insert('fund', { id: 'f1', rideId: null, voucherId: null, amount: 2_000, at: w.at }));
    await w.call(claire, 'points.redeem', { side: 'client', id: 'cancellation' });
    const covered = await w.book(claire, { date: WED, hour: 15, driverId: karim.id });
    await w.accept(karim.id);
    w.goto(WED, 13);
    const last = await w.call(claire, 'rides.cancel', { id: covered.id });
    assert.equal(last.fundCredit, Math.min(1_500, last.cancelFee));
    assert.equal(last.due, last.cancelFee - last.fundCredit);
  });

  test('bon de fidélité : refusé sans cagnotte, puis remboursé au chauffeur par la cagnotte', async () => {
    const w = await world();
    const karim = await w.driver('Karim');
    const claire = await w.client('Claire', { invitedBy: karim.slug });
    await assert.rejects(w.call(claire, 'points.redeem', { side: 'client', id: 'waiting' }), refuses('not_enough_points'));
    await w.store.tx((tx) =>
      tx.insert('point', {
        id: 'k1',
        accountId: claire,
        side: 'client',
        rideId: null,
        kind: 'ride',
        lines: null,
        points: 550,
        at: w.at,
        expiresAt: '2028-04-06T10:00:00.000Z',
      }),
    );
    await assert.rejects(w.call(claire, 'points.redeem', { side: 'client', id: 'waiting' }), refuses('fund_empty'));
    await w.store.tx((tx) => tx.insert('fund', { id: 'f1', rideId: null, voucherId: null, amount: 700, at: w.at }));
    await w.call(claire, 'points.redeem', { side: 'client', id: 'waiting' });
    assert.equal((await w.call(claire, 'points.wallet', { side: 'client' })).points, 50);

    const ride = await w.book(claire, { date: WED, hour: 10, driverId: karim.id });
    await w.accept(karim.id);
    const done = await w.drive(karim.id, ride.id, { waitMin: 30 });
    assert.equal(done.waitingFee, 20 * 60);
    assert.equal(done.fundCredit, 500);
    assert.equal(done.due, done.price + 1_200 - 500);
    const { fund, vouchers } = await w.call(claire, 'points.wallet', { side: 'client' });
    assert.equal(fund.total, 700 - 500 + done.split.fund);
    assert.equal(vouchers[0].status, 'used');
  });

  test('justificatif de réservation : exploitant, SIREN et client, même quand le passager est une autre personne', async () => {
    const w = await world();
    const karim = await w.driver('Karim');
    const claire = await w.client('Claire', { invitedBy: karim.slug });
    const quote = await w.quote(claire, { date: WED, hour: 10, driverId: karim.id });
    const ride = await w.call(claire, 'rides.create', {
      quoteId: quote.id,
      options: { passengers: 1, bags: 0, electric: false, forOther: true },
      passengerName: 'Jeanne Moreau',
      passengerPhone: '06 11 22 33 44',
      payMethod: 'onboard',
      relayAllowed: true,
    });
    await w.accept(karim.id);
    for (const viewer of [claire, karim.id]) {
      const r = await w.call(viewer, 'rides.get', { id: ride.id });
      assert.match(r.bookedBy, /^Claire /);
      assert.deepEqual(r.passenger, { name: 'Jeanne Moreau', phone: '+33611223344' });
      assert.match(r.driver?.siren ?? '', /^\d{9}$/);
      for (const needed of [
        r.driver?.legalName,
        r.driver?.registryNumber,
        r.driver?.address,
        r.driver?.phone,
        r.createdAt,
        r.pickupAt,
        r.from.label,
      ])
        assert.ok(needed);
    }
  });

  test('départ du chauffeur : il se signale dans les trois heures qui précèdent, pas la veille', async () => {
    const w = await world();
    const karim = await w.driver('Karim');
    const claire = await w.client('Claire', { invitedBy: karim.slug });
    const ride = await w.book(claire, { date: WED, hour: 14, driverId: karim.id });
    await w.accept(karim.id);
    await assert.rejects(w.call(karim.id, 'driver.advance', { id: ride.id, to: 'approaching' }), refuses('wrong_state'));
    w.goto(WED, 11);
    assert.equal((await w.call(karim.id, 'driver.advance', { id: ride.id, to: 'approaching' })).status, 'approaching');
  });

  test('client absent : signalement possible après 15 minutes seulement', async () => {
    const w = await world();
    const karim = await w.driver('Karim');
    const claire = await w.client('Claire', { invitedBy: karim.slug });
    const ride = await w.book(claire, { date: WED, hour: 10, driverId: karim.id });
    await w.accept(karim.id);
    w.goto(WED, 9, 40);
    await w.call(karim.id, 'driver.advance', { id: ride.id, to: 'approaching' });
    w.goto(WED, 10);
    await w.call(karim.id, 'driver.advance', { id: ride.id, to: 'arrived' });
    w.wait(10);
    await assert.rejects(w.call(karim.id, 'driver.advance', { id: ride.id, to: 'noshow' }), refuses('wrong_state'));
    w.wait(5);
    const gone = await w.call(karim.id, 'driver.advance', { id: ride.id, to: 'noshow' });
    assert.equal(gone.status, 'noshow');
    assert.equal(gone.cancelFee, Math.round(ride.price / 2));
  });

  test('position : partagée seulement pendant la course, effacée à la fin', async () => {
    const w = await world();
    const karim = await w.driver('Karim');
    const claire = await w.client('Claire', { invitedBy: karim.slug });
    const ride = await w.book(claire, { date: WED, hour: 10, driverId: karim.id });
    await w.accept(karim.id);
    assert.deepEqual(await w.call(karim.id, 'driver.position', { lat: 48.85, lon: 2.35 }), { shared: false });
    assert.equal((await w.call(claire, 'rides.get', { id: ride.id })).position, null);
    w.goto(WED, 9, 40);
    await w.call(karim.id, 'driver.advance', { id: ride.id, to: 'approaching' });
    assert.deepEqual(await w.call(karim.id, 'driver.position', { lat: 48.85, lon: 2.35, heading: 90 }), { shared: true });
    assert.equal((await w.call(claire, 'rides.get', { id: ride.id })).position?.lat, 48.85);
    await w.drive(karim.id, ride.id).catch(() => undefined);
    await w.call(karim.id, 'driver.advance', { id: ride.id, to: 'arrived' });
    await w.call(karim.id, 'driver.advance', { id: ride.id, to: 'onboard' });
    await w.call(karim.id, 'driver.complete', { id: ride.id, method: 'cash', paid: true, waiveWaiting: true });
    assert.equal((await w.call(claire, 'rides.get', { id: ride.id })).position, null);
    assert.equal((await w.call(karim.id, 'driver.get')).driver.position, null);
  });

  test('réservation sans compte par la page du chauffeur, suivi par lien secret, rattachement à un compte', async () => {
    const w = await world();
    const karim = await w.driver('Karim');
    const page = await w.call(null, 'public.driver', { slug: karim.slug });
    assert.equal(page.name, 'Karim C.');
    for (const secret of ['phone', 'plate', 'payLink', 'siren', 'address', 'base'])
      assert.ok(!(secret in page), `la page publique montre ${secret}`);
    const quote = await w.quote(null, { date: WED, hour: 10, driverSlug: karim.slug });
    assert.equal((await w.call(null, 'public.available', { quoteId: quote.id })).free, true);
    const booked = await w.call(null, 'public.book', {
      quoteId: quote.id,
      firstName: 'Paul',
      lastName: 'Durand',
      phone: '06 11 22 33 44',
      options: { passengers: 2, bags: 1, electric: false },
      payMethod: 'onboard',
      relayAllowed: true,
    });
    await w.accept(karim.id);
    const seen = await w.call(null, 'public.ride', { token: booked.token });
    assert.equal(seen.status, 'confirmed');
    assert.equal(seen.driver?.plate, 'GH-123-JK');
    await assert.rejects(w.call(null, 'public.ride', { token: 'x'.repeat(26) }), refuses('not_found'));

    const paul = await w.client('Paul');
    assert.deepEqual(await w.call(paul, 'rides.claim', { token: booked.token }), { claimed: 1 });
    assert.equal((await w.call(paul, 'rides.list')).length, 1);
    assert.equal((await w.call(paul, 'me')).client?.originDriverId, karim.id);
  });

  test('course prise par téléphone : le client inconnu rejoint la clientèle, le client connu garde son origine', async () => {
    const w = await world();
    const karim = await w.driver('Karim');
    const sonia = await w.driver('Sonia');
    const options = { passengers: 1, bags: 0, electric: false };
    const base = { from: PLACES.gare, to: PLACES.orly, options, firstName: 'Nadia', lastName: 'Benali', phone: '0655443322' };
    const first = await w.call(karim.id, 'driver.book', { ...base, pickupAt: '2027-04-07T08:00:00Z', price: 4_500 });
    assert.equal(first.status, 'confirmed');
    assert.equal(first.price, 4_500);
    assert.equal(first.originKind, 'own');
    const second = await w.call(sonia.id, 'driver.book', { ...base, pickupAt: '2027-04-08T08:00:00Z' });
    assert.equal(second.originKind, 'peer', 'Nadia reste la cliente de Karim');
    assert.equal((await w.call(karim.id, 'driver.clients')).length, 1);
    assert.equal((await w.call(sonia.id, 'driver.clients')).length, 0);
  });

  test('dossier chauffeur : aucune demande avant vérification, blocage dès qu’une pièce périme', async () => {
    const w = await world();
    const karim = await w.driver('Karim', { verified: false });
    await assert.rejects(w.call(karim.id, 'driver.submit'), refuses('documents_missing'));
    const claire = await w.client('Claire', { invitedBy: karim.slug });
    await w.book(claire, { date: WED, hour: 10, driverId: karim.id }, { relayAllowed: false });
    assert.equal((await w.call(karim.id, 'driver.proposals')).length, 0);
    await w.verify(karim.id);
    assert.equal((await w.call(karim.id, 'driver.get')).driver.status, 'verified');

    // Toutes les pièces expirent le 31 janvier 2028.
    w.goto('2028-01-20', 9);
    await w.tick();
    assert.equal((await w.call(karim.id, 'notices.list')).filter((n) => n.kind === 'expiring').length, 6);
    await w.tick();
    assert.equal(
      (await w.call(karim.id, 'notices.list')).filter((n) => n.kind === 'expiring').length,
      6,
      'un seul rappel par échéance',
    );
    const before = await w.book(claire, { date: '2028-01-31', hour: 10, driverId: karim.id }, { relayAllowed: false });
    const after = await w.book(claire, { date: '2028-02-01', hour: 10, driverId: karim.id }, { relayAllowed: false });
    assert.equal(before.status, 'requested');
    assert.equal(after.status, 'unassigned', 'aucune mise en relation après l’échéance');
  });

  test('suspension : les courses confirmées repartent aussitôt vers un autre chauffeur', async () => {
    const w = await world();
    const karim = await w.driver('Karim');
    const sonia = await w.driver('Sonia');
    const claire = await w.client('Claire', { invitedBy: karim.slug });
    const ride = await w.book(claire, { date: WED, hour: 10, driverId: karim.id });
    await w.accept(karim.id);
    await w.call(w.operator, 'ops.driverStatus', { id: karim.id, status: 'suspended', reason: 'Assurance résiliée' });
    assert.equal((await w.call(claire, 'rides.get', { id: ride.id })).driver, null);
    assert.equal((await w.call(sonia.id, 'driver.proposals')).length, 1);
    await w.call(w.operator, 'ops.driverStatus', { id: karim.id, status: 'submitted', reason: 'Nouvelle attestation reçue' });
    assert.equal((await w.call(karim.id, 'driver.get')).driver.status, 'verified');
  });

  test('refus d’une pièce : motif obligatoire, transmis au chauffeur', async () => {
    const w = await world();
    const karim = await w.driver('Karim');
    await w.call(karim.id, 'driver.document', { kind: 'card', number: 'B2', expiresOn: '2029-01-01' });
    const file = await w.call(w.operator, 'ops.driver', { id: karim.id });
    const card = file.documents.find((d) => d.kind === 'card')!;
    await assert.rejects(w.call(w.operator, 'ops.document', { id: card.id, accept: false }), refuses('invalid'));
    await w.call(w.operator, 'ops.document', { id: card.id, accept: false, reason: 'Photo illisible' });
    const { driver, documents } = await w.call(karim.id, 'driver.get');
    assert.equal(driver.status, 'draft');
    assert.match(driver.statusReason ?? '', /Photo illisible/);
    assert.equal(documents.find((d) => d.kind === 'card')?.status, 'rejected');
  });

  test('entreprise : validation préalable, relevé mensuel et frais de gestion', async () => {
    const w = await world();
    const karim = await w.driver('Karim');
    const hotel = await w.client('Accueil', { kind: 'company', company: 'Hôtel des Rives', siren: '732829320' });
    await assert.rejects(w.book(hotel, { date: WED, hour: 10 }), refuses('forbidden'));
    await w.call(w.operator, 'ops.company', { id: hotel, accept: true });
    const ride = await w.book(hotel, { date: WED, hour: 10 }, { passengerName: 'M. Tanaka', passengerPhone: '+81312345678' });
    assert.equal(ride.payMethod, 'invoice');
    await w.accept(karim.id);
    const done = await w.drive(karim.id, ride.id, { paid: false });
    assert.equal(done.split.companyFee, Math.round(ride.price * 0.06));
    assert.equal((await w.call(hotel, 'points.wallet', { side: 'client' })).points, 0, 'une entreprise ne cumule pas de points');
    const month = await w.call(karim.id, 'driver.earnings', { month: '2027-04' });
    assert.equal(month.unpaid.length, 1);
    const statement = await w.call(hotel, 'rides.statement', { month: '2027-04' });
    assert.equal(statement.lines.length, 1);
    assert.equal(statement.lines[0].passenger, 'M. Tanaka');
    assert.equal(statement.lines[0].seller, 'Karim Transport');
    assert.match(statement.lines[0].invoice, /^F2027-/);
    assert.deepEqual([statement.total, statement.due], [ride.price, ride.price]);
    assert.equal((await w.call(hotel, 'rides.statement', { month: '2027-03' })).lines.length, 0);
    await w.call(karim.id, 'driver.paid', { id: ride.id });
    assert.equal((await w.call(hotel, 'rides.statement', { month: '2027-04' })).due, 0);
    assert.equal((await w.call(karim.id, 'driver.earnings', { month: '2027-04' })).unpaid.length, 0);
  });

  test('commerce : avantage visible avec l’accord du client, visite constatée une seule fois', async () => {
    const w = await world();
    const karim = await w.driver('Karim');
    const claire = await w.client('Claire', { invitedBy: karim.slug });
    const shop = {
      name: 'Le Comptoir',
      category: 'table' as const,
      address: 'La Défense',
      lat: 48.8925,
      lon: 2.239,
      text: '5 € déduits dès 40 € d’achat',
      contribution: 500,
      minimum: 4_000,
      active: true,
    };
    const { id: partnerId, pin } = await w.call(w.operator, 'ops.partner', shop);
    await w.call(w.operator, 'ops.partner', { ...shop, name: 'Loin', lat: 48.7, lon: 2.1 });
    const ride = await w.book(claire, { date: WED, hour: 10, driverId: karim.id });
    assert.equal((await w.call(claire, 'offers.forRide', { id: ride.id })).allowed, false);
    await w.call(claire, 'me.client', { offers: true });
    const { offers } = await w.call(claire, 'offers.forRide', { id: ride.id });
    assert.deepEqual(
      offers.map((o) => o.name),
      ['Le Comptoir'],
    );
    const { code } = await w.call(claire, 'offers.take', { id: ride.id, partnerId });
    await w.accept(karim.id);
    await w.drive(karim.id, ride.id);
    await assert.rejects(w.call(null, 'partner.validate', { id: partnerId, pin: '00000000', code }), refuses('bad_code'));
    assert.equal((await w.call(null, 'partner.validate', { id: partnerId, pin: pin!, code })).valid, true);
    await assert.rejects(w.call(null, 'partner.validate', { id: partnerId, pin: pin!, code }), refuses('bad_code'));
    assert.equal((await w.call(karim.id, 'driver.earnings', { month: '2027-04' })).visits, 100);
  });

  test('plafond : la commission s’arrête à 249 € dans le mois', async () => {
    const w = await world();
    const karim = await w.driver('Karim', { tariff: { base: 5_000, perKm: 1_000, perMin: 300, minimum: 20_000 } });
    const claire = await w.client();
    let total = 0;
    for (let day = 7; day < 17; day++) {
      const date = `2027-04-${String(day).padStart(2, '0')}`;
      if (day === 10 || day === 11) continue;
      const ride = await w.book(claire, { date, hour: 10, driverId: karim.id });
      await w.accept(karim.id);
      total += (await w.drive(karim.id, ride.id)).split.commission;
    }
    assert.equal(total, PARAMS.fees.monthlyCap);
    const month = await w.call(karim.id, 'driver.earnings', { month: '2027-04' });
    assert.equal(month.cap.used, PARAMS.fees.monthlyCap);
  });

  test('droits d’accès : chacun ne voit que ce qui le concerne', async () => {
    const w = await world();
    const karim = await w.driver('Karim');
    const sonia = await w.driver('Sonia');
    const claire = await w.client('Claire', { invitedBy: karim.slug });
    const paul = await w.client('Paul');
    const ride = await w.book(claire, { date: WED, hour: 10, driverId: karim.id });
    await w.accept(karim.id);
    await assert.rejects(w.call(paul, 'rides.get', { id: ride.id }), refuses('not_found'));
    await assert.rejects(w.call(sonia.id, 'rides.get', { id: ride.id }), refuses('not_found'));
    await assert.rejects(w.call(sonia.id, 'driver.advance', { id: ride.id, to: 'approaching' }), refuses('not_found'));
    await assert.rejects(w.call(paul, 'rides.cancel', { id: ride.id }), refuses('not_found'));
    await assert.rejects(w.call(karim.id, 'rides.cancel', { id: ride.id }), refuses('forbidden'));
    await assert.rejects(w.call(claire, 'driver.proposals'), refuses('forbidden'));
    await assert.rejects(w.call(karim.id, 'ops.overview'), refuses('forbidden'));
    await assert.rejects(w.call(null, 'rides.list'), refuses('auth_required'));
    await assert.rejects(w.platform.run('system.tick', {}, { accountId: w.operator }), refuses('forbidden'));
    assert.equal((await w.call(w.operator, 'rides.get', { id: ride.id })).viewer, 'operator');
    const forDriver = await w.call(karim.id, 'rides.get', { id: ride.id });
    assert.equal(forDriver.token, null, 'le lien secret du client n’est jamais montré au chauffeur');
  });

  test('le client a déjà quitté la voiture depuis un jour : les numéros de téléphone sont masqués', async () => {
    const w = await world();
    const karim = await w.driver('Karim');
    const claire = await w.client('Claire', { invitedBy: karim.slug });
    const ride = await w.book(claire, { date: WED, hour: 10, driverId: karim.id });
    await w.accept(karim.id);
    await w.drive(karim.id, ride.id);
    assert.ok((await w.call(karim.id, 'rides.get', { id: ride.id })).passenger.phone);
    w.wait(25 * 60);
    assert.equal((await w.call(karim.id, 'rides.get', { id: ride.id })).passenger.phone, null);
    assert.equal((await w.call(claire, 'rides.get', { id: ride.id })).driver?.phone, null);
  });

  test('export puis suppression du compte : les données personnelles disparaissent, les factures restent', async () => {
    const w = await world();
    const karim = await w.driver('Karim');
    const claire = await w.client('Claire', { invitedBy: karim.slug, email: 'claire@exemple.fr', password: 'un-long-secret' });
    const ride = await w.book(claire, { date: WED, hour: 10, driverId: karim.id });
    await assert.rejects(w.call(claire, 'me.delete', { confirm: 'SUPPRIMER' }), refuses('wrong_state'));
    await w.accept(karim.id);
    await w.drive(karim.id, ride.id);
    const file = await w.call(claire, 'incidents.create', {
      category: 'behaviour',
      rideId: ride.id,
      text: 'Claire Martin, propos déplacés.',
    });
    await w.call(claire, 'incidents.add', {
      id: file.id,
      text: 'Rappelez Claire au même numéro.',
      proof: { name: 'claire-martin.jpg', content: `data:image/jpeg;base64,${'A'.repeat(40)}` },
    });
    const copy = await w.call(claire, 'me.export');
    assert.equal(copy.rides.length, 1);
    assert.ok(!JSON.stringify(copy).includes('test:un-long-secret'));
    await w.call(claire, 'me.delete', { confirm: 'SUPPRIMER' });
    await assert.rejects(w.call(claire, 'me'), refuses('auth_required'));
    const seen = await w.call(karim.id, 'rides.get', { id: ride.id });
    assert.equal(seen.passenger.name, 'Client supprimé');
    assert.equal((await w.call(karim.id, 'driver.clients')).length, 0);
    assert.equal((await w.call(karim.id, 'driver.invoices', { year: 2027 })).length, 1);
    await assert.rejects(w.call(null, 'public.ride', { token: ride.token as string }), refuses('not_found'));
    await leavesNoTrace(w, ['Claire', 'Martin', copy.account.phone as string, 'claire@exemple.fr']);
    await leavesNoTrace(w, [ride.from.label, ride.to.label], ['driver']);
  });

  test('départ d’un chauffeur : son dossier disparaît, ses clients choisissent quelqu’un d’autre', async () => {
    const w = await world();
    const karim = await w.driver('Karim');
    const sonia = await w.driver('Sonia');
    const claire = await w.client('Claire', { invitedBy: karim.slug });
    const ride = await w.book(claire, { date: WED, hour: 10, driverId: karim.id });
    await w.accept(karim.id);
    await assert.rejects(w.call(karim.id, 'me.delete', { confirm: 'SUPPRIMER' }), refuses('wrong_state'));
    await w.drive(karim.id, ride.id);
    const before = (await w.call(karim.id, 'driver.get')).driver;
    const { phone } = (await w.call(karim.id, 'me')) as { phone: string };
    await w.call(karim.id, 'me.delete', { confirm: 'SUPPRIMER' });
    await assert.rejects(w.call(null, 'public.driver', { slug: karim.slug }), refuses('not_found'));
    await leavesNoTrace(w, ['Karim', phone, karim.slug]);
    const row = await w.store.tx((tx) => tx.get('driver', karim.id));
    assert.deepEqual([row?.siren, row?.address, row?.vtcCard, row?.registryNumber, row?.base], ['', '', '', '', null]);
    const card = (await w.call(claire, 'rides.get', { id: ride.id })).driver;
    assert.deepEqual([card?.siren, card?.address, card?.plate, card?.legalName], ['', '', '', '']);
    // La facture de la cliente garde l'identité de l'entreprise, comme la loi l'impose.
    const invoice = await w.call(claire, 'invoices.forRide', { id: ride.id });
    assert.equal(invoice.seller.siren, before.siren);

    // La course suivante, chez un autre chauffeur, ne verse plus rien au premier.
    assert.equal((await w.call(claire, 'me')).client?.favoriteDriverId ?? null, null);
    const next = await w.book(claire, { date: '2027-04-08', hour: 10, driverId: sonia.id });
    await w.accept(sonia.id);
    const { split } = await w.drive(sonia.id, next.id);
    assert.equal(split.introducer, 0);
  });

  test('sessions : jeton haché, fermeture, expiration, mot de passe refusé', async () => {
    const w = await world();
    const { token } = await w.call(null, 'account.register', {
      firstName: 'Léa',
      lastName: 'Roux',
      phone: w.phone(),
      kind: 'person',
      email: 'Lea@Exemple.fr',
      password: 'un-long-secret',
    });
    assert.equal((await w.platform.run('me', {}, { token })).email, 'lea@exemple.fr');
    // Utilisée le vingt-cinquième jour, la session tient encore au quarantième.
    w.wait(25 * 24 * 60);
    await w.platform.run('me', {}, { token });
    w.wait(15 * 24 * 60);
    await w.platform.run('me', {}, { token });
    const rows = await w.store.tx((tx) => tx.find('session', {}));
    assert.ok(rows.every((r) => r.id !== token && !r.id.includes(token)));
    await assert.rejects(
      w.call(null, 'session.open', { email: 'lea@exemple.fr', password: 'mauvais-secret' }),
      refuses('bad_credentials'),
    );
    await assert.rejects(
      w.call(null, 'session.open', { email: 'inconnu@exemple.fr', password: 'mauvais-secret' }),
      refuses('bad_credentials'),
    );
    const second = await w.call(null, 'session.open', { email: 'lea@exemple.fr', password: 'un-long-secret' });
    await w.platform.run('session.close', { everywhere: true }, { token: second.token });
    await assert.rejects(w.platform.run('me', {}, { token }), refuses('auth_required'));
    const third = await w.call(null, 'session.open', { email: 'lea@exemple.fr', password: 'un-long-secret' });
    w.wait(31 * 24 * 60);
    await assert.rejects(w.platform.run('me', {}, { token: third.token }), refuses('auth_required'));
    await assert.rejects(
      w.call(null, 'account.register', {
        firstName: 'X',
        lastName: 'Y',
        phone: w.phone(),
        kind: 'person',
        email: 'lea@exemple.fr',
        password: 'un-long-secret',
      }),
      refuses('email_taken'),
    );
  });

  test('mot de passe : l’ancien est exigé, les autres appareils sont déconnectés', async () => {
    const w = await world();
    const { token } = await w.call(null, 'account.register', {
      firstName: 'Léa',
      lastName: 'Roux',
      phone: w.phone(),
      kind: 'person',
      email: 'lea@exemple.fr',
      password: 'un-long-secret',
    });
    const other = await w.call(null, 'session.open', { email: 'lea@exemple.fr', password: 'un-long-secret' });
    const change = (current: string, next: string) =>
      w.platform.run('me.password', { current, next }, { token: token as string });
    await assert.rejects(change('mauvais-secret', 'un-autre-secret'), refuses('bad_credentials'));
    await assert.rejects(change('un-long-secret', 'court'), refuses('invalid'));
    await change('un-long-secret', 'un-autre-secret');
    assert.equal((await w.platform.run('me', {}, { token: token as string })).firstName, 'Léa');
    await assert.rejects(w.platform.run('me', {}, { token: other.token }), refuses('auth_required'));
    await assert.rejects(
      w.call(null, 'session.open', { email: 'lea@exemple.fr', password: 'un-long-secret' }),
      refuses('bad_credentials'),
    );
    await w.call(null, 'session.open', { email: 'lea@exemple.fr', password: 'un-autre-secret' });
  });

  test('réservation : préavis, période ouverte, zone couverte et prix expiré', async () => {
    const w = await world();
    await w.driver('Karim');
    const claire = await w.client();
    await assert.rejects(w.book(claire, { date: TUE, hour: 10, minute: 30 }), refuses('too_soon'));
    await assert.rejects(w.book(claire, { date: '2027-05-20', hour: 10 }), refuses('too_far'));
    await assert.rejects(
      w.quote(claire, { date: WED, hour: 10, to: { label: 'Djerba', lat: 33.8, lon: 10.85 } }),
      refuses('outside'),
    );
    await assert.rejects(w.quote(claire, { date: WED, hour: 10, to: PLACES.gare }), refuses('same_place'));
    const quote = await w.quote(claire, { date: WED, hour: 10 });
    w.wait(21);
    await assert.rejects(
      w.call(claire, 'rides.create', {
        quoteId: quote.id,
        options: { passengers: 1, bags: 0, electric: false },
        payMethod: 'onboard',
        relayAllowed: true,
      }),
      refuses('quote_expired'),
    );
  });

  test('options : un véhicule trop petit ou non électrique n’est jamais proposé', async () => {
    const w = await world();
    const small = await w.driver('Karim', { energy: 'thermal', seats: 4 });
    const van = await w.driver('Sonia', { energy: 'electric', seats: 7 });
    const claire = await w.client();
    await w.book(claire, { date: WED, hour: 10 }, { options: { passengers: 6, bags: 2, electric: false } });
    assert.equal((await w.call(small.id, 'driver.proposals')).length, 0);
    assert.equal((await w.call(van.id, 'driver.proposals')).length, 1);
    await w.book(claire, { date: WED, hour: 15 }, { options: { passengers: 1, bags: 1, electric: true } });
    assert.equal((await w.call(small.id, 'driver.proposals')).length, 0);
    assert.equal((await w.call(van.id, 'driver.proposals')).length, 2);
  });

  test('pilotage : taxi de remplacement, signalement, fonctions éteintes et mesures de la porte 0', async () => {
    const w = await world();
    const claire = await w.client();
    const ride = await w.book(claire, { date: WED, hour: 10 });
    assert.equal(ride.status, 'unassigned');
    await w.call(w.operator, 'ops.taxi', { id: ride.id, extra: 1_500 });
    assert.equal((await w.call(claire, 'rides.get', { id: ride.id })).status, 'taxi');
    const { id } = await w.call(claire, 'rides.report', {
      id: ride.id,
      subject: 'Taxi en retard',
      message: 'Arrivé 10 minutes après.',
    });
    await w.call(w.operator, 'ops.ticket', { id, answer: 'Nous vous rappelons aujourd’hui.' });
    assert.ok((await w.call(claire, 'notices.list')).some((n) => n.kind === 'answer'));
    await w.call(w.operator, 'ops.flags', { loyalty: false, offers: false, sights: true });
    assert.equal((await w.call(claire, 'points.wallet', { side: 'client' })).enabled, false);
    const home = await w.call(w.operator, 'ops.overview');
    assert.equal(home.checks.length, 7);
    assert.equal(home.checks.find((c) => c.id === 'rides')?.value, 0);
    assert.equal((await w.call(w.operator, 'ops.export', { table: 'audit' })).length > 0, true);
  });

  test('une erreur en cours de route n’enregistre rien', async () => {
    const w = await world();
    const before = JSON.stringify(await w.store.tx((tx) => tx.find('account', {})));
    await assert.rejects(
      w.store.tx(async (tx) => {
        await tx.insert('setting', { id: 'temp', value: 1 });
        throw new Error('panne');
      }),
      /panne/,
    );
    assert.equal(await w.store.tx((tx) => tx.get('setting', 'temp')), undefined);
    assert.equal(JSON.stringify(await w.store.tx((tx) => tx.find('account', {}))), before);
  });

  test('acceptations simultanées : une seule passe', async () => {
    const w = await world();
    const karim = await w.driver('Karim');
    const claire = await w.client('Claire', { invitedBy: karim.slug });
    await w.book(claire, { date: WED, hour: 10, driverId: karim.id });
    const [p] = await w.call(karim.id, 'driver.proposals');
    const results = await Promise.allSettled(Array.from({ length: 6 }, () => w.call(karim.id, 'proposals.accept', { id: p.id })));
    assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  });

  test('entrées non prévues : champ inconnu, type faux et texte trop long sont refusés', async () => {
    const w = await world();
    const claire = await w.client();
    await assert.rejects(w.call(claire, 'me.update', { role: 'operator' } as any), refuses('invalid'));
    await assert.rejects(w.call(claire, 'me.update', { firstName: 'a'.repeat(100) }), refuses('invalid'));
    await assert.rejects(w.call(claire, 'me.client', { temperature: '21' } as any), refuses('invalid'));
    await assert.rejects(w.call(claire, 'driver.save', { payLink: 'javascript:alert(1)' } as any), refuses('invalid'));
  });
}
