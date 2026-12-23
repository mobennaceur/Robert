/*
 * Mesure du serveur sous charge, à lancer à la main :
 *   TEST_DATABASE_URL=postgres://… node test/server/charge.ts
 * Il remplit une base neuve (200 chauffeurs, 3 000 clients, 20 000 courses passées), puis mesure des appels réels en HTTP.
 */
import type { AddressInfo } from 'node:net';
import pg from 'pg';
import { tokenHash } from '../../core/api/operations/account.ts';
import { DOCUMENTS } from '../../core/domain/compliance.ts';
import { roughRoute } from '../../core/domain/geo.ts';
import { PARAMS } from '../../core/domain/params.ts';
import { randomId } from '../../core/ports.ts';
import { openApp } from '../../server/app.ts';
import { readConfig } from '../../server/config.ts';

const BASE = process.env.TEST_DATABASE_URL as string;
const name = `charge_${Date.now()}`;
const admin = new pg.Client({ connectionString: BASE });
await admin.connect();
await admin.query(`CREATE DATABASE ${name}`);
const url = Object.assign(new URL(BASE), { pathname: `/${name}` }).href;

const DRIVERS = 200;
const CLIENTS = 3_000;
const RIDES = 20_000;
const day = 86_400_000;
const at = (offset: number) => new Date(Date.now() + offset).toISOString();
const spot = (seed: number) => ({
  label: `${seed % 90} rue des Essais, 75012 Paris`,
  lat: 48.82 + ((seed * 7919) % 900) / 10_000,
  lon: 2.26 + ((seed * 104_729) % 1_500) / 10_000,
});

const app = await openApp(
  readConfig({ DATABASE_URL: url, ROBERT_URL: 'http://localhost', PORT: '0', ROBERT_LOG: 'error', ROBERT_TRUST_PROXY: '1' }),
  () => undefined,
  {
    geo: {
      search: async () => [],
      reverse: async () => null,
      route: async (a, b) => ({ ...roughRoute(a, b), estimated: false }),
    },
    sights: { around: async () => [] },
  },
);
const { pool } = app;
/** Insertion en bloc, sans passer par les règles : seule la quantité compte ici. */
const fill = async (table: string, rows: Record<string, unknown>[]) => {
  const columns = Object.keys(rows[0]);
  for (let i = 0; i < rows.length; i += 1_000)
    await pool.query(
      `INSERT INTO "${table}" (${columns.map((c) => `"${c}"`).join(',')}) SELECT ${columns.map((c) => `"${c}"`).join(',')} FROM jsonb_populate_recordset(NULL::"${table}", $1)`,
      [JSON.stringify(rows.slice(i, i + 1_000))],
    );
};
const account = (id: string, i: number, roles: string[]) => ({
  id,
  email: `${id}@essai.fr`,
  phone: `+336${String(10_000_000 + i)}`,
  first_name: `P${i}`,
  last_name: 'Essai',
  roles,
  status: 'active',
  fictional: false,
  created_at: at(-90 * day),
});
const driverId = (i: number) => `d${i % DRIVERS}`;
const clientId = (i: number) => `c${i % CLIENTS}`;
const all = Array.from({ length: 7 }, () => [[0, 1_440]]);
await fill('account', [
  ...Array.from({ length: DRIVERS }, (_, i) => account(driverId(i), i, ['driver'])),
  ...Array.from({ length: CLIENTS }, (_, i) => account(clientId(i), 1_000 + i, ['client'])),
]);
await fill(
  'driver',
  Array.from({ length: DRIVERS }, (_, i) => ({
    id: driverId(i),
    slug: `d-${i}`,
    display_name: `Chauffeur ${i}`,
    legal_name: 'Essai',
    legal_form: 'company',
    siren: '732829320',
    vat_regime: 'normal',
    vtc_card: '1',
    registry_number: 'EVTC',
    address: 'Paris',
    base: spot(i),
    status: 'verified',
    bio: '',
    accepts_network: true,
    paused: false,
    tariff: PARAMS.defaultTariff,
    weekly: all,
    exceptions: {},
    relay_ids: [driverId(i + 1), driverId(i + 2)],
    remote: false,
    created_at: at(-90 * day),
  })),
);
await fill(
  'vehicle',
  Array.from({ length: DRIVERS }, (_, i) => ({
    id: `v${i}`,
    driver_id: driverId(i),
    make: 'Kia',
    model: 'EV6',
    color: 'Grise',
    plate: 'AB-123-CD',
    energy: 'electric',
    seats: 4,
    bags: 3,
  })),
);
await fill(
  'document',
  Array.from({ length: DRIVERS }, (_, i) => i).flatMap((i) =>
    DOCUMENTS.map((d) => ({
      id: `p${i}${d.kind}`,
      driver_id: driverId(i),
      kind: d.kind,
      number: '1',
      expires_on: '2099-01-01',
      status: 'accepted',
      updated_at: at(0),
    })),
  ),
);
await fill(
  'client',
  Array.from({ length: CLIENTS }, (_, i) => ({
    id: clientId(i),
    kind: 'person',
    preferences: { music: 'none', talk: 'any', temperature: 21, notes: '' },
    consents: { offers: false, sights: false, at: null },
    origin_kind: 'driver',
    origin_driver_id: driverId(i),
    origin_since: at(-60 * day),
    favorite_driver_id: driverId(i),
    relay_approved: true,
  })),
);
const line = roughRoute(spot(1), spot(2)).line;
await fill(
  'ride',
  Array.from({ length: RIDES }, (_, i) => {
    const pickup = at(-(1 + (i % 85)) * day);
    return {
      id: `r${i}`,
      number: `R${i}`,
      token: `t${i}`,
      client_id: clientId(i),
      passenger: { name: 'P', phone: null },
      from: spot(i),
      to: spot(i + 7),
      pickup_at: pickup,
      distance_m: 12_000,
      duration_s: 1_500,
      line,
      estimated: false,
      options: { passengers: 1, bags: 0, electric: false },
      price: 4_300,
      detail: { base: 800, distance: 1_920, duration: 875, night: 0, floor: 705, total: 4_300 },
      tariff: PARAMS.defaultTariff,
      company: false,
      origin_kind: 'own',
      relay_allowed: true,
      relay_asked: false,
      driver_id: driverId(i),
      driver_card: { id: driverId(i), name: 'C', phone: null, plate: 'AB' },
      status: 'completed',
      times: { completed: pickup },
      cancel_fee: 0,
      pay_method: 'onboard',
      paid: true,
      waited_min: 0,
      waiting_fee: 0,
      fund_credit: 0,
      split: {
        origin: 'own',
        price: 4_300,
        technicalFee: 172,
        commission: 0,
        waived: 0,
        driverNet: 4_128,
        introducer: 0,
        companyFee: 0,
        robertNet: 143,
        fund: 14,
      },
      co2_g: 0,
      remote: false,
      created_at: pickup,
    };
  }),
);
await fill(
  'ledger',
  Array.from({ length: RIDES }, (_, i) => ({
    id: `l${i}`,
    driver_id: driverId(i),
    ride_id: `r${i}`,
    kind: 'ride',
    amount: 4_300,
    month: at(-(1 + (i % 85)) * day).slice(0, 7),
    at: at(-(1 + (i % 85)) * day),
  })),
);
const tokens = new Map<string, string>();
for (let i = 0; i < 150; i++)
  for (const id of [driverId(i), clientId(i)]) {
    const token = randomId() + randomId();
    tokens.set(id, token);
    await pool.query(
      'INSERT INTO "session" ("id","account_id","device","created_at","expires_at") VALUES ($1,$2,\'\',now(),now() + interval \'1 day\') ON CONFLICT DO NOTHING',
      [await tokenHash(token), id],
    );
  }
await pool.query('ANALYZE');
await new Promise<void>((ok) => app.server.listen(0, '127.0.0.1', ok));
const root = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;

let visitor = 0;
const call = async (who: string | null, method: string, path: string, body?: unknown) => {
  const r = await fetch(root + path, {
    method,
    headers: {
      ...(who ? { authorization: `Bearer ${tokens.get(who)}` } : {}),
      'content-type': 'application/json',
      'x-forwarded-for': `10.${++visitor % 250}.${(visitor >> 8) % 250}.1`,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await r.json();
  if (!r.ok) throw new Error(`${path} : ${r.status} ${json.error?.message}`);
  return json;
};
/** Lance `total` appels, `width` à la fois, et rend les durées triées. */
const measure = async (label: string, total: number, width: number, work: (i: number) => Promise<unknown>) => {
  const times: number[] = [];
  const errors = new Map<string, number>();
  let next = 0;
  const began = performance.now();
  await Promise.all(
    Array.from({ length: width }, async () => {
      while (next < total) {
        const i = next++;
        const t = performance.now();
        try {
          await work(i);
          times.push(performance.now() - t);
        } catch (e) {
          errors.set((e as Error).message, (errors.get((e as Error).message) ?? 0) + 1);
        }
      }
    }),
  );
  times.sort((a, b) => a - b);
  const q = (p: number) => `${Math.round(times[Math.floor((times.length - 1) * p)] ?? 0)} ms`;
  console.log(
    `${label.padEnd(42)} médiane ${q(0.5).padStart(7)}   95 % ${q(0.95).padStart(7)}   ${Math.round(total / ((performance.now() - began) / 1000))} par seconde${errors.size ? `   refus : ${JSON.stringify([...errors])}` : ''}`,
  );
};
console.log(`Base : ${DRIVERS} chauffeurs, ${CLIENTS} clients, ${RIDES} courses. Vingt appels simultanés.`);
await measure('Profil', 400, 20, (i) => call(clientId(i % 150), 'GET', '/v1/me'));
await measure('Trajets d’un client', 400, 20, (i) => call(clientId(i % 150), 'GET', '/v1/rides'));
await measure('Agenda d’un chauffeur', 400, 20, (i) =>
  call(driverId(i % 150), 'GET', `/v1/driver/agenda?date=${at(0).slice(0, 10)}`),
);
await measure('Revenus du mois', 400, 20, (i) =>
  call(driverId(i % 150), 'GET', `/v1/driver/earnings?month=${at(0).slice(0, 7)}`),
);
await measure('Prix d’un trajet', 400, 20, (i) =>
  call(clientId(i % 150), 'POST', '/v1/quotes', {
    from: spot(i),
    to: spot(i + 9),
    pickupAt: at(5 * day),
    driverId: driverId(i % 150),
  }),
);
await measure('Réservation avec son chauffeur', 150, 20, async (i) => {
  const quote = await call(clientId(i), 'POST', '/v1/quotes', {
    from: spot(i),
    to: spot(i + 9),
    pickupAt: at((3 + (i % 20)) * day),
    driverId: driverId(i),
  });
  await call(clientId(i), 'POST', '/v1/rides', {
    quoteId: quote.id,
    options: { passengers: 1, bags: 0, electric: false },
    payMethod: 'onboard',
    relayAllowed: true,
  });
});
await measure('Réservation dans tout le réseau', 100, 20, async (i) => {
  const quote = await call(clientId(i), 'POST', '/v1/quotes', {
    from: spot(i),
    to: spot(i + 9),
    pickupAt: at((3 + (i % 20)) * day),
  });
  await call(clientId(i), 'POST', '/v1/rides', {
    quoteId: quote.id,
    options: { passengers: 1, bags: 0, electric: false },
    payMethod: 'onboard',
    relayAllowed: true,
  });
});
await app.close();
await admin.query(`DROP DATABASE ${name} WITH (FORCE)`);
await admin.end();
