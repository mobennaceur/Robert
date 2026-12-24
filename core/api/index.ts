import type { Ports } from '../ports.ts';
import type { Row } from '../store/schema.ts';
import { Duplicate, type Store } from '../store/store.ts';
import { AppError, fail } from './errors.ts';
import { Ctx, type Op } from './op.ts';
import { accountOps, tokenHash } from './operations/account.ts';
import { advantageOps } from './operations/advantages.ts';
import { bookingOps } from './operations/booking.ts';
import { driveOps } from './operations/drive.ts';
import { driverOps } from './operations/driver.ts';
import { drivingOps } from './operations/driving.ts';
import { greenOps } from './operations/green.ts';
import { incomeOps } from './operations/income.ts';
import { lifeOps } from './operations/life.ts';
import { opsOps } from './operations/ops.ts';
import { pointsOps } from './operations/points.ts';
import { publicOps } from './operations/public.ts';
import { safeOps } from './operations/safe.ts';

/** Contrat complet de la plateforme. L'application, le serveur et la documentation s'appuient tous sur cette liste. */
export const OPS = {
  ...accountOps,
  ...bookingOps,
  ...publicOps,
  ...driverOps,
  ...drivingOps,
  ...incomeOps,
  ...advantageOps,
  ...greenOps,
  ...safeOps,
  ...driveOps,
  ...lifeOps,
  ...pointsOps,
  ...opsOps,
};
export type OpName = keyof typeof OPS;
/** Opérations ouvertes au lien de la carte : celles des cinq piliers. Les autres gardent leur porte, avec ses propres limites. */
export const onMap = (name: string): name is OpName =>
  Object.hasOwn(OPS, name) && /^(green|safe|drive|life|points|incidents)\./.test(name);
export type Input<N extends OpName> = Parameters<(typeof OPS)[N]['run']>[1];
export type Output<N extends OpName> = Awaited<ReturnType<(typeof OPS)[N]['run']>>;

/** Auteur d'un appel : un jeton de session, un compte déjà identifié (mode autonome) ou le système. */
export type Caller = { token?: string; accountId?: string; system?: boolean };

const RETRIES = 4;

/** Exécute les opérations du contrat sur un magasin de données. Le même code tourne dans le téléphone et sur le serveur. */
export class Platform {
  readonly store: Store;
  readonly ports: Ports;
  constructor(store: Store, ports: Ports) {
    this.store = store;
    this.ports = ports;
  }

  async run<N extends OpName>(name: N, raw: Input<N>, caller: Caller = {}): Promise<Output<N>> {
    const operation = OPS[name] as unknown as Op;
    const input = operation.input.parse(raw ?? {}, '');
    const who = await this.identify(caller);
    this.authorize(operation, who?.account ?? null, caller);
    const read: Store['tx'] = (work) => this.store.tx(work, 'read');
    const mode = operation.mode ?? (operation.method === 'GET' ? 'read' : 'strict');
    const prepared = operation.before
      ? await operation.before({ ports: this.ports, now: this.ports.now(), actor: who?.account ?? null, read }, input)
      : undefined;
    for (let attempt = 1; ; attempt++) {
      try {
        const { result, events } = await this.store.tx(async (tx) => {
          const ctx = new Ctx(tx, this.ports, who?.account ?? null, who?.sessionId ?? null);
          return { result: await operation.run(ctx, input, prepared), events: ctx.events };
        }, mode);
        // Les écrans ne sont prévenus qu'une fois les écritures validées.
        for (const e of events) this.ports.emit(e);
        return result as Output<N>;
      } catch (error) {
        if (error instanceof Duplicate && error.table === 'account') throw new AppError('email_taken');
        // Deux écritures simultanées : la perdante recommence avec les données à jour.
        if (error instanceof Duplicate && attempt < RETRIES) continue;
        throw error;
      }
    }
  }

  /** Travail interne au téléphone (liens, banc d'essai), avec les mêmes garanties qu'une opération du contrat. */
  async work<R>(accountId: string | null, work: (ctx: Ctx) => Promise<R>): Promise<R> {
    const who = accountId ? await this.identify({ accountId }) : null;
    const { result, events } = await this.store.tx(async (tx) => {
      const ctx = new Ctx(tx, this.ports, who?.account ?? null, null);
      return { result: await work(ctx), events: ctx.events };
    });
    for (const e of events) this.ports.emit(e);
    return result;
  }

  private async identify(caller: Caller): Promise<{ account: Row<'account'>; sessionId: string | null } | null> {
    const { token, accountId } = caller;
    if (!token && !accountId) return null;
    return this.store.tx(async (tx) => {
      if (accountId) {
        const account = await tx.get('account', accountId);
        return account?.status === 'active' ? { account, sessionId: null } : null;
      }
      const sessionId = await tokenHash(token as string);
      const session = await tx.get('session', sessionId);
      if (!session || session.expiresAt <= this.ports.now()) return null;
      const account = await tx.get('account', session.accountId);
      return account?.status === 'active' ? { account, sessionId } : null;
    }, 'read');
  }

  private authorize(operation: Op, actor: Row<'account'> | null, caller: Caller) {
    const { role } = operation;
    if (role === 'public') return;
    if (role === 'system') {
      if (!caller.system) fail('forbidden');
      return;
    }
    if (!actor) fail('auth_required');
    if (role !== 'user' && !actor!.roles.includes(role)) fail('forbidden');
  }
}
