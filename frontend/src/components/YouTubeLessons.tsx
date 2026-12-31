import { useEffect, useMemo, useState } from 'react';
import { call, youtubeFeed, type YtVideo } from '../lib/api';
import { Spinner } from '../hooks/useApi';
import { haptic, notifyHaptic, popup } from '../lib/telegram';

type Group = { key: string; label: string; short: string; videos: YtVideo[] };

const CACHE_KEY = 'mq_yt_v1';

/** sarlavhadan kitob/dars raqamini ajratish (server bermasa ham) */
function meta(title: string) {
  const t = title.toLowerCase();
  const n = (re: RegExp) => (t.match(re) ? Number(t.match(re)![1]) : null);
  return {
    book: n(/(\d{1,2})\s*[-–]?\s*(?:kitob|китоб)/),
    lesson: n(/(\d{1,3})\s*[-–]?\s*(?:dars|дарс)/),
    page: n(/(\d{1,3})\s*[-–]?\s*(?:sahifa|саҳифа)/),
  };
}

/** sarlavhadagi xom belgilarni tozalash (\" · \n · &quot; va h.k.) */
const cleanTitle = (t: string) => String(t ?? '')
  .replace(/\\n/g, ' ')
  .replace(/\\"/g, '"')
  .replace(/&nbsp;/g, ' ')
  .replace(/&quot;/g, '"')
  .replace(/&#39;|&apos;/g, "'")
  .replace(/&lt;/g, '<')
  .replace(/&gt;/g, '>')
  .replace(/&amp;/g, '&')
  .replace(/\s+/g, ' ')
  .trim();

const titlePart = (t: string) => cleanTitle(t).split('|')[0].split(' Arab tili')[0].split(' Мадина')[0].trim();

/** darslarni kitoblar bo'yicha guruhlash: 1-kitob, 2-kitob, Grammatika */
function group(videos: YtVideo[]): Group[] {
  const g: Group[] = [];
  const full = videos.map((v) => {
    const m = meta(v.title);
    return { ...v, book: v.book ?? m.book, lesson: v.lesson ?? m.lesson, page: v.page ?? m.page };
  });
  const books = [...new Set(full.map((v) => v.book).filter((b): b is number => typeof b === 'number'))].sort((a, b) => a - b);
  for (const b of books) {
    g.push({
      key: `b${b}`,
      label: `${b}-kitob`,
      short: `${b}-kitob`,
      videos: full.filter((v) => v.book === b).sort((x, y) => (x.lesson ?? 999) - (y.lesson ?? 999) || (x.page ?? 999) - (y.page ?? 999)),
    });
  }
  const other = full
    .filter((v) => typeof v.book !== 'number')
    .sort((x, y) => (x.lesson ?? 999) - (y.lesson ?? 999));
  if (other.length) g.push({ key: 'gram', label: 'Grammatika', short: 'Grammatika', videos: other });
  return g;
}

/**
 * Ustozning YouTube kanali darslari — darslar ro'yxatida.
 * 1-kitob 1-darsdan boshlab tartib bilan; kitoblar bo'yicha bo'limlarga ajratilgan.
 */
export default function YouTubeLessons({ staff = false, renderLesson }: {
  staff?: boolean;
  renderLesson?: (lessonNo: number, bookNo?: number) => React.ReactNode;
}) {
  const cached = useMemo<{ videos: YtVideo[]; channel: any } | null>(() => {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      const p = JSON.parse(raw);
      if (!p?.videos?.length) return null;
      return p;
    } catch { return null; }
  }, []);
  const [videos, setVideos] = useState<YtVideo[]>(cached?.videos ?? []);
  const [channel, setChannel] = useState<any>(cached?.channel ?? null);
  const [loading, setLoading] = useState(!cached);
  const [err, setErr] = useState<string | null>(null);
  const [book, setBook] = useState<string>('b1');
  const [q, setQ] = useState('');
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [openChannel, setOpenChannel] = useState(false);
  // ilova ichidagi pleyer (YouTube'ga chiqib ketmaydi)
  const [player, setPlayer] = useState<YtVideo | null>(null);

  async function load(force = false) {
    setLoading(true); setErr(null);
    try {
      const r = await youtubeFeed(force);
      setVideos(r.videos);
      setChannel(r.channel ?? channel);
      if (r.error && !r.videos.length) setErr(r.error);
      try { localStorage.setItem(CACHE_KEY, JSON.stringify({ videos: r.videos, channel: r.channel })); } catch { /* ignore */ }
    } catch (e: any) {
      if (!videos.length) setErr(e.message ?? 'YouTube ro‘yxati yuklanmadi');
    } finally { setLoading(false); }
  }
  useEffect(() => { load(); }, []);

  /* Ustoz yangi video yuklasa — ochiq turgan sahifa ham 5 daqiqada yangilanadi
     (server keshidan yengil tekshiruv; og'ir qayta qidiruv faqat ↻ tugmasida) */
  useEffect(() => {
    const t = setInterval(() => {
      youtubeFeed(false)
        .then((r) => {
          if (r.videos?.length) {
            setVideos(r.videos);
            setChannel(r.channel ?? null);
            try { localStorage.setItem(CACHE_KEY, JSON.stringify({ videos: r.videos, channel: r.channel })); } catch { /* ignore */ }
          }
        })
        .catch(() => { /* tarmoq xatosi — ro'yxat eski holatda qoladi */ });
    }, 5 * 60 * 1000);
    return () => clearInterval(t);
  }, []);

  async function refresh() {
    setBusy(true);
    try {
      await load(true);
      notifyHaptic('success');
      popup('Darslar yangilandi ✅');
    } catch {
      notifyHaptic('error');
      popup('Yangilab bo‘lmadi — birozdan keyin ↻ ni bosing');
    } finally { setBusy(false); }
  }

  const groups = useMemo(() => group(videos), [videos]);
  const activeKey = groups.some((g) => g.key === book) ? book : groups[0]?.key ?? 'b1';
  const active = groups.find((g) => g.key === activeKey);

  const list = useMemo(() => {
    const base = active?.videos ?? [];
    if (!q.trim()) return base;
    const s = q.trim().toLowerCase();
    return base.filter((v) => v.title.toLowerCase().includes(s) || String(v.lesson ?? '').includes(s));
  }, [active, q]);

  const totalLabel = useMemo(() => {
    const done = groups.reduce((a, g) => a + g.videos.length, 0);
    return done;
  }, [groups]);

  async function saveChannel() {
    if (!input.trim()) return popup('Kanal havolasi yoki @handle kiriting');
    setBusy(true);
    try {
      await call('youtube_set', { input: input.trim() });
      notifyHaptic('success');
      popup('Kanal ulandi ✅');
      setOpenChannel(false);
      await youtubeFeed(true);
      await load();
    } catch (e: any) { notifyHaptic('error'); popup(e.message); }
    finally { setBusy(false); }
  }

  if (loading && !videos.length) return <div className="card p-4"><Spinner label="Ustoz darslari yuklanmoqda…" /></div>;
  if (!videos.length) {
    if (!staff) return null;
    return (
      <div className="card p-4 space-y-2">
        <p className="text-[15px] font-semibold">▶️ Ustoz darslari (YouTube)</p>
        <p className="text-[12px] text-tg-hint">
          Kanal havolasini qo‘ying (masalan <code>@kanal_nomi</code> yoki <code>https://youtube.com/@kanal</code>).
        </p>
        <div className="flex gap-2">
          <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="@kanal yoki havola" className="tg-input flex-1 text-[13px]" />
          <button onClick={saveChannel} disabled={busy} className="btn-primary px-3 text-[13px] disabled:opacity-50">{busy ? '⏳' : 'Ulash'}</button>
        </div>
        {err && <p className="text-[12px] text-bad">⚠️ {err}</p>}
      </div>
    );
  }

  return (
    <div className="yt-card">
      <div className="yt-head">
        <div className="yt-head-l">
          <span className="yt-logo" aria-hidden>▶</span>
          <div className="min-w-0">
            <p className="yt-title">Ustoz darslari</p>
            <p className="yt-sub">
              {channel?.title ? `${channel.title} · ` : ''}
              {totalLabel} ta video
            </p>
          </div>
        </div>
        <button className="yt-more" onClick={() => { void refresh(); }} disabled={busy}
          aria-label="darslarni yangilash" title="YouTube’dan yangilab tekshirish">
          {busy ? '…' : '↻'}
        </button>
        {staff && (
          <button className="yt-more" onClick={() => { setOpenChannel((v) => !v); haptic('light'); }} aria-label="kanal">
            ⚙︎
          </button>
        )}
      </div>

      {openChannel && staff && (
        <div className="flex gap-2 px-3 pb-2">
          <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="kanalni o'zgartirish (@handle)"
            className="tg-input flex-1 text-[12px]" />
          <button onClick={saveChannel} disabled={busy} className="btn-ghost px-3 text-[12px] disabled:opacity-50">
            {busy ? '⏳' : 'Saqlash'}
          </button>
        </div>
      )}

      <div className="yt-tabs no-scrollbar">
        {groups.map((g) => (
          <button key={g.key} onClick={() => { setBook(g.key); haptic('light'); }}
            className={`yt-tab ${g.key === activeKey ? 'on' : ''}`}>
            {g.label}
            <span className="yt-tab-n">{g.videos.length}</span>
          </button>
        ))}
      </div>

      <div className="px-3 pb-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="dars raqami yoki nomi bo‘yicha qidirish"
          className="tg-input w-full text-[12.5px]" />
      </div>

      {active && active.videos.length > 0 && (
        <div className="yt-list">
          {list.map((v, i) => (
            <button key={v.id} type="button" onClick={() => { setPlayer(v); haptic('light'); }} className="yt-row">
              <span className="yt-num">{v.lesson ?? i + 1}</span>
              <span className="min-w-0 flex-1">
                <span className="yt-row-t">{titlePart(v.title)}</span>
                <span className="yt-row-s">
                  {v.lesson ? `${v.lesson}-dars` : 'dars'}
                  {v.page ? ` · ${v.page}-sahifa` : ''}
                  {v.title.includes('davomi') ? ' · davomi' : ''}
                </span>
              </span>
              <span className="yt-play" aria-hidden>▶</span>
            </button>
          ))}
          {list.length === 0 && <p className="px-3 py-3 text-[12.5px] text-tg-hint">Hech narsa topilmadi</p>}
        </div>
      )}

      {err && <p className="px-3 pb-2 text-[12px] text-bad">⚠️ {err}</p>}

      {player && (
        <div className="yt-player-wrap" onClick={() => setPlayer(null)}>
          <div className="yt-player" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-2 px-3 py-2">
              <span className="flex-1 truncate text-[12.5px] font-semibold">{titlePart(player.title)}</span>
              <button onClick={() => setPlayer(null)} className="yt-close" aria-label="yopish">✕</button>
            </div>
            <div className="relative w-full bg-black" style={{ aspectRatio: '16 / 9' }}>
              <iframe
                src={`https://www.youtube-nocookie.com/embed/${ytId(player.url)}?autoplay=1&playsinline=1&rel=0&modestbranding=1`}
                title={player.title}
                className="absolute inset-0 w-full h-full"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                allowFullScreen
              />
            </div>
            <div className="yt-lesson-body">
              {renderLesson
                ? renderLesson(Number(player.lesson ?? 0), player.book ?? undefined)
                : <p className="text-[12px] text-tg-hint px-3 py-2">Bu video uchun dars materiallari topilmadi.</p>}
            </div>
          </div>
        </div>
      )}

      <a className="yt-all" href={channel?.channelId ? `https://www.youtube.com/channel/${channel.channelId}/videos` : 'https://www.youtube.com'}
        target="_blank" rel="noreferrer">
        YouTube kanalini ochish ↗
      </a>
    </div>
  );
}

/** YouTube havolasidan video ID */
function ytId(url?: string | null): string {
  const m = String(url ?? '').match(/(?:youtu\.be\/|v=|embed\/|shorts\/)([A-Za-z0-9_-]{11})/);
  return m ? m[1] : '';
}
