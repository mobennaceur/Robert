import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { distanceM } from '../../core/domain/geo.ts';
import { Host } from '../../core/live/host.ts';
import { Network } from '../../core/live/network.ts';
import { GATES, PLACES } from '../../core/live/places.ts';
import { type ClientView, type DriverView, type Order, PROTOCOL } from '../../core/live/protocol.ts';
import { Simulation } from '../../core/live/simulation.ts';
import type { Client } from '../../core/live/state.ts';

const file = readFileSync(new URL('../../static/reseau/paris.bin', import.meta.url));
const network = new Network(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer);
const START = Date.parse('2026-12-23T18:00:00Z');
const open = (seed = 7) => new Simulation(network, { seed, start: START });
const beat = (s: Simulation, times: number, each?: () => void) => {
  for (let i = 0; i < times; i++) {
    s.world.tick(s.now, s.step(1));
    s.world.drain();
    each?.();
  }
};

test('les lieux connus tombent tous sur le réseau de rues', () => {
  for (const p of [...PLACES, ...GATES]) assert.ok(distanceM(p, network.point(network.nearest(p))) < 120, p.label);
});

test('la ville vit : des courses, des retours, des recherches, et jamais deux clients dans une voiture', () => {
  const s = open();
  const seen = new Set<string>();
  beat(s, 400, () => {
    const riders = new Map<string, number>();
    for (const r of s.world.rides.values()) riders.set(r.driverId, (riders.get(r.driverId) ?? 0) + 1);
    assert.ok([...riders.values()].every((n) => n === 1));
    for (const p of s.world.people.values()) {
      assert.ok(p.id.startsWith('s-'), 'chaque personnage porte la marque de la simulation');
      if (p.rideId) assert.ok(s.world.rides.has(p.rideId), `${p.id} suit une course qui existe`);
      seen.add(`${p.role} ${p.state}`);
    }
  });
  for (const state of [
    'client present',
    'client search',
    'client ride',
    'driver free',
    'driver return',
    'driver approach',
    'driver ride',
  ])
    assert.ok(seen.has(state), state);
  assert.ok(s.world.journal().filter((x) => x.state === 'done').length > 12);
});

test('la même graine donne la même ville', () => {
  const picture = (s: Simulation) => {
    beat(s, 60);
    return JSON.stringify([...s.world.people.values()].map((p) => [p.id, p.state, p.at]));
  };
  assert.equal(picture(open(3)), picture(open(3)));
  assert.notEqual(picture(open(3)), picture(open(4)));
});

test('une personne qui joue un client trouve une voiture et arrive', () => {
  const s = open();
  s.world.join('s-moi', { role: 'client', name: 'Camille', doorCheck: true }, s.now);
  const from = { label: 'Rue des Martyrs', lat: 48.8799, lon: 2.3402 };
  const to = { label: 'Place d’Italie', lat: 48.8313, lon: 2.3556 };
  s.world.position('s-moi', from, s.now);
  s.adopt('s-moi');
  const me = () => s.world.me('s-moi', s.now) as ClientView;
  assert.equal(s.speed, s.pace);
  assert.deepEqual(s.world.apply('s-moi', { kind: 'search', from, to }, s.now, s.route(from, to)), { ok: true });
  assert.equal(s.speed, 1, 'le temps reprend son cours normal quand il faut choisir');
  const path: string[] = [];
  for (let i = 0; i < 900 && !path.includes('door'); i++) {
    beat(s, 1, () => s.world.alive('s-moi', s.now));
    const m = me();
    const state = m.ride?.state ?? m.state;
    if (path.at(-1) !== state) path.push(state);
    if (m.state === 'search' && m.search?.proposals.length)
      s.world.apply('s-moi', { kind: 'request', driverId: m.search.proposals[0].driverId }, s.now);
    if (m.ride?.state === 'arrived') s.world.apply('s-moi', { kind: 'aboard' }, s.now);
  }
  assert.deepEqual(path.slice(-4), ['approach', 'arrived', 'onboard', 'door']);
});

test('une personne qui joue un chauffeur reçoit des demandes et garde la main', () => {
  const s = open();
  s.world.join('s-moi', Simulation.driverProfile('Nadia', GATES[0]), s.now);
  s.world.position('s-moi', { lat: 48.8765, lon: 2.3585 }, s.now);
  s.adopt('s-moi');
  const me = () => s.world.me('s-moi', s.now) as DriverView;
  const act = (order: Order) => assert.deepEqual(s.world.apply('s-moi', order, s.now), { ok: true });
  beat(s, 20);
  assert.equal(me().requests.length, 0, 'hors ligne, aucune demande');
  act({ kind: 'online' });
  for (let i = 0; i < 60 && !me().requests.length; i++) beat(s, 1);
  assert.ok(me().requests[0].mine);
  assert.equal(s.speed, 1);
  const wait = s.now;
  beat(s, 10);
  assert.equal(s.now - wait, 10_000);
  assert.equal(me().state, 'free', 'personne ne répond à sa place');
  act({ kind: 'take', requestId: me().requests[0].id });
  for (let i = 0; i < 900 && me().state !== 'arrived'; i++) beat(s, 1);
  act({ kind: 'start' });
  for (let i = 0; i < 900 && me().ride; i++) beat(s, 1);
  assert.equal(me().day.rides, 1);
  assert.ok(me().day.net > 0 && me().day.paidM > 1000);
});

test('changer de rôle ne laisse pas de course orpheline', () => {
  const s = open();
  const from = { label: 'Bastille', lat: 48.8531, lon: 2.3692 };
  const to = { label: 'Étoile', lat: 48.8738, lon: 2.295 };
  s.world.join('s-un', { role: 'client', name: 'Camille' }, s.now);
  s.world.position('s-un', from, s.now);
  s.adopt('s-un');
  s.world.apply('s-un', { kind: 'search', from, to }, s.now, s.route(from, to));
  s.world.apply('s-un', { kind: 'request' }, s.now);
  for (let i = 0; i < 200 && !s.world.people.get('s-un')?.rideId; i++) beat(s, 1);
  assert.ok((s.world.people.get('s-un') as Client).rideId);
  s.world.join('s-deux', Simulation.driverProfile('Nadia', GATES[0]), s.now);
  s.world.position('s-deux', from, s.now);
  s.adopt('s-deux');
  beat(s, 900);
  assert.equal(s.world.has('s-un'), false);
  for (const r of s.world.rides.values()) assert.ok(s.now - Math.max(...Object.values(r.at)) < 3_600_000);
});

test('un hôte de simulation refuse de se dire réel', async () => {
  const s = open();
  const host = new Host(s.world, { now: () => s.now, route: s.route });
  const got: unknown[] = [];
  const wire = host.connect({ send: (m) => got.push(m) });
  await wire.receive({ t: 'hello', v: PROTOCOL, session: 'x'.repeat(20), profile: { role: 'client', name: 'Camille' } });
  const hello = got[0] as { t: string; id: string; realm: string };
  assert.deepEqual([hello.t, hello.realm, hello.id.startsWith('s-')], ['welcome', 'simulation', true]);
});
