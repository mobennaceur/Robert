/* Garde l'application dans le téléphone pour l'ouvrir sans réseau. Les données ne sont pas ici : elles vivent dans la base du téléphone. */
const KEY = '__KEY__';
const FILES = __FILES__;

/** Pages livrées avec l'application, ouvertes sans réseau. Les autres adresses passent par le réseau. */
const own = (url) => url.pathname.endsWith('/activite.html');
const home = (url) => url.pathname === new URL('./', self.registration.scope).pathname || url.pathname.endsWith('/index.html');

self.addEventListener('install', (e) =>
  e.waitUntil(
    caches
      .open(KEY)
      .then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  ),
);
/**
 * Une page déjà ouverte montre encore l'ancienne version. Les pages récentes choisissent leur moment, hors d'une course ou d'une saisie.
 * Les plus anciennes ne connaissent pas la question : sans réponse, elles sont rouvertes.
 */
const renew = (client) =>
  new Promise((done) => {
    const line = new MessageChannel();
    const late = setTimeout(() => {
      const url = new URL(client.url);
      // Rouvrir la même adresse avec un # ne ferait que défiler : une adresse différente recharge vraiment la page.
      url.search = '?neuf';
      client.navigate?.(url.href).catch(() => undefined);
      done();
    }, 1_200);
    line.port1.onmessage = () => {
      clearTimeout(late);
      done();
    };
    client.postMessage({ renew: true }, [line.port2]);
  });
const settle = async () => {
  const old = (await caches.keys()).filter((k) => k.startsWith('robert-') && k !== KEY);
  await Promise.all(old.map((k) => caches.delete(k)));
  await self.clients.claim();
  // À la première installation, la page affichée est déjà la bonne.
  if (old.length) await Promise.all((await self.clients.matchAll({ type: 'window' })).map(renew));
};
self.addEventListener('activate', (e) => e.waitUntil(settle()));
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.includes('/v1/')) return;
  if (e.request.mode === 'navigate' && !home(url) && !own(url)) return;
  const wanted = e.request.mode !== 'navigate' ? e.request : own(url) ? 'activite.html' : './';
  e.respondWith(caches.match(wanted, { ignoreSearch: true, cacheName: KEY }).then((hit) => hit || fetch(e.request)));
});

self.addEventListener('push', (e) => {
  const data = e.data?.json() ?? {};
  e.waitUntil(
    self.registration.showNotification(data.title || '__NAME__', {
      body: data.body,
      icon: 'icons/icon-192.png',
      data: { hash: data.hash },
    }),
  );
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const hash = e.notification.data?.hash || '#/';
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      const open = list[0];
      if (!open) return self.clients.openWindow(`./${hash}`);
      open.postMessage({ hash });
      return open.focus();
    }),
  );
});
