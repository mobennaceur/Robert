import { type Input, type OpName, type Output, Platform } from '../../core/api/index.ts';
import { DOCUMENTS } from '../../core/domain/compliance.ts';
import { distanceM, roughRoute } from '../../core/domain/geo.ts';
import { fromLocal } from '../../core/domain/time.ts';
import { type AppEvent, randomId } from '../../core/ports.ts';
import { MemoryStore } from '../../core/store/memory.ts';
import type { Store } from '../../core/store/store.ts';

export const PLACES = {
  gare: { label: 'Gare de Lyon, 75012 Paris', lat: 48.8443, lon: 2.3744 },
  defense: { label: 'Parvis de La Défense, 92800 Puteaux', lat: 48.8919, lon: 2.2382 },
  orly: { label: 'Aéroport d’Orly, 94390 Orly', lat: 48.7262, lon: 2.3652 },
  republique: { label: 'Place de la République, 75003 Paris', lat: 48.8674, lon: 2.3636 },
  marseille: { label: 'Vieux-Port, 13001 Marseille', lat: 43.2951, lon: 5.3745 },
};

/** Plateforme de test : horloge réglable, itinéraires calculés à vol d'oiseau, aucun appel extérieur. */
export class World {
  at: string;
  readonly events: AppEvent[] = [];
  readonly platform: Platform;
  readonly store: Store;
  operator = '';
  private phones = 600_000_000;

  constructor(store: Store = new MemoryStore(), at = fromLocal('2027-04-06', 9 * 60)) {
    this.store = store;
    this.at = at;
    this.platform = new Platform(store, {
      mode: 'local',
      now: () => this.at,
      id: randomId,
      hash: async (p) => `test:${p}`,
      verify: async (p, h) => h === `test:${p}`,
      geo: {
        search: async (text) => Object.values(PLACES).filter((p) => p.label.toLowerCase().includes(text.toLowerCase())),
        reverse: async (point) => Object.values(PLACES).sort((a, b) => distanceM(a, point) - distanceM(b, point))[0],
        route: async (a, b) => ({ ...roughRoute(a, b), estimated: false }),
      },
      sights: { around: async () => [] },
      emit: (e) => this.events.push(e),
      log: () => undefined,
    });
  }

  /** Avance l'horloge à une date et une heure de Paris. */
  goto(date: string, hour: number, minute = 0) {
    this.at = fromLocal(date, hour * 60 + minute);
  }
  wait(minutes: number) {
    this.at = new Date(Date.parse(this.at) + minutes * 60_000).toISOString();
  }
  call<N extends OpName>(who: string | null, name: N, input: Input<N> = {} as Input<N>): Promise<Output<N>> {
    return this.platform.run(name, input, who ? { accountId: who } : {});
  }
  tick() {
    return this.platform.run('system.tick', {}, { system: true });
  }
  phone() {
    return `0${this.phones++}`;
  }

  async boot() {
    if (this.operator) return this.operator;
    const { accountId } = await this.call(null, 'account.register', {
      firstName: 'Olivia',
      lastName: 'Pilote',
      phone: this.phone(),
      kind: 'person',
    });
    await this.store.tx((tx) => tx.update('account', accountId, { roles: ['client', 'operator'] }));
    this.operator = accountId;
    return accountId;
  }

  async client(firstName = 'Claire', extra: Partial<Input<'account.register'>> = {}) {
    return (
      await this.call(null, 'account.register', { firstName, lastName: 'Martin', phone: this.phone(), kind: 'person', ...extra })
    ).accountId;
  }

  async driver(
    firstName: string,
    o: {
      energy?: 'electric' | 'thermal';
      base?: keyof typeof PLACES;
      seats?: number;
      verified?: boolean;
      tariff?: Partial<Input<'driver.tariff'>>;
    } = {},
  ) {
    await this.boot();
    const { accountId: id } = await this.call(null, 'account.register', {
      firstName,
      lastName: 'Chauffeur',
      phone: this.phone(),
      kind: 'driver',
    });
    const { driver } = await this.call(id, 'driver.get');
    await this.call(id, 'driver.save', {
      legalName: `${firstName} Transport`,
      legalForm: 'company',
      siren: '732829320',
      vtcCard: '075-24-00012',
      registryNumber: 'EVTC075240012',
      address: '10 rue de Bercy, 75012 Paris',
      base: PLACES[o.base ?? 'gare'],
    });
    await this.call(id, 'driver.vehicle', {
      make: 'Tesla',
      model: 'Model 3',
      color: 'Noire',
      plate: 'gh123jk',
      energy: o.energy ?? 'electric',
      seats: o.seats ?? 4,
      bags: 3,
    });
    if (o.tariff) await this.call(id, 'driver.tariff', { ...driver.tariff, ...o.tariff });
    if (o.verified !== false) await this.verify(id);
    return { id, slug: driver.slug as string };
  }

  async verify(id: string) {
    for (const d of DOCUMENTS)
      await this.call(id, 'driver.document', {
        kind: d.kind,
        number: d.number ? 'A1' : undefined,
        expiresOn: d.expires ? '2028-01-31' : undefined,
      });
    await this.call(id, 'driver.submit');
    const file = await this.call(this.operator, 'ops.driver', { id });
    for (const d of file.documents) await this.call(this.operator, 'ops.document', { id: d.id, accept: true });
  }

  quote(who: string | null, o: Partial<Input<'quotes.create'>> & { date: string; hour: number; minute?: number }) {
    const { date, hour, minute, ...rest } = o;
    return this.call(who, 'quotes.create', {
      from: PLACES.gare,
      to: PLACES.defense,
      pickupAt: fromLocal(date, hour * 60 + (minute ?? 0)),
      ...rest,
    });
  }

  async book(
    who: string,
    o: Partial<Input<'quotes.create'>> & { date: string; hour: number; minute?: number },
    extra: Partial<Input<'rides.create'>> = {},
  ) {
    const quote = await this.quote(who, o);
    return this.call(who, 'rides.create', {
      quoteId: quote.id,
      options: { passengers: 1, bags: 1, electric: false },
      payMethod: 'onboard',
      relayAllowed: true,
      ...extra,
    });
  }

  /** Accepte la demande en attente d'un chauffeur. */
  async accept(driver: string) {
    const [p] = await this.call(driver, 'driver.proposals');
    if (!p) throw new Error('aucune demande en attente');
    return this.call(driver, 'proposals.accept', { id: p.id });
  }

  /** Conduit une course confirmée jusqu'à son terme, avec l'attente voulue au départ. */
  async drive(driver: string, rideId: string, o: { waitMin?: number; paid?: boolean; waiveWaiting?: boolean } = {}) {
    const ride = await this.call(driver, 'rides.get', { id: rideId });
    this.at = new Date(Date.parse(ride.pickupAt) - 20 * 60_000).toISOString();
    await this.call(driver, 'driver.advance', { id: rideId, to: 'approaching' });
    this.wait(15);
    await this.call(driver, 'driver.advance', { id: rideId, to: 'arrived' });
    this.wait(5 + (o.waitMin ?? 0));
    await this.call(driver, 'driver.advance', { id: rideId, to: 'onboard' });
    this.wait(Math.ceil(ride.durationS / 60));
    return this.call(driver, 'driver.complete', {
      id: rideId,
      method: 'card',
      paid: o.paid ?? true,
      waiveWaiting: o.waiveWaiting ?? false,
    });
  }
}
