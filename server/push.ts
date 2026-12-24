import { sendNotification } from 'web-push';
import type { AppEvent } from '../core/ports.ts';
import type { Store } from '../core/store/store.ts';
import type { Config } from './config.ts';
import type { Log } from './log.ts';

/** Notifications système par le protocole ouvert Web Push : Apple, Google et Mozilla les relaient sans compte ni abonnement. */
export function makePush(store: Store, config: Config, log: Log, send: typeof sendNotification = sendNotification) {
  if (!config.push) return { deliver: async (_e: AppEvent) => 0 };
  const { publicKey, privateKey, contact } = config.push;
  const vapidDetails = { subject: contact.includes(':') ? contact : `mailto:${contact}`, publicKey, privateKey };
  return {
    async deliver(event: AppEvent): Promise<number> {
      if (!event.notice) return 0;
      const devices = await store.tx((tx) => tx.find('push', { accountId: event.accountId }), 'read');
      // Une course prise sur la carte se suit sur la carte, qui est la page d'accueil.
      const live = event.kind.startsWith('live_');
      const hash =
        event.kind === 'proposal' ? '#/demandes' : live ? '#/' : event.rideId ? `#/ouvrir/${event.rideId}` : '#/notifications';
      const body = JSON.stringify({ ...event.notice, hash });
      let sent = 0;
      await Promise.all(
        devices.map(async (d) => {
          try {
            await send({ endpoint: d.endpoint, keys: d.keys }, body, { vapidDetails, TTL: 3_600, urgency: 'high' });
            sent++;
          } catch (error) {
            const status = (error as { statusCode?: number }).statusCode;
            // L'appareil a retiré l'autorisation ou désinstallé l'application : l'inscription est oubliée.
            if (status === 404 || status === 410) await store.tx((tx) => tx.remove('push', d.id), 'light');
            else log('warn', 'notification non remise', { status, kind: event.kind });
          }
        }),
      );
      return sent;
    },
  };
}
