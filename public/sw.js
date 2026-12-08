/* CLBT-QC — service worker.
 * Politique : aucune donnée de laboratoire ni réponse authentifiée n'est mise en cache.
 * Seuls les fichiers statiques versionnés (/_next/static, /icons) sont mis en cache ; les navigations
 * passent par le réseau, avec une page hors ligne explicite en cas d'absence de connexion. */
const STATIC_CACHE = 'clbt-qc-static-v1';
const OFFLINE_URL = '/offline.html';

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(STATIC_CACHE).then((c) => c.addAll([OFFLINE_URL, '/icons/icon-192.png'])).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== STATIC_CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // Supabase et API externes : jamais interceptés
  if (url.pathname.startsWith('/_next/static/') || url.pathname.startsWith('/icons/')) {
    event.respondWith(caches.open(STATIC_CACHE).then(async (c) => (await c.match(req)) || fetch(req).then((res) => { if (res.ok) c.put(req, res.clone()); return res; })));
    return;
  }
  if (req.mode === 'navigate') {
    event.respondWith(fetch(req).catch(() => caches.match(OFFLINE_URL)));
  }
});
// Notifications push (prévu : nécessite clés VAPID et abonnement, voir PROJECT_STATUS.md)
self.addEventListener('push', (event) => {
  const d = event.data ? event.data.json() : { title: 'CLBT-QC', body: 'Nouvelle alerte' };
  event.waitUntil(self.registration.showNotification(d.title || 'CLBT-QC', { body: d.body, icon: '/icons/icon-192.png', badge: '/icons/icon-192.png', data: { url: d.url || '/alertes' } }));
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(self.clients.openWindow(event.notification.data?.url || '/alertes'));
});
