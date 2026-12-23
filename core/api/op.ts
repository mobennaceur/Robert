import type { AppEvent, Ports } from '../ports.ts';
import type { Row } from '../store/schema.ts';
import type { Mode, Store, Tx } from '../store/store.ts';
import { fail } from './errors.ts';
import type { Infer, Schema } from './schema.ts';

export type Role = 'public' | 'user' | 'client' | 'driver' | 'operator' | 'system';
export type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/** Contexte d'une opération : une transaction, une heure unique et l'auteur de la demande. */
export class Ctx {
  readonly events: AppEvent[] = [];
  readonly tx: Tx;
  readonly ports: Ports;
  readonly now: string;
  readonly actor: Row<'account'> | null;
  readonly sessionId: string | null;
  constructor(tx: Tx, ports: Ports, actor: Row<'account'> | null, sessionId: string | null) {
    this.tx = tx;
    this.ports = ports;
    this.now = ports.now();
    this.actor = actor;
    this.sessionId = sessionId;
  }
  get me(): Row<'account'> {
    return this.actor ?? fail('auth_required');
  }
  id() {
    return this.ports.id();
  }
}

/** Avant la transaction : appels extérieurs, avec au besoin une courte lecture en base. */
export type Outside = { ports: Ports; now: string; actor: Row<'account'> | null; read: Store['tx'] };

export type Op<I = any, O = any, P = any> = {
  method: Method;
  path: string;
  role: Role;
  tag: string;
  summary: string;
  input: Schema<I>;
  /** Isolation de la transaction. Par défaut : `read` pour une lecture, `strict` pour une écriture. */
  mode?: Mode;
  /** Appels extérieurs (adresses, itinéraires), faits avant d'ouvrir la transaction. */
  before?: (outside: Outside, input: I) => Promise<P>;
  run: (ctx: Ctx, input: I, prepared: P) => Promise<O>;
};

export const op = <S extends Schema<any>, O, P = undefined>(o: {
  method: Method;
  path: string;
  role: Role;
  tag: string;
  summary: string;
  mode?: Mode;
  input: S;
  before?: (outside: Outside, input: Infer<S>) => Promise<P>;
  run: (ctx: Ctx, input: Infer<S>, prepared: P) => Promise<O>;
}): Op<Infer<S>, O, P> => o as any;
