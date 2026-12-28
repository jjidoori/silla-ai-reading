/* 신라의 속삭임 · AI 실전 리딩 — 서비스 워커 (PWA 오프라인 셸)
   · /api/* 는 항상 네트워크 (캐시 금지 — AI 응답은 실시간)
   · 카드 이미지 /cards/* 는 캐시 우선, 정적 파일은 stale-while-revalidate */
const CACHE = 'silla-ai-reading-v2';
const CORE = [
  '/', '/index.html', '/styles.css', '/app.js', '/readings.js', '/modes.js',
  '/manifest.webmanifest', '/icons/icon.svg', '/icons/icon-192.png'
];

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (c) { return c.addAll(CORE); }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (e) {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.indexOf('/api/') === 0) return; // AI API 는 항상 실시간

  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req).then(function (r) {
        const copy = r.clone();
        caches.open(CACHE).then(function (c) { c.put('/index.html', copy); });
        return r;
      }).catch(function () { return caches.match('/index.html'); })
    );
    return;
  }

  if (url.pathname.indexOf('/cards/') === 0) {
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
});
