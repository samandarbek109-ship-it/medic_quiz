// «So'z yodlash o'yinlari» — o'qituvchi bergan tashqi o'yinlar bitta nafis bo'limda.
// Zamonaviy Ta'lim o'yinlari CSP (frame-ancestors) bilan iframe'ni bloklaydi —
// shuning uchun Telegram'ning ichki brauzerida (openLink) ochiladi, tashqi brauzer shart emas.
import { useState } from 'react';
import { getWebApp, haptic } from '../lib/telegram';
import { fixUrl } from '../lib/api';

type Game = {
  id: string; title: string; desc: string; url: string; tag: string; topic: string; arabic: string; cls: string; embed: boolean;
};

const GAMES: Game[] = [
  {
    id: 'hawk', title: 'Oq lochin parvozi', desc: 'Parvoz va so‘z halqalari — vaqt bilan sinov',
    url: 'https://www.zamonaviytalim.uz/qollanmalar/cefrVocab1/oyin',
    tag: '1-dars', topic: 'Oila', arabic: 'الأُسْرَةُ', cls: 'g-1', embed: false,
  },
  {
    id: 'ice', title: 'Muzdagi qushchalar', desc: 'Tarjima, ko‘plik va bo‘sh gap mashqi',
    url: 'https://www.zamonaviytalim.uz/qollanmalar/cefrVocab1/oyin/2',
    tag: '2-dars', topic: 'Uy', arabic: 'البَيْتُ', cls: 'g-2', embed: false,
  },
  {
    id: 'race', title: 'So‘z poygasi', desc: 'Tezlik bilan so‘z boyligini mustahkamlash',
    url: 'https://www.zamonaviytalim.uz/qollanmalar/cefrVocab1/oyin/3',
    tag: '3-dars', topic: 'Shahar', arabic: 'المَدِينَةُ', cls: 'g-3', embed: false,
  },
  {
    id: 'cat', title: 'Animatsion so‘z o‘yini', desc: 'Rasm va animatsiya orqali yodlash',
    url: 'https://animated-cat-7913fe.netlify.app',
    tag: 'Bonus', topic: 'Lug‘at', arabic: 'الكَلِمَةُ', cls: 'g-4', embed: true,
  },
];

function openIn(url: string) {
  const wa: any = getWebApp();
  try {
    if (wa?.openLink) { wa.openLink(url); return; }
  } catch { /* ignore */ }
  window.open(url, '_blank');
}

export default function Games() {
  const [frame, setFrame] = useState<{ url: string; title: string } | null>(null);

  const play = (g: Game) => {
    haptic('medium');
    const url = fixUrl(g.url);
    // iframe ruxsat etilmagan saytlar — Telegram ichki brauzerida (ilova ichida qoladi)
    if (g.embed) setFrame({ url, title: g.title });
    else openIn(url);
  };

  return (
    <div className="space-y-3">
      <div className="games-hero">
        <span className="games-ic">🎮</span>
        <div className="min-w-0">
          <p className="text-[15.5px] font-semibold text-white leading-tight">So‘z yodlash o‘yinlari</p>
          <p className="text-[11.5px] text-white/85 leading-tight mt-0.5">
            Zamonaviy Ta’lim o‘yinlari · kuniga 5 daqiqa yetarli
          </p>
        </div>
      </div>

      <div className="space-y-2.5">
        {GAMES.map((g) => (
          <button key={g.id} onClick={() => play(g)} className="game-row">
            <span className={`game-tile ${g.cls}`}>{g.arabic}</span>
            <span className="min-w-0 flex-1 text-left">
              <span className="block text-[14.5px] font-semibold leading-tight">{g.title}</span>
              <span className="block text-[11.5px] text-tg-hint leading-tight mt-1">{g.desc}</span>
              <span className="game-meta">
                <span className="game-pill">{g.tag}</span>
                <span className="text-[10.5px] text-tg-hint">{g.topic}</span>
              </span>
            </span>
            <span className="game-play">O‘ynash</span>
          </button>
        ))}
      </div>

      <p className="text-[11px] text-tg-hint text-center px-4 pt-1">
        O‘yinlar Telegram ichida ochiladi — ilovadan chiqmaysiz.
      </p>

      {frame && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex flex-col">
          <div className="flex items-center gap-2 px-3 py-2.5 bg-tg-sec">
            <span className="text-[13px] font-semibold flex-1 truncate">{frame.title}</span>
            <button onClick={() => openIn(frame.url)} className="game-btn-ghost">↗ brauzer</button>
            <button onClick={() => { haptic('light'); setFrame(null); }} className="game-btn-primary">Yopish</button>
          </div>
          <iframe src={frame.url} title={frame.title} className="flex-1 w-full bg-white"
            allow="autoplay; fullscreen; clipboard-write" />
        </div>
      )}
    </div>
  );
}
