/* Medic Quiz→Arab tili — service worker (mq-v3)
 * 1) HTML KESHLANMAYDI — har doim tarmoqdan (yangi versiya darhol keladi).
 * 2) /assets/ fayllari barqaror nomli (app.js, StudentChat.js ...) — hech qachon
 *    404 bo'lmaydi. Tarmoq birinchi (no-cache = 304 bilan tez), tarmoq yo'q
 *    bo'lsa keshdan. Shunday qilib deploy'dan keyin ham har doim YANGI versiya. */
const VERSION = 'mq-v17';
const CACHE = `${VERSION}-assets`;

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(caches.open(CACHE));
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

self.addEventListener('message', (event) => {
  if (event.data === 'clear') {
    event.waitUntil(caches.keys().then((ks) => Promise.all(ks.map((k) => caches.delete(k)))));
  }
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // asset: tarmoq birinchi (no-cache → 304 bilan tez), oflayn bo'lsa keshdan
  if (url.pathname.includes('/assets/')) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE);
        try {
          const res = await fetch(req, { cache: 'no-cache' });
          if (res && res.ok && res.type === 'basic') cache.put(req, res.clone()).catch(() => {});
          return res;
        } catch {
          const hit = await cache.match(req);
          return hit || new Response('', { status: 504 });
        }
      })(),
    );
    return;
  }

  // sahifa — faqat tarmoqdan
  if (req.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          return await fetch(req, { cache: 'no-store' });
        } catch {
          return new Response(
            '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
              '<body style="background:#17212b;color:#e9edf1;font:15px -apple-system,Roboto,sans-serif;display:grid;place-items:center;height:100vh;margin:0;text-align:center">' +
              '<div><p style="font-size:40px;margin:0 0 12px">📖</p><p>Internet yo\u2018q</p>' +
              '<button onclick="location.reload()" style="margin-top:14px;padding:10px 18px;border:0;border-radius:10px;background:#3390ec;color:#fff;font-size:15px">Qayta yuklash</button></div></body>',
            { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } },
          );
        }
      })(),
    );
  }
});
