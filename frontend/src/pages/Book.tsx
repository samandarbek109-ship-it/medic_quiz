import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { bookPages, peekBook, pageForLesson, speak, ttsSupported, type BookPage } from '../lib/book';
import { haptic } from '../lib/telegram';

/* Bitta joyda: kitobcha. 23 sahifa — qoida, misollar, mashq, rasm. */

function RuleCard({ p }: { p: BookPage }) {
  return (
    <div className="card p-4 space-y-3">
      <div className="flex items-start gap-2">
        <span className="book-no">{p.order_index}</span>
        <div className="min-w-0">
          <p className="text-[15px] font-semibold leading-snug">{p.title}</p>
          <p className="ar-title">{p.arabic_title}</p>
        </div>
      </div>

      <div className="flex items-start gap-2">
        <p className="text-[13.5px] leading-relaxed flex-1">{p.qoida}</p>
        {ttsSupported() && (
          <button className="tts-btn" onClick={() => { haptic('light'); speak(`${p.qoida} ${p.examples?.[0]?.ar ?? ''}`); }}
            aria-label="qoidani tinglash">🔊</button>
        )}
      </div>

      <div className="space-y-2">
        {p.examples?.map((e, i) => (
          <div key={i} className="book-ex">
            <div className="flex items-center gap-2">
              <p className="book-ar flex-1" dir="rtl">{e.ar}</p>
              {ttsSupported() && (
                <button className="tts-btn" onClick={() => { haptic('light'); speak(e.ar); }} aria-label="arabchasini tinglash">🔊</button>
              )}
            </div>
            <p className="book-uz">{e.uz}</p>
          </div>
        ))}
      </div>

      {p.mashq && (
        <div className="book-task">
          <span>✍️</span>
          <span className="flex-1">{p.mashq}</span>
        </div>
      )}
    </div>
  );
}

export function BookRule({ orderIndex }: { orderIndex?: number | null }) {
  const [pages, setPages] = useState<BookPage[] | null>(() => peekBook());
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (pages) return;
    let dead = false;
    bookPages().then((l) => { if (!dead) setPages(l); }).catch(() => { if (!dead) setPages([]); });
    return () => { dead = true; };
  }, [pages]);

  const page = useMemo(() => {
    const n = pageForLesson(orderIndex);
    return n ? (pages ?? []).find((p) => p.order_index === n) ?? null : null;
  }, [pages, orderIndex]);

  if (!pages) return <div className="skeleton h-14 w-full" />;
  if (!page) return null;

  return (
    <div className="card overflow-hidden">
      <button className="book-rule-head" onClick={() => { setOpen((v) => !v); haptic('light'); }}>
        <span className="text-[14px] font-semibold flex-1 text-left">📖 Qoida · {page.title}</span>
        <span className="text-tg-hint text-[12px]">{open ? 'yig‘ish ▲' : 'o‘qish ▼'}</span>
      </button>
      {open && <div className="px-3 pb-3 space-y-2">
        <p className="ar-title text-center" dir="rtl">{page.arabic_title}</p>
        <div className="flex items-start gap-2">
          <p className="text-[13px] leading-relaxed flex-1">{page.qoida}</p>
          {ttsSupported() && (
            <button className="tts-btn" onClick={() => { haptic('light'); speak(page.qoida); }} aria-label="tinglash">🔊</button>
          )}
        </div>
        {page.examples?.map((e, i) => (
          <div key={i} className="book-ex">
            <div className="flex items-center gap-2">
              <p className="book-ar flex-1" dir="rtl">{e.ar}</p>
              {ttsSupported() && (
                <button className="tts-btn" onClick={() => { haptic('light'); speak(e.ar); }} aria-label="arabchasini tinglash">🔊</button>
              )}
            </div>
            <p className="book-uz">{e.uz}</p>
          </div>
        ))}
        {page.mashq && <div className="book-task"><span>✍️</span><span className="flex-1">{page.mashq}</span></div>}
      </div>}
    </div>
  );
}

export default function Book() {
  const { n } = useParams();
  const nav = useNavigate();
  const [pages, setPages] = useState<BookPage[] | null>(() => peekBook());
  useEffect(() => {
    let dead = false;
    bookPages().then((l) => { if (!dead) setPages(l); }).catch(() => { if (!dead) setPages([]); });
    return () => { dead = true; };
  }, []);

  const no = Number(n ?? 0);
  const page = useMemo(() => (no ? (pages ?? []).find((p) => p.order_index === no) ?? null : null), [pages, no]);

  if (!pages) return <div className="space-y-2">{[0, 1, 2].map((i) => <div key={i} className="skeleton h-20 w-full" />)}</div>;

  if (no) {
    if (!page) return <div className="card p-5 text-center text-sm text-tg-hint">Bunday sahifa yo‘q. Ro‘yxatga qayting.</div>;
    const prev = (pages.find((p) => p.order_index === no - 1) ?? null);
    const next = (pages.find((p) => p.order_index === no + 1) ?? null);
    return (
      <div className="space-y-3">
        <button className="back-link" onClick={() => { nav('/kitob'); haptic(); }}>← Kitob sahifalari</button>
        <div className="book-hero">
          <img src={page.image_url} alt="" loading="lazy" className="book-cover" />
          <div className="book-hero-tx">
            <p className="text-[11px] text-white/80">1-kitob · {page.order_index}-dars</p>
            <p className="text-[17px] font-semibold text-white leading-tight">{page.title}</p>
          </div>
        </div>
        <RuleCard p={page} />
        <div className="flex gap-2">
          {prev && <button className="btn-soft flex-1 py-2.5" onClick={() => { nav(`/kitob/${prev.order_index}`); haptic(); }}>← {prev.order_index}-bet</button>}
          {next && <button className="btn-primary flex-1 py-2.5" onClick={() => { nav(`/kitob/${next.order_index}`); haptic(); }}>{next.order_index}-bet →</button>}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="card p-4">
        <p className="text-[15px] font-semibold">📖 1-kitob · 23 dars</p>
        <p className="text-[12.5px] text-tg-hint mt-1">
          Arab tili qoidalari — har betda qoida, misollar va mashq. Darslar bo‘limidagi video va test aynan shu betlarga bog‘langan.
        </p>
      </div>
      <div className="book-grid">
        {pages.map((p) => (
          <button key={p.order_index} className="book-tile" onClick={() => { nav(`/kitob/${p.order_index}`); haptic('light'); }}>
            <img src={p.image_url} alt="" loading="lazy" className="book-thumb" />
            <span className="book-tile-no">{p.order_index}</span>
            <span className="book-tile-t">{p.title}</span>
            <span className="book-tile-a" dir="rtl">{p.arabic_title}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
