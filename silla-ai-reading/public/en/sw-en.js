/* Whispers of Silla — English edition service worker (/en/sw-en.js, scope /en/)
   · /api/* is always live network (never cached)
   · card art (/cards/*) is cache-first · the app shell under /en/ is network-first with offline fallback
   · The Korean /sw.js is untouched; this worker only controls /en/ */
const CACHE = 'whispers-of-silla-en-v1';
const CORE = [
  '/en/', '/en/index.html', '/en/en.css', '/en/app-en.js', '/en/readings-en.js',
  '/en/manifest.webmanifest', '/en/icons/icon-192.png', '/en/icons/icon-512.png'
];

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (c) {
      return Promise.all(CORE.map(function (u) { return c.add(u).catch(function () { /* ignore individual miss */ }); }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k.indexOf('whispers-of-silla-en-') === 0 && k !== CACHE; }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (e) {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.indexOf('/api/') === 0) return; // AI API and auth stay live

  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req).then(function (r) {
        if (r && r.ok && url.pathname.indexOf('/en') === 0) {
          const copy = r.clone();
          caches.open(CACHE).then(function (c) { c.put('/en/index.html', copy); });
        }
        return r;
      }).catch(function () { return caches.match('/en/index.html'); })
    );
    return;
  }

  if (url.pathname.indexOf('/cards/') === 0 || url.pathname.indexOf('/en/icons/') === 0) {
    e.respondWith(
      caches.match(req).then(function (hit) {
        if (hit) return hit;
        return fetch(req).then(function (r) {
          if (r && r.ok) {
            const copy = r.clone();
            caches.open(CACHE).then(function (c) { c.put(req, copy); });
          }
          return r;
        });
      })
    );
    return;
  }

  if (url.pathname.indexOf('/en/') === 0) {
    e.respondWith(
      caches.match(req).then(function (hit) {
        const network = fetch(req).then(function (r) {
          if (r && r.ok) {
            const copy = r.clone();
            caches.open(CACHE).then(function (c) { c.put(req, copy); });
          }
          return r;
        }).catch(function () { return hit; });
        return hit || network;
      })
    );
  }
});
