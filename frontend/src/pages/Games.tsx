// «So'z yodlash o'yinlari» — tashqi lug'at o'yinlari bitta chiroyli bo'limda.
// Havolalar o'qituvchi bergan saytlar; ilova ichida ham ochiladi (iframe),
// ochilmasa — «brauzerda» tugmasi bilan.
import { useState } from 'react';
import { getWebApp, haptic, popup } from '../lib/telegram';
import { fixUrl } from '../lib/api';

type Game = {
  id: string; title: string; desc: string; url: string; tag: string; cls: string; icon: string;
};

const GAMES: Game[] = [
  {
    id: 'cat',
    title: 'So‘z o‘yini — animatsiya',
    desc: 'Rasm va animatsiya bilan so‘zlarni yodlash',
    url: 'https://animated-cat-7913fe.netlify.app',
    tag: 'Animatsion',
    cls: 'g-cat',
    icon: 'M4 5h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H9l-5 4V7a2 2 0 0 1 2-2z',
  },
  {
    id: 'cefr1',
    title: 'CEFR Vocabulary 1',
    desc: 'Birinchi daraja — so‘z boyligi o‘yini',
    url: 'https://www.zamonaviytalim.uz/qollanmalar/cefrVocab1/oyin',
    tag: 'A1–A2',
    cls: 'g-cefr',
    icon: 'M12 3 3 8l9 5 9-5-9-5zM3 14l9 5 9-5',
  },
  {
    id: 'cefr3',
    title: 'CEFR Vocabulary 1 · 3',
    desc: 'Uchinchi bosqich — tezlashtirilgan mashq',
    url: 'https://www.zamonaviytalim.uz/qollanmalar/cefrVocab1/oyin/3',
    tag: 'A2',
    cls: 'g-cefr2',
    icon: 'M12 3 3 8l9 5 9-5-9-5zM3 14l9 5 9-5M3 18l9 4 9-4',
  },
];

function openLink(url: string) {
  const wa: any = getWebApp();
  try {
    if (wa?.openLink) { wa.openLink(url); return; }
  } catch { /* ignore */ }
  window.open(url, '_blank');
}

export default function Games() {
  const [frame, setFrame] = useState<{ url: string; title: string } | null>(null);

  return (
    <div className="space-y-3">
      <div className="games-hero">
        <span className="games-ic">🎮</span>
        <div className="min-w-0">
          <p className="text-[15px] font-semibold text-white leading-tight">So‘z yodlash o‘yinlari</p>
          <p className="text-[11.5px] text-white/80 leading-tight">O‘yin orqali lug‘atni mustahkamlang — kuniga 5 daqiqa yetarli</p>
        </div>
      </div>

      {GAMES.map((g) => (
        <div key={g.id} className="game-card">
          <span className={`game-tile ${g.cls}`}>
            <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor"
              strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={g.icon} /></svg>
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[14px] font-semibold leading-tight">{g.title}</p>
            <p className="text-[11.5px] text-tg-hint leading-tight mt-0.5">{g.desc}</p>
            <span className="chip mt-1.5 text-[10.5px] bg-tg-surface text-tg-hint">{g.tag}</span>
          </div>
          <div className="flex flex-col gap-1.5">
            <button onClick={() => { haptic('medium'); setFrame({ url: fixUrl(g.url), title: g.title }); }}
              className="game-btn-primary">Ochish</button>
            <button onClick={() => { haptic('light'); openLink(fixUrl(g.url)); }}
              className="game-btn-ghost">↗ brauzer</button>
          </div>
        </div>
      ))}

      <p className="text-[11px] text-tg-hint px-1">
        O‘yin ochilmasa «brauzer» tugmasini bosing — Telegram brauzerida ochiladi.
      </p>

      {frame && (
        <div className="fixed inset-0 z-50 bg-black flex flex-col">
          <div className="flex items-center gap-2 px-3 py-2 bg-black/85">
            <p className="flex-1 min-w-0 truncate text-[13.5px] font-medium text-white">{frame.title}</p>
            <button onClick={() => openLink(frame.url)} className="chip bg-white/15 text-white text-[11.5px]">↗ brauzerda</button>
            <button onClick={() => setFrame(null)} className="w-9 h-9 rounded-full bg-white/15 text-white grid place-items-center"
              aria-label="yopish">✕</button>
          </div>
          <iframe
            title={frame.title}
            src={frame.url}
            allow="fullscreen; autoplay; clipboard-write"
            className="flex-1 w-full border-0 bg-white"
            onError={() => popup('Bu sayt ilova ichida ochilmadi — brauzerdan foydalaning')}
          />
        </div>
      )}
    </div>
  );
}
