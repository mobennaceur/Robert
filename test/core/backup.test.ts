import assert from 'node:assert/strict';
import { test } from 'node:test';
import { withBackup } from '../../core/adapters/backup.ts';
import { readPhoton } from '../../core/adapters/photon.ts';
import type { Address } from '../../core/domain/geo.ts';
import type { Geo } from '../../core/ports.ts';

const A: Address = { label: 'principal', lat: 48.85, lon: 2.35 };
const B: Address = { label: 'secours', lat: 48.85, lon: 2.35 };
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const service = (over: Partial<Geo>): Geo => ({
  search: async () => [A],
  reverse: async () => A,
  route: async () => ({ distanceM: 1, durationS: 1, line: [], estimated: false }),
  ...over,
});

test('le service principal suffit quand il répond', async () => {
  let asked = 0;
  const geo = withBackup(service({}), { search: async () => [B].filter(() => ++asked) });
  assert.deepEqual(await geo.search('x'), [A]);
  await wait(1_300);
  assert.equal(asked, 0, 'le second service n’est pas dérangé');
});

test('une panne passe la main tout de suite, puis n’est plus attendue', async () => {
  let asked = 0;
  const geo = withBackup(
    service({
      search: async () => {
        asked++;
        await wait(asked === 1 ? 5 : 5_000);
        throw new Error('panne');
      },
    }),
    { search: async () => [B] },
  );
  assert.deepEqual(await geo.search('x'), [B]);
  const began = Date.now();
  assert.deepEqual(await geo.search('y'), [B]);
  assert.ok(Date.now() - began < 200, 'la seconde recherche n’attend pas le service en panne');
});

test('un service lent est doublé après un peu plus d’une seconde', async () => {
  const geo = withBackup(service({ reverse: () => wait(3_000).then(() => A) }), { reverse: async () => B });
  const began = Date.now();
  assert.deepEqual(await geo.reverse(A), B);
  assert.ok(Date.now() - began < 2_000);
});

test('une réponse vide laisse sa chance au second service, puis fait foi', async () => {
  assert.deepEqual(await withBackup(service({ search: async () => [] }), { search: async () => [B] }).search('x'), [B]);
  assert.deepEqual(await withBackup(service({ search: async () => [] }), { search: async () => [] }).search('x'), []);
});

test('deux pannes donnent une erreur, jamais une attente sans fin', async () => {
  const down = (reason: string) => async () => {
    throw new Error(reason);
  };
  const geo = withBackup(service({ search: down('principal') }), { search: down('secours') });
  await assert.rejects(geo.search('x'), /principal/);
  await assert.rejects(geo.search('y'), /principal/, 'la raison reste la même quand le secours est interrogé d’abord');
});

test('une réponse de Photon devient une adresse courte, en France seulement', () => {
  const at = { geometry: { coordinates: [2.3402, 48.8799] } };
  const read = (properties: object) =>
    readPhoton({ ...at, properties: { countrycode: 'FR', city: 'Paris', postcode: '75009', ...properties } })?.label;
  assert.equal(read({ street: 'Rue des Martyrs', housenumber: '12' }), '12 Rue des Martyrs, 75009 Paris');
  assert.equal(read({ name: 'Gare du Nord', street: 'Rue de Dunkerque' }), 'Gare du Nord, 75009 Paris');
  assert.equal(readPhoton({ ...at, properties: { countrycode: 'BE', name: 'Ailleurs' } }), null);
  assert.equal(readPhoton({}), null);
});
