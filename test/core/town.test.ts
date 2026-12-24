import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { before, test } from 'node:test';
import { score } from '../../core/drive/score.ts';
import type { StyleName } from '../../core/drive/style.ts';
import { HABITS, pastOf } from '../../core/live/habits.ts';
import { Host } from '../../core/live/host.ts';
import { Network } from '../../core/live/network.ts';
import { CARS, SPECS } from '../../core/live/people.ts';
import { type ClientView, type DriverView, type Order, PROTOCOL, type Profile, type ToPhone } from '../../core/live/protocol.ts';
import { dice, Simulation, type Trouble } from '../../core/live/simulation.ts';
import { crewTurn } from '../../core/local/crew.ts';
import { type Cast, writePast } from '../../core/local/past.ts';
import { Town } from '../../core/local/town.ts';
import { modern } from '../../core/store/upgrade.ts';
import { measure } from '../../tools/habitudes.ts';

/** Les sept démonstrations demandées, jouées de bout en bout par le vrai moteur : la ville, l'hôte et le registre. */
const file = readFileSync(new URL('../../static/reseau/paris.bin', import.meta.url));
const network = new Network(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer);
const START = Date.parse('2026-12-21T17:00:00Z');
const FROM = { label: 'Rue des Martyrs', lat: 48.8799, lon: 2.3402 };
const TO = { label: 'Place d’Italie', lat: 48.8313, lon: 2.3556 };
const cast: Cast = {
  client: { id: 's-camille', profile: { role: 'client', name: 'Camille', doorCheck: false } },
  driver: {
    id: 's-nadia',
    profile: {
      role: 'driver',
      name: 'Nadia',
      home: { label: 'Ivry', lat: 48.8197, lon: 2.3672 },
      car: { ...CARS[0], plate: 'GU-482-RB' },
    },
  },
};

/** Une ville, son registre et la personne qui joue, branchés comme dans le téléphone. */
async function open(role: 'client' | 'driver', at = role === 'client' ? FROM : { lat: 48.8765, lon: 2.3585 }) {
  const sim = new Simulation(network, { seed: 7, start: START });
  sim.world.journal();
  sim.world.signals();
  const town = new Town(
    () => sim.now,
    (m) => SPECS[m],
  );
  await writePast(town, cast, dice(11));
  town.world = sim.world;
  let work: Promise<unknown> = Promise.resolve();
  sim.onDrive = (id, drive, rideId) => {
    work = work.then(() => town.drove(id, drive, rideId));
  };
  const host = new Host(sim.world, {
    now: () => sim.now,
    route: sim.route,
    identify: ({ profile }) => ({ id: cast[profile.role].id, profile }),
    save: town.save,
    call: town.call,
  });
  const heard: ToPhone[] = [];
  const wire = host.connect({ send: (m) => heard.push(m) });
  const who: Profile = cast[role].profile;
  await wire.receive({ t: 'hello', v: PROTOCOL, session: 'essai', profile: who, at: [at.lon, at.lat] });
  const id = cast[role].id;
  const person = sim.world.people.get(id);
  assert.ok(person);
  person.profile = (await town.introduce(id, who)) as never;
  sim.adopt(id);
  const s = {
    sim,
    town,
    id,
    me: () => sim.world.me(id, sim.now),
    c: () => sim.world.me(id, sim.now) as ClientView,
    d: () => sim.world.me(id, sim.now) as DriverView,
    order: async (order: Order) => {
      const n = `${heard.length}-${Math.random()}`;
      await wire.receive({ t: 'order', n, order });
      const reply = heard.findLast((m) => m.t === 'reply' && m.n === n);
      assert.ok(reply?.t === 'reply');
      return reply.reply;
    },
    beat: async (times: number, until: () => boolean = () => false) => {
      for (let i = 0; i < times; i++) {
        if (until()) return true;
        await host.beat(sim.step(1));
      }
      await work;
      return until();
    },
    settle: () => work,
  };
  return s;
}
type City = Awaited<ReturnType<typeof open>>;

/** Choisit la première proposition selon un critère et monte à bord. */
async function board(s: City, by: 'price' | 'green' | 'smooth' = 'green') {
  s.sim.pace = 14;
  assert.deepEqual(await s.order({ kind: 'search', from: FROM, to: TO }), { ok: true });
  await s.order({ kind: 'sort', by });
  for (let i = 0; i < 6 && s.c().state !== 'ride'; i++) {
    const list = s.c().search?.proposals ?? [];
    if (list.length) await s.order({ kind: 'request', driverId: list[0].driverId });
    await s.beat(40, () => s.c().state === 'ride' || s.c().state === 'search');
  }
  assert.ok(await s.beat(400, () => s.c().ride?.state === 'arrived'), 'la voiture arrive');
  assert.deepEqual(await s.order({ kind: 'aboard' }), { ok: true });
  assert.equal(s.c().ride?.state, 'onboard');
}

let client: City;
before(async () => {
  client = await open('client');
});

test('le passé des personnages sort des opérations du service', async () => {
  const { town } = client;
  const green = await town.run('s-camille', 'green.client', {});
  assert.ok(green.year.rides >= 12 && green.series.length >= 3);
  assert.equal(
    green.year.total,
    green.series.reduce((t, m) => t + m.total, 0),
    'l’année est la somme de ses mois',
  );
  const wallet = await town.run('s-camille', 'points.wallet', { side: 'client' });
  assert.equal(
    wallet.points,
    wallet.history.reduce((t, h) => t + h.points, 0),
    'le solde est la somme de ses lignes',
  );
  const nadia = await town.run('s-nadia', 'drive.score', {});
  assert.ok(nadia.weeks.at(-1)!.value > nadia.weeks[0].value, 'sa conduite s’est assouplie');
  assert.ok(nadia.last.every((t) => (t.score ?? -1) >= 0 && t.km > 0));
  const life = await town.run('s-nadia', 'life.overview', { from: '2026-12-01', to: '2026-12-20' });
  assert.deepEqual(life.costs.missing, []);
  const p = life.profit;
  assert.equal(p.net, p.income - p.fees - p.energy - p.care - p.fixed - p.social);
  assert.equal(life.costs.carrier, 'electricity');
  const book = await town.run('s-nadia', 'green.driver', {});
  assert.equal(book.card.basis, 'purchases', 'ses recharges mesurent sa consommation');
  assert.ok(book.rank && book.rank.of >= 5);
});

test('un trajet électrique donne un bilan carbone, des points et un partage', async () => {
  const s = client;
  const before = (await s.town.run(s.id, 'points.wallet', { side: 'client' })).points;
  await board(s);
  const ride = s.c().ride!;
  assert.equal(ride.other.car?.electric, true);
  assert.equal(ride.carbon.direct, 0);
  const share = await s.town.call(s.id, 'safe.share', { id: ride.id, name: 'Sofia' });
  assert.equal((share as { name: string }).name, 'Sofia');
  assert.ok(await s.beat(900, () => s.c().ride === null), 'la course se termine');
  const end = s.c().last!;
  assert.equal(end.state, 'done');
  const book = await s.town.run(s.id, 'green.ride', { id: end.id });
  // Le registre et l'écran de fin font le même calcul : un gramme d'écart au plus, celui des arrondis.
  assert.ok(Math.abs(book.total - end.carbon!.total) <= 3, `${book.total} et ${end.carbon!.total}`);
  assert.equal(book.direct, 0);
  assert.ok(book.avoided > 0 && book.basis === 'homologated');
  const wallet = await s.town.run(s.id, 'points.wallet', { side: 'client' });
  const lines = wallet.history.filter((h) => h.rideId === end.id && h.kind !== 'mission');
  assert.deepEqual(
    lines.map((h) => h.points).sort(),
    end.points.map((p) => p.points).sort(),
    'chaque ligne annoncée est au portefeuille',
  );
  assert.ok(wallet.points > before);
});

const troubles: [Trouble, string][] = [
  ['detour', 'detour'],
  ['stop', 'stop'],
  ['silence', 'silence'],
];
for (const [what, kind] of troubles)
  test(`une situation provoquée (${what}) est vue par la veille, puis expliquée par le chauffeur`, async () => {
    const s = client;
    await board(s, 'price');
    const price = s.c().ride!.price;
    assert.ok(await s.beat(120, () => (s.c().ride?.car?.meters ?? 0) > 500));
    assert.equal(s.sim.provoke(what), null);
    assert.ok(await s.beat(120, () => !!s.c().ride?.safe.check), 'une question se pose');
    const check = s.c().ride!.safe.check!;
    assert.equal(check.kind, kind);
    assert.equal(s.sim.speed, 1, 'le temps ralentit : la personne doit répondre');
    assert.ok(await s.beat(40, () => !!s.c().ride?.safe.check?.driver), 'le chauffeur explique');
    assert.deepEqual(await s.order({ kind: 'answer', check: check.id, says: 'fine' }), { ok: true });
    assert.ok(await s.beat(1500, () => s.c().ride === null), 'la course reprend et se termine');
    assert.equal(s.c().last?.state, 'done');
    assert.equal(s.c().last?.price, price);
    assert.ok((s.c().last?.checks ?? 0) >= 1);
  });

test('le téléphone du chauffeur s’éteint : celui du passager continue, sans question ni trou dans le suivi', async () => {
  const s = client;
  await board(s, 'price');
  assert.ok(await s.beat(120, () => (s.c().ride?.car?.meters ?? 0) > 500));
  assert.equal(s.sim.provoke('phone'), null);
  assert.ok(await s.beat(60, () => s.c().ride?.car?.by === 'client'), 'le relais est pris');
  const from = s.c().ride?.car?.meters ?? 0;
  await s.beat(60);
  assert.ok((s.c().ride?.car?.meters ?? 0) > from + 100, 'la voiture avance toujours');
  assert.ok(await s.beat(900, () => s.c().ride === null), 'l’arrivée est reconnue');
  assert.equal(s.c().last?.checks, 0);
  assert.equal(s.c().last?.awayM, 0);
});

test('une alerte s’enregistre avec sa position, et une levée sous contrainte la laisse ouverte', async () => {
  const s = client;
  await board(s, 'smooth');
  await s.beat(20);
  assert.deepEqual(await s.order({ kind: 'alarm', level: 'danger' }), { ok: true });
  let book = await s.town.run(s.id, 'safe.overview', {});
  assert.ok(book.alarms[0].place && book.alarms[0].rideId === s.c().ride!.id && !book.alarms[0].closedAt);
  await s.order({ kind: 'noted', name: 'Sofia' });
  book = await s.town.run(s.id, 'safe.overview', {});
  assert.equal(book.alarms[0].seen[0].name, 'Sofia');
  await s.order({ kind: 'calm', how: 'duress' });
  book = await s.town.run(s.id, 'safe.overview', {});
  assert.deepEqual([book.alarms[0].closing, book.alarms[0].closedAt], ['duress', null]);
  // Descendre trop tôt se voit au bilan.
  await s.beat(300, () => (s.c().ride?.car?.meters ?? 0) > 700);
  assert.equal(s.sim.provoke('early'), null);
  await s.beat(3);
  assert.ok((s.c().last?.awayM ?? 0) > 350);
});

test('un incident sépare deux personnes, puis l’équipe de la simulation répond', async () => {
  const s = client;
  const ride = s.c().last!;
  const made = await s.town.run(s.id, 'incidents.create', { category: 'behaviour', rideId: ride.id, text: 'Propos déplacés' });
  assert.equal(made.status, 'received');
  await s.town.call(s.id, 'incidents.add', { id: made.id, text: 'À la hauteur du pont.' });
  for (let i = 0; i < 3; i++) {
    await s.beat(60);
    await crewTurn(s.town);
  }
  const [file] = (await s.town.run(s.id, 'safe.overview', {})).incidents;
  assert.equal(file.status, 'closed');
  assert.ok(file.notes.length >= 3 && file.outcome);
});

test('la conduite d’une course est mesurée, notée et conteste ce qui est faux', async () => {
  const s = await open('driver');
  s.sim.pace = 14;
  const before = await s.town.run(s.id, 'drive.score', {});
  await s.order({ kind: 'online' });
  assert.ok(await s.beat(200, () => s.d().requests.some((r) => r.mine)));
  const asked = s.d().requests.find((r) => r.mine)!;
  assert.ok(asked.leaves < asked.net && asked.leaves > 0, 'ce qui reste compte les kilomètres et les cotisations');
  assert.ok(asked.trust?.since);
  await s.order({ kind: 'take', requestId: asked.id });
  assert.ok(await s.beat(600, () => s.d().ride?.state === 'arrived'));
  await s.order({ kind: 'start' });
  assert.ok(await s.beat(900, () => s.d().ride === null));
  await s.beat(2);
  await s.settle();
  const after = await s.town.run(s.id, 'drive.score', {});
  assert.equal(after.trips, before.trips + 1);
  assert.equal(after.last[0].rideId, s.d().last!.id);
  assert.ok(after.last[0].km > 1 && (after.last[0].score ?? 0) > 0);
  // Contester retire l'événement aussitôt ; l'équipe répond ensuite.
  const event = after.events.find((e) => e.status === 'counted')!;
  await s.town.call(s.id, 'drive.contest', { id: event.id, reason: 'gps' });
  const open2 = await s.town.run(s.id, 'drive.score', {});
  assert.ok(open2.score.value >= after.score.value);
  await crewTurn(s.town);
  await s.beat(8);
  await crewTurn(s.town);
  const closed = (await s.town.run(s.id, 'drive.score', {})).events.find((e) => e.id === event.id)!;
  assert.equal(closed.status, 'removed');
  assert.ok(closed.answer);
});

test('un avantage payé par la cagnotte rejoint les revenus du chauffeur', async () => {
  const s = await open('driver');
  const before = await s.town.run(s.id, 'points.wallet', { side: 'driver' });
  assert.equal(before.rewards.find((r) => r.id === 'commission')?.state, 'ready');
  await s.town.call(s.id, 'points.redeem', { side: 'driver', id: 'commission' });
  const after = await s.town.run(s.id, 'points.wallet', { side: 'driver' });
  assert.equal(after.points, before.points - before.rewards.find((r) => r.id === 'commission')!.points);
  assert.equal(after.fund.spent, before.fund.spent + 400);
});

test('un conseil suivi mène la voiture au secteur annoncé', async () => {
  const at = Date.parse('2026-12-21T17:00:00Z');
  const sim = new Simulation(network, {
    seed: 7,
    start: at,
    happenings: [
      {
        id: 'v',
        kind: 'show',
        name: 'Fin de spectacle',
        at: { lat: 48.8716, lon: 2.342 },
        from: at + 5 * 60_000,
        to: at + 39 * 60_000,
        people: 1_500,
        source: 'essai',
      },
    ],
  });
  sim.world.join('s-moi', cast.driver.profile, sim.now);
  sim.world.position('s-moi', { lat: 48.8765, lon: 2.3585 }, sim.now);
  sim.adopt('s-moi');
  sim.world.apply('s-moi', { kind: 'online' }, sim.now);
  const me = () => sim.world.me('s-moi', sim.now) as DriverView;
  sim.world.tick(sim.now, sim.step(1));
  assert.ok(me().advice?.move, 'la sortie de spectacle vaut le trajet');
  assert.deepEqual(sim.world.apply('s-moi', { kind: 'follow' }, sim.now), { ok: true });
  for (let i = 0; i < 200 && !me().going?.arrived; i++) sim.world.tick(sim.now, sim.step(1));
  assert.equal(me().going?.arrived, true);
});

test('le passé des chauffeurs virtuels est bien celui que mesure le moteur', () => {
  for (const name of Object.keys(HABITS) as StyleName[]) {
    const seen = measure(name, 200);
    assert.deepEqual(seen.habit, HABITS[name], `relancer tools/habitudes.ts : ${name}`);
  }
  const s = (mood: number) => {
    const p = pastOf(mood, 800);
    return score(p.exposure, p.events).value;
  };
  assert.ok(s(0.2) > s(1.3) && s(1.3) > s(1.9) && s(1.9) > s(2.8));
});

test('les données d’une version antérieure deviennent des points, une par une', () => {
  const old = { id: 'k', clientId: 'c', rideId: null, kind: 'ride', km: 42, at: '2026-10-01', expiresAt: '2027-10-01' };
  assert.deepEqual(modern('kilometer', old), {
    table: 'point',
    row: {
      id: 'k',
      accountId: 'c',
      side: 'client',
      kind: 'distance',
      points: 42,
      rideId: null,
      at: '2026-10-01',
      expiresAt: '2027-10-01',
    },
  });
  assert.equal(modern('voucher', { id: 'v', clientId: 'c' })?.row.accountId, 'c');
  assert.equal(modern('voucher', { id: 'v', accountId: 'a' })?.row.accountId, 'a');
  assert.equal(modern('inconnue', {}), null);
});
