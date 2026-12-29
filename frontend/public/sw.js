/* Medic Quiz — service worker
   Tezlik uchun: hashed asset'lar (immutable) keshdan darhol, HTML esa tarmoqdan
   (yangi versiya darhol ko'rinadi). Cache-first faqat /assets/ uchun. */
const VERSION = 'mq-v1';
const ASSET_CACHE = `${VERSION}-assets`;
const HTML_CACHE = `${VERSION}-html`;

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(caches.open(HTML_CACHE));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k)));
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // hashed asset — cache first (o'zgarmaydi)
  if (url.pathname.includes('/assets/')) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(ASSET_CACHE);
        const hit = await cache.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok) cache.put(req, res.clone());
        return res;
      })(),
    );
    return;
  }

  // sahifa (HTML) — network first, oflayn bo'lsa kesh
  if (req.mode === 'navigate' || url.pathname.endsWith('/') || url.pathname.endsWith('.html')) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(HTML_CACHE);
        try {
          const res = await fetch(req);
          if (res.ok) cache.put(req, res.clone());
          return res;
        } catch {
          const hit = await cache.match(req);
          if (hit) return hit;
          return new Response('Oflayn — internetni tekshiring', { status: 503, headers: { 'Content-Type': 'text/plain' } });
        }
      })(),
    );
  }
});
