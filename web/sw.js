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
self.addEventListener('activate', (e) =>
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('robert-') && k !== KEY).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
      // L'ancienne version répondait à toutes les adresses par la page d'accueil : les autres pages sont rouvertes à leur place.
      .then(() => self.clients.matchAll({ type: 'window' }))
      .then((list) =>
        Promise.all(
          list.filter((c) => !home(new URL(c.url)) && !own(new URL(c.url))).map((c) => c.navigate(c.url).catch(() => undefined)),
        ),
      ),
  ),
);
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
