// Network first, so updates show up at once; the saved copy is used when offline.
const PREFIX = 'bevy-';
const CACHE = PREFIX + 'v5';
const FILES = ['./', 'index.html', 'css/style.css', 'js/app.js', 'js/logic.js', 'js/sync.js', 'privacy.html', 'manifest.webmanifest', 'icons/bevy-wordmark.svg', 'icons/icon-192.png', 'icons/icon-512.png'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(
  // Other sites on the same github.io address share this storage; only clear our own.
  caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || !url.href.startsWith(self.registration.scope)) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const res = await fetch(e.request.url, { cache: 'no-cache' });
      if (res.ok) cache.put(url.origin + url.pathname, res.clone());
      return res;
    } catch (err) {
      const hit = await cache.match(url.origin + url.pathname) || (e.request.mode === 'navigate' && await cache.match('index.html'));
      if (hit) return hit;
      throw err;
    }
  })());
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const { id, key } = e.notification.data || {};
  const act = e.action; // 'done', 'snooze' or '' for a tap on the message itself
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then((cs) => {
    const own = cs.find((c) => c.url.startsWith(self.registration.scope));
    if (own) {
      if (act && id) { own.postMessage({ act, id, key }); return undefined; }
      return own.focus();
    }
    return self.clients.openWindow(act && id ? `./?act=${act}&id=${encodeURIComponent(id)}&key=${encodeURIComponent(key)}` : './');
  }));
});
