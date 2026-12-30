// «So'z yodlash o'yinlari» — tartibli, ikki ustunli kartalar.
// Zamonaviy Ta'lim o'yinlari CSP (frame-ancestors) bilan iframe'ni bloklaydi —
// shuning uchun Telegram'ning ichki brauzerida (openLink) ochiladi: ilovadan chiqmaydi.
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { getWebApp, haptic } from '../lib/telegram';
import { fixUrl, call } from '../lib/api';

type Game = {
  id: string; title: string; desc: string; url: string; tag: string; topic: string; arabic: string; cls: string; embed: boolean;
};

const GROUPS: { key: string; title: string; hint: string; games: Game[] }[] = [
  {
    key: 'zt',
    title: 'Zamonaviy Ta’lim',
    hint: 'Rasmiy o‘quv o‘yinlari · Telegram ichida ochiladi',
    games: [
      { id: 'hawk', title: 'Oq lochin parvozi', desc: 'So‘z halqalari — vaqt bilan sinov', url: 'https://www.zamonaviytalim.uz/qollanmalar/cefrVocab1/oyin', tag: '1-dars', topic: 'Oila', arabic: 'الأُسْرَةُ', cls: 'g-1', embed: false },
      { id: 'ice', title: 'Muzdagi qushchalar', desc: 'Tarjima, ko‘plik va bo‘sh gap', url: 'https://www.zamonaviytalim.uz/qollanmalar/cefrVocab1/oyin/2', tag: '2-dars', topic: 'Uy', arabic: 'البَيْتُ', cls: 'g-2', embed: false },
      { id: 'race', title: 'So‘z poygasi', desc: 'Tezlik bilan lug‘atni mustahkamlash', url: 'https://www.zamonaviytalim.uz/qollanmalar/cefrVocab1/oyin/3', tag: '3-dars', topic: 'Shahar', arabic: 'المَدِينَةُ', cls: 'g-3', embed: false },
    ],
  },
  {
    key: 'bonus',
    title: 'Bonus',
    hint: 'Ilova ichida ochiladi',
    games: [
      { id: 'cat', title: 'Animatsion so‘z o‘yini', desc: 'Rasm va animatsiya orqali yodlash', url: 'https://animated-cat-7913fe.netlify.app', tag: 'Bonus', topic: 'Lug‘at', arabic: 'الكَلِمَةُ', cls: 'g-4', embed: true },
    ],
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
  const nav = useNavigate();
  const [frame, setFrame] = useState<{ url: string; title: string } | null>(null);
  const [earned, setEarned] = useState<Record<string, number>>({});
  const total = GROUPS.reduce((s, g) => s + g.games.length, 0);

  const play = (g: Game) => {
    haptic('medium');
    // har bir o'yindan kuniga bir marta +2 ball (reytingga qo'shiladi)
    call<any>('card_swipe', { cardId: `game:${g.id}` })
      .then((r) => { if (r?.awarded) setEarned((v) => ({ ...v, [g.id]: r.awarded })); })
      .catch(() => { /* jim */ });
    const url = fixUrl(g.url);
    if (g.embed) setFrame({ url, title: g.title });
    else openIn(url);
  };

  return (
    <div className="space-y-3">
      <div className="games-hero">
        <span className="games-ic">🎮</span>
        <div className="min-w-0 flex-1">
          <p className="text-[15.5px] font-semibold text-white leading-tight">So‘z yodlash o‘yinlari</p>
          <p className="text-[11.5px] text-white/85 leading-tight mt-0.5">
            {total} o‘yin · kuniga 5 daqiqa yetarli
          </p>
        </div>
        <button onClick={() => { haptic('light'); nav('/results'); }} className="games-hero-btn">Reyting</button>
      </div>

      {GROUPS.map((grp) => (
        <section key={grp.key} className="space-y-2">
          <div className="flex items-baseline gap-2 px-1">
            <p className="text-[13.5px] font-semibold">{grp.title}</p>
            <span className="text-[11px] text-tg-hint truncate">{grp.hint}</span>
          </div>

          <div className="game-grid">
            {grp.games.map((g) => (
              <button key={g.id} onClick={() => play(g)} className="game-card">
                <span className={`game-card-tile ${g.cls}`}>{g.arabic}</span>
                <span className="game-card-body">
                  <span className="game-card-title">{g.title}</span>
                  <span className="game-card-desc">{g.desc}</span>
                  <span className="game-card-meta">
                    <span className="game-pill">{g.tag}</span>
                    <span className="text-[10.5px] text-tg-hint">{g.topic}</span>
                    {earned[g.id] ? <span className="game-plus">+{earned[g.id]} ball</span> : null}
                  </span>
                </span>
                <span className="game-card-play">▶</span>
              </button>
            ))}
          </div>
        </section>
      ))}

      <p className="text-[11px] text-tg-hint text-center px-4 pt-1">
        Har bir o‘yin uchun kuniga +2 ball — reytingda ko‘rinadi · O‘yinlar Telegram ichida ochiladi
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
