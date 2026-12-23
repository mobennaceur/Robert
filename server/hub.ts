import type { ServerResponse } from 'node:http';
import type { AppEvent } from '../core/ports.ts';

type Listener = { response: ServerResponse; rideId: string | null };
const PER_ACCOUNT = 6;

/** Écrans ouverts, par compte. Chaque changement validé leur envoie un signal court ; ils relisent ensuite ce qu'ils affichent. */
export class Hub {
  private open = new Map<string, Set<Listener>>();

  join(accountId: string, response: ServerResponse, rideId: string | null) {
    const set = this.open.get(accountId) ?? new Set();
    if (set.size >= PER_ACCOUNT) {
      const [oldest] = set;
      oldest.response.end();
      set.delete(oldest);
    }
    const listener = { response, rideId };
    set.add(listener);
    this.open.set(accountId, set);
    response.on('close', () => {
      set.delete(listener);
      if (!set.size && this.open.get(accountId) === set) this.open.delete(accountId);
    });
  }

  publish(event: AppEvent) {
    const line = `data: ${JSON.stringify(event)}\n\n`;
    for (const l of this.open.get(event.accountId) ?? []) if (!l.rideId || l.rideId === event.rideId) l.response.write(line);
  }

  /** Commentaire périodique : il garde la connexion ouverte à travers les proxys. */
  beat() {
    for (const set of this.open.values()) for (const l of set) l.response.write(': actif\n\n');
  }
  close() {
    for (const set of this.open.values()) for (const l of set) l.response.end();
    this.open.clear();
  }
  get size() {
    let n = 0;
    for (const set of this.open.values()) n += set.size;
    return n;
  }
}
