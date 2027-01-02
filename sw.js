/* DIVA CAFE service worker — scoped cache and safe upgrades. */
const VERSION = 'v44-download';
const CACHE = 'diva-cafe-' + VERSION;
const CACHE_PREFIX = 'diva-cafe-';
const CORE = [
  './',
  './index.html',
  './manifest.webmanifest',
  './diva-icon-192.png',
  './diva-icon-512.png',
  './diva-maskable-512.png',
  './diva-apple-180.png',
  './diva-fav-32.png',
  './echo-logo.png',
  './story.jpg',
  './account.js',
  './native.js',
  './firebase-config.js',
  './privacy.html'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => Promise.all(CORE.map((u) => cache.add(u).catch(() => null))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE)
            .map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  if (request.url.endsWith('.mp3')) return; // audio needs range requests

  const url = new URL(request.url);
  if (url.pathname.startsWith('/download')) return; // صفحة التحميل برّه كاش اللعبة
  const sameOrigin = url.origin === self.location.origin;
  const isFont = url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).then((response) => {
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(url.pathname.endsWith('/privacy.html') ? './privacy.html' : './index.html', copy));
        }
        return response;
      }).catch(() => caches.match('./index.html'))
    );
    return;
  }

  // الإعدادات من النت الأول، عشان أي تعديل يوصل على طول
  if (sameOrigin && url.pathname.endsWith('/firebase-config.js')) {
    event.respondWith(fetch(request).catch(() => caches.match(request)));
    return;
  }

  if (sameOrigin || isFont) {
    event.respondWith(
      caches.match(request).then((cached) => {
        const network = fetch(request).then((response) => {
          if (response && (response.ok || response.type === 'opaque')) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        }).catch(() => cached);
        return cached || network;
      })
    );
  }
});
