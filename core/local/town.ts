import { AppError } from '../api/errors.ts';
import { type Input, OPS, type OpName, type Output, Platform } from '../api/index.ts';
import { driverFacts, recordSignal, recordStep, trustOf } from '../api/live.ts';
import type { Ctx } from '../api/op.ts';
import { recordDrive } from '../api/operations/drive.ts';
import { apartFrom } from '../api/operations/safe.ts';
import { DOCUMENTS } from '../domain/compliance.ts';
import { CONSENTS, type Energy, PARAMS, PREFERENCES } from '../domain/params.ts';
import { defaultWeekly } from '../domain/schedule.ts';
import { iso } from '../domain/time.ts';
import type { Drive } from '../drive/session.ts';
import type { DriverFacts, Profile } from '../live/protocol.ts';
import type { RideStep, Signal } from '../live/state.ts';
import type { World } from '../live/world.ts';
import { type AppEvent, type Ports, randomId } from '../ports.ts';
import { MemoryStore } from '../store/memory.ts';
import type { Row } from '../store/schema.ts';

/** Consommation d'homologation d'une voiture, quand elle est connue. */
export type CarSpec = { fuel?: string; per100?: number };

/**
 * Registre d'une ville tenue par un téléphone : simulation, ou salon d'essai. C'est la plateforme entière, en mémoire,
 * avec les mêmes opérations et les mêmes règles que le serveur. Rien n'est écrit sur l'appareil, tout s'efface en partant.
 */
export class Town {
  readonly store = new MemoryStore();
  readonly platform: Platform;
  /** Heure de la ville. Le passé des personnages s'écrit à sa date, avec les mêmes opérations. */
  at: number | null = null;
  private clock: () => number;
  private known = new Set<string>();
  private specs: (model: string) => CarSpec | undefined;
  world: World | null = null;
  /** Personnages dont l'activité est suivie en entier. Les autres gardent les repères de leur profil. */
  private followed = new Set<string>();
  /** Change à chaque écriture : les tableaux de bord ouverts se relisent. */
  onChange: () => void = () => undefined;

  constructor(
    now: () => number,
    specs: (model: string) => CarSpec | undefined = () => undefined,
    emit: (e: AppEvent) => void = () => undefined,
  ) {
    this.clock = now;
    this.specs = specs;
    const offline = async (): Promise<never> => {
      throw new AppError('invalid', { message: 'Cette action demande une connexion à la plateforme.' });
    };
    const ports: Ports = {
      mode: 'local',
      now: () => iso(this.now()),
      id: randomId,
      hash: async () => '',
      verify: async () => false,
      geo: { search: offline, reverse: offline, route: offline },
      sights: { around: async () => [] },
      emit,
      log: (level, message, data) => {
        if (level === 'error') console.error(message, data ?? '');
      },
    };
    this.platform = new Platform(this.store, ports);
  }

  now = () => this.at ?? this.clock();

  /** Inscrit une personne de la carte : son compte, sa voiture et des pièces à jour. */
  async enroll(id: string, p: Profile): Promise<void> {
    if (this.known.has(id)) return;
    this.known.add(id);
    const at = iso(this.now());
    await this.store.tx(async (tx) => {
      if (!(await tx.get('account', id)))
        await tx.insert('account', {
          id,
          email: null,
          phone: p.phone ?? null,
          firstName: p.name,
          lastName: '',
          passwordHash: null,
          roles: ['client', ...(p.role === 'driver' ? ['driver'] : [])],
          status: 'active',
          fictional: true,
          createdAt: at,
        });
      if (!(await tx.get('client', id)))
        await tx.insert('client', {
          id,
          kind: 'person',
          company: null,
          siren: null,
          companyStatus: null,
          preferences: PREFERENCES,
          consents: CONSENTS,
          originKind: 'robert',
          originDriverId: null,
          originSince: at,
          invitedBy: null,
          favoriteDriverId: null,
          relayApproved: false,
        });
      if (p.role !== 'driver' || (await tx.get('driver', id))) return;
      const { facts: f } = p;
      const standing = f && { score: f.score, class: f.class, green: f.green, grams: f.grams, at };
      await tx.insert('driver', { ...blankDriver(id, p.name, at), standing: standing ?? null });
      const energy: Energy = p.car.energy ?? (p.car.electric ? 'electric' : 'thermal');
      const spec = this.specs(p.car.model);
      await tx.insert('vehicle', {
        id: `v-${id}`,
        driverId: id,
        make: '',
        model: p.car.model,
        color: p.car.color,
        plate: p.car.plate,
        energy,
        seats: p.car.seats,
        bags: 3,
        fuel: spec?.fuel ?? null,
        per100: spec?.per100 ?? null,
        odometer: null,
        checkedAt: at,
      });
      for (const d of DOCUMENTS)
        await tx.insert('document', {
          id: `${d.kind}-${id}`,
          driverId: id,
          kind: d.kind,
          number: null,
          expiresOn: d.expires ? iso(this.now() + 400 * 86_400_000).slice(0, 10) : null,
          fileName: null,
          status: 'accepted',
          reason: null,
          updatedAt: at,
        });
    });
  }

  /** Profil complété par ce que la plateforme sait de la personne. */
  async introduce(id: string, p: Profile): Promise<Profile> {
    await this.enroll(id, p);
    this.followed.add(id);
    return this.platform.work(id, async (ctx) => {
      for (const pair of await apartFrom(ctx, id)) this.world?.apart.add(pair);
      if (p.role === 'client') return { ...p, trust: await trustOf(ctx, id, ctx.me.createdAt) };
      const driver = (await ctx.tx.get('driver', id)) as Row<'driver'>;
      return { ...p, facts: await driverFacts(ctx, driver) };
    });
  }
  /** Relit les faits d'un chauffeur après une course ou une conduite, et les donne à la carte. */
  async refresh(id: string): Promise<DriverFacts | null> {
    if (!this.followed.has(id)) return null;
    const facts = await this.platform.work(null, async (ctx) => {
      const driver = await ctx.tx.get('driver', id);
      return driver ? driverFacts(ctx, driver) : null;
    });
    const person = this.world?.people.get(id);
    if (facts && person?.role === 'driver') person.profile.facts = facts;
    return facts;
  }

  /** Enregistre ce qui se passe sur la carte. Les personnes concernées sont inscrites au passage. */
  save = async (steps: RideStep[], signals: Signal[]): Promise<void> => {
    const { world } = this;
    const meet = async (id: string) => {
      const p = world?.people.get(id);
      if (p) await this.enroll(id, p.profile);
    };
    for (const s of signals) {
      const id = s.t === 'shift' ? s.driverId : s.personId;
      await meet(id);
      if (this.known.has(id)) await this.platform.work(null, (ctx) => recordSignal(ctx, s));
    }
    for (const s of steps) {
      await meet(s.clientId);
      await meet(s.driverId);
      await this.platform.work(null, (ctx) => recordStep(ctx, s));
      if (s.state === 'done') await this.refresh(s.driverId);
    }
    this.onChange();
  };
  async drove(driverId: string, drive: Drive, rideId: string | null): Promise<void> {
    const p = this.world?.people.get(driverId);
    if (p) await this.enroll(driverId, p.profile);
    if (!this.known.has(driverId)) return;
    await this.platform.work(null, async (ctx) => {
      const ride = rideId ? await ctx.tx.get('ride', rideId) : null;
      await recordDrive(ctx, driverId, drive, ride?.id ?? null, 'simulation');
    });
    await this.refresh(driverId);
    this.onChange();
  }

  call = async (id: string, name: string, input: unknown): Promise<unknown> => {
    if (!Object.hasOwn(OPS, name)) throw new AppError('not_found');
    const before = OPS[name as OpName].method === 'GET';
    const out = await this.platform.run(name as OpName, input as never, { accountId: id });
    if (!before) {
      // Un incident déclaré sépare deux personnes : la carte doit le savoir tout de suite.
      if (name === 'incidents.create')
        for (const pair of await this.platform.work(null, (ctx) => apartFrom(ctx, id))) this.world?.apart.add(pair);
      const p = this.world?.people.get(id);
      if (p?.role === 'driver') await this.refresh(id);
      this.onChange();
    }
    return out;
  };
  /** Appel typé, pour le code qui tient la ville. */
  run<N extends OpName>(id: string, name: N, input: Input<N>): Promise<Output<N>> {
    return this.platform.run(name, input, { accountId: id });
  }
  work<R>(work: (ctx: Ctx) => Promise<R>): Promise<R> {
    return this.platform.work(null, work);
  }
  /** Première fois qu'un fait est vu, à l'heure de la ville. */
  private firsts = new Map<string, number>();
  firstSeen(key: string): number {
    if (!this.firsts.has(key)) this.firsts.set(key, this.now());
    return this.firsts.get(key) as number;
  }
  tick = () => this.platform.run('system.tick', {}, { system: true });
}

export const blankDriver = (id: string, name: string, at: string): Row<'driver'> => ({
  id,
  slug: id,
  displayName: name,
  legalName: `${name} Transport`,
  legalForm: 'micro',
  siren: '732829320',
  vatRegime: 'exempt',
  vtcCard: 'ESSAI',
  registryNumber: 'EVTC-ESSAI',
  address: '10 rue de Bercy, 75012 Paris',
  base: null,
  status: 'verified',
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
  createdAt: at,
});
