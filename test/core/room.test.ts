import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GuestKeys, HostKeys, invitationText, RELAYS, readInvitation, topics } from '../../core/live/room.ts';
import { openMqtt } from '../../web/live/state/mqtt.ts';
import { openRelay } from '../relay.ts';

const until = async (check: () => unknown, ms = 3_000) => {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error('attendu en vain');
    await new Promise((ok) => setTimeout(ok, 5));
  }
};
const invite = (k: HostKeys, relay: string = RELAYS[0]) => ({ room: k.room, relay, key: k.publicKey });

test('un lien d’invitation se relit à l’identique, et un lien abîmé est refusé', async () => {
  const i = invite(await HostKeys.make());
  assert.deepEqual(readInvitation(invitationText(i)), i);
  const own = invite(await HostKeys.make(), 'wss://relais.exemple.fr/mqtt');
  assert.deepEqual(readInvitation(invitationText(own)), own);
  assert.equal(readInvitation(invitationText({ ...i, relay: 'https://ailleurs.exemple/vol' })), null, 'autre chose qu’un relais');
  assert.equal(readInvitation(invitationText(i).slice(1)), null);
  assert.equal(readInvitation('nimporte.0.quoi'), null);
});

test('chaque invité a sa clé : l’un ne lit pas les messages de l’autre', async () => {
  const host = await HostKeys.make();
  const [a, b] = [await GuestKeys.make(invite(host)), await GuestKeys.make(invite(host))];
  const fromA = await host.open(await a.seal('bonjour de A'));
  assert.deepEqual(fromA, { guest: a.name, raw: 'bonjour de A' });
  await host.open(await b.seal('bonjour de B'));
  const secret = (await host.seal(a.name, 'point de rencontre exact')) as Uint8Array<ArrayBuffer>;
  assert.equal(await b.open(secret), null);
  assert.equal(await a.open(secret), 'point de rencontre exact');
  assert.equal(await host.seal('inconnu', 'x'), null);
});

test('un message rejoué ou modifié est ignoré', async () => {
  const host = await HostKeys.make();
  const guest = await GuestKeys.make(invite(host));
  const first = await guest.seal('un');
  assert.equal((await host.open(first))?.raw, 'un');
  assert.equal(await host.open(first), null, 'rejoué');
  const second = await guest.seal('deux');
  second[second.length - 1] ^= 1;
  assert.equal(await host.open(second), null, 'modifié');
  assert.equal(await host.open(new Uint8Array(20)), null, 'trop court');
  assert.equal(await host.open(crypto.getRandomValues(new Uint8Array(200))), null, 'bruit');
});

test('le relais transporte des messages longs sans rien pouvoir lire', async () => {
  const relay = openRelay();
  const url = await relay.ready;
  const host = await HostKeys.make();
  const guest = await GuestKeys.make(invite(host));
  const got: string[] = [];
  let open = 0;
  const inbox = openMqtt(url, topics.toHost(host.room), {
    open: () => open++,
    message: async (_, data) => got.push((await host.open(data))?.raw ?? '?'),
    lost: () => undefined,
  });
  const outbox = openMqtt(url, topics.toGuest(host.room, guest.name), {
    open: () => open++,
    message: () => undefined,
    lost: () => undefined,
  });
  await until(() => open === 2);
  const long = JSON.stringify({ rue: 'Rue des Martyrs', points: Array.from({ length: 4_000 }, (_, i) => i) });
  outbox.publish(topics.toHost(host.room), await guest.seal(long));
  await until(() => got.length);
  assert.equal(got[0], long);
  assert.equal(
    relay.seen.some((s) => s.data.includes('Martyrs')),
    false,
  );
  inbox.close();
  outbox.close();
  relay.close();
});

test('la perte du relais est signalée', async () => {
  const relay = openRelay();
  let lost = false;
  let open = false;
  openMqtt(await relay.ready, 'sujet', {
    open: () => {
      open = true;
    },
    message: () => undefined,
    lost: () => {
      lost = true;
    },
  });
  await until(() => open);
  relay.cut();
  await until(() => lost);
  relay.close();
});
