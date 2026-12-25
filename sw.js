// Keeps the app working offline and shows notifications.
const CACHE = 'daybook-1', SHELL = ['./', 'index.html', 'style.css', 'config.js', 'js/app.js', 'js/core.js', 'js/store.js', 'vendor/supabase.js', 'fonts/schibsted-grotesk-latin-wght-normal.woff2', 'manifest.webmanifest', 'icons/180.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== CACHE).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok && !u.search) { const c = r.clone(); e.waitUntil(caches.open(CACHE).then(x => x.put(e.request, c))); } return r; })
    .catch(async () => await caches.match(e.request, { ignoreSearch: true }) || (e.request.mode === 'navigate' ? caches.match('index.html') : Response.error())));
});
self.addEventListener('push', e => {
  let n = {}; try { n = e.data.json().notification || {}; } catch {}
  e.waitUntil(self.registration.showNotification(n.title || 'Reminder', { body: n.body || '', tag: n.tag, icon: 'icons/192.png', data: { url: n.navigate } }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close(); const url = e.notification.data?.url || './';
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(w => { if (w[0]) { w[0].postMessage({ open: url.split('#')[1] || '' }); return w[0].focus(); } return self.clients.openWindow(url); }));
});
