/* Medic Quiz — service worker (mq-v2)
 * Muhim: HTML KESHLANMAYDI. Aks holda yangi deploy'dan keyin eski index.html
 * o'chirilgan (hash'i o'zgargan) JS faylni so'rab, oq ekran / "qotish" bo'ladi.
 * Faqat hash'li /assets/ fayllar keshlanadi — ular hech qachon o'zgarmaydi. */
const VERSION = 'mq-v2';
const ASSET_CACHE = `${VERSION}-assets`;

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(caches.open(ASSET_CACHE));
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

  // hash'li asset — cache first (nom o'zgarmasa, mazmun ham o'zgarmaydi)
  if (url.pathname.includes('/assets/')) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(ASSET_CACHE);
        const hit = await cache.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok && res.type === 'basic') cache.put(req, res.clone()).catch(() => {});
        return res;
      })(),
    );
    return;
  }

  // sahifa va qolgan hamma narsa — faqat tarmoqdan (har doim yangi versiya)
  if (req.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          // HTTP keshni chetlab o'tamiz — eski index.html yangi asset'larni
          // so'rab 404 bo'lishi (oq ekran) shu sababdan bo'lgan
          return await fetch(req, { cache: 'no-store' });
        } catch {
          return new Response(
            '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
              '<body style="background:#17212b;color:#e9edf1;font:15px -apple-system,Roboto,sans-serif;display:grid;place-items:center;height:100vh;margin:0;text-align:center">' +
              '<div><p style="font-size:40px;margin:0 0 12px">🩺</p><p>Internet yo\u2018q</p>' +
              '<button onclick="location.reload()" style="margin-top:14px;padding:10px 18px;border:0;border-radius:10px;background:#3390ec;color:#fff;font-size:15px">Qayta yuklash</button></div></body>',
            { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } },
          );
        }
      })(),
    );
  }
});
