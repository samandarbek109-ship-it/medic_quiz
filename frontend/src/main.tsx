import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';
import { applyLook } from './lib/look';

// tanlangan ko'rinish (uslub · fon · o'lcham) — birinchi render'dan oldin
applyLook();

// Tanani bo'yash: birinchi render'gacha fon miltillamasin
document.getElementById('boot')?.remove();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);

// Service worker: takroriy ochilishda asset'lar keshdan — deyarli bir zumda.
// HTML keshlanmaydi (sw.js ga qarang) — shuning uchun yangi versiya darhol keladi.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  const base = import.meta.env.BASE_URL || '/';
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${base}sw.js`, { scope: base }).catch(() => {});
  });

  // yangi SW ishga tushganda sahifani BIR MARTA yangilaymiz (loop bo'lmasin)
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloaded) return;
    reloaded = true;
    if (sessionStorage.getItem('mq-sw-reloaded') === '1') return;
    try { sessionStorage.setItem('mq-sw-reloaded', '1'); } catch { /* ignore */ }
    // foydalanuvchi yozayotgan bo'lishi mumkin — keyingi safar ochilishida o'zi yangilanadi
    if (document.visibilityState === 'visible' && (window as any).Telegram?.WebApp) {
      // Mini App ichida majburiy reload qilmaymiz (chat holati yo'qolmasin)
      return;
    }
    location.reload();
  });
}

// past quvvatli qurilmalarda og'ir effektlarni o'chirish (qotishga qarshi)
try {
  const cores = navigator.hardwareConcurrency ?? 8;
  const mem = (navigator as any).deviceMemory ?? 8;
  if (cores <= 4 || mem <= 4) document.documentElement.dataset.low = '1';
} catch { /* ignore */ }
