import { noticesAllowed } from './native.ts';
import { call, server, token } from './session.ts';

const bytes = (key: string) => Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

/** Inscrit ce téléphone aux notifications du serveur, une fois l'autorisation donnée. Sans clé côté serveur, rien n'est demandé. */
export async function subscribePush(): Promise<boolean> {
  if (!server.value || !('PushManager' in window)) return false;
  const { key } = await (await fetch(`${server.value}/v1/push/key`)).json();
  if (!key) return false;
  const worker = await navigator.serviceWorker.ready;
  const s =
    (await worker.pushManager.getSubscription()) ??
    (await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) }));
  const { endpoint, keys } = s.toJSON();
  if (!endpoint || !keys) return false;
  await call('push.save', { endpoint, p256dh: keys.p256dh, auth: keys.auth });
  return true;
}

/** À la déconnexion : ce téléphone n'affiche plus rien pour ce compte. */
export async function dropPush(): Promise<string | undefined> {
  const worker = await navigator.serviceWorker?.getRegistration();
  const s = await worker?.pushManager?.getSubscription();
  await s?.unsubscribe();
  return s?.endpoint;
}

/** À l'ouverture de l'application : une autorisation déjà donnée suffit, l'inscription est simplement rafraîchie. */
export function renewPush() {
  if (token.value && noticesAllowed()) subscribePush().catch(() => undefined);
}
