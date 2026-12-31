import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { call, guestCatalog, fmtDate, tgMedia, tgFileUrl } from '../lib/api';
import { cachedCall, peek, prefetch } from '../lib/cache';
import { useApi, Spinner, Empty, ErrorBox } from '../hooks/useApi';
import { isInTelegram, haptic, notifyHaptic, popup } from '../lib/telegram';
import YouTubeLessons from '../components/YouTubeLessons';
import AdBanner from '../components/Ads';
import { BookRule } from './Book';
import { bookPageNo } from '../lib/book';

/* ---------------- YouTube havolasidan ID ajratish ---------------- */
export function ytId(url?: string | null): string | null {
  if (!url) return null;
  const m = url.match(/(?:youtu\.be\/|v=|embed\/|shorts\/)([A-Za-z0-9_-]{11})/);
  return m ? m[1] : null;
}

/* ---------------- video: YouTube bo'lsa — ilova ichida ---------------- */
function VideoBox({ url, onProgress }: { url?: string | null; onProgress?: (p: number) => void }) {
  const yt = ytId(url);
  const ref = useRef<HTMLVideoElement>(null);
  if (yt) {
    return (
      <div className="card overflow-hidden p-0">
        <div className="relative w-full bg-black" style={{ aspectRatio: '16 / 9' }}>
          <iframe
            src={`https://www.youtube-nocookie.com/embed/${yt}?playsinline=1&rel=0&modestbranding=1`}
            title="Dars videosi"
            className="absolute inset-0 w-full h-full"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
            allowFullScreen
          />
        </div>
      </div>
    );
  }
  if (!url) return <div className="card p-6 text-center text-sm text-tg-hint">🎬 Video hali yuklanmagan (o‘qituvchi joylaydi)</div>;
  return (
    <div className="card overflow-hidden p-0">
      <video
        ref={ref}
        src={url}
        controls
        playsInline
        preload="metadata"
        className="w-full aspect-video bg-black"
        onTimeUpdate={(e) => {
          const v = e.currentTarget;
          if (v.duration && onProgress) onProgress(Math.min(100, Math.round((v.currentTime / v.duration) * 100)));
        }}
      />
    </div>
  );
}

/* ---------------- dars testi (quiz) ---------------- */
/** har savolga beriladigan vaqt (soniya) — 0 = taymersiz */
const PER_Q = 60;

/** bazadagi savol/variant matnini tozalash: xom teglar, \n / \" literal belgilari, entitylar */
export function cleanQuizText(v: unknown): string {
  return String(v ?? '')
    .replace(/\\n/g, ' ')
    .replace(/\\"/g, '"')
    .replace(/<\/?[a-zA-Z][^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

function LessonQuiz({ lessonId, reloadCatalog }: { lessonId: string; reloadCatalog: () => void }) {
  const [data, setData] = useState<any>(null);
  const [idx, setIdx] = useState(0);
  const [ans, setAns] = useState<number[]>([]);
  const [res, setRes] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [setId, setSetId] = useState<string | null>(null);
  const [left, setLeft] = useState(PER_Q);

  /* kesh bo'lsa — sahifa DARHOL ko'rinadi, tarmoq esa fonda yangilaydi */
  const load = useCallback((which?: string | null) => {
    const payload = { lessonId, ...(which ? { testId: which } : {}) };
    const cached = peek<any>('lesson_quiz', payload);
    setErr(null); setRes(null); setIdx(0); setAns([]); setLeft(PER_Q);
    setData(cached ?? null);
    cachedCall<any>('lesson_quiz', payload)
      .then((d) => setData(d))
      .catch((e) => { if (!cached) setErr(e.message); });
  }, [lessonId]);
  useEffect(() => { load(setId); }, [load, setId]);

  /* taymer: savol ochilganda 60 soniya */
  useEffect(() => {
    if (res) return;
    setLeft(PER_Q);
  }, [idx, res, setId]);

  useEffect(() => {
    if (res || left <= 0) return;
    const t = setTimeout(() => setLeft((v) => v - 1), 1000);
    return () => clearTimeout(t);
  }, [left, res]);

  useEffect(() => {
    if (left > 0 || res) return;
    // vaqt tugadi — javob berilmagan bo'lsa avtomatik qulflanadi (hisoblanmaydi)
    setAns((prev) => {
      if (prev[idx] !== undefined) return prev;
      notifyHaptic('warning');
      const cp = [...prev];
      cp[idx] = -1;
      return cp;
    });
  }, [left, idx, res]);

  /* Javob berilgach (yoki vaqt tugagach) — HTML-quiz kabi o'zi keyingi savolga o'tadi */
  useEffect(() => {
    if (!data || res) return;
    const total = (data.questions ?? []).length;
    if (!total || idx >= total - 1) return;
    if (ans[idx] === undefined) return;
    const t = setTimeout(() => setIdx((v) => Math.min(v + 1, total - 1)), 1100);
    return () => clearTimeout(t);
  }, [ans, idx, data, res]);

  if (err) return <ErrorBox text={err} onRetry={() => load(setId)} />;
  if (!data) return <Spinner label="Test yuklanmoqda…" />;

  const qs: any[] = data.questions ?? [];
  if (!data.test || qs.length === 0) {
    return (
      <div className="card p-5 text-center text-[13px] text-tg-hint">
        <p className="text-[15px] font-semibold mb-1">📝 Test hali qo‘shilmagan</p>
        <p>Bu darsga ustoz test qo‘shgach shu yerda paydo bo‘ladi.</p>
      </div>
    );
  }

  if (res) {
    const good = res.pct >= 60;
    return (
      <div className="space-y-2.5">
        <div className={`card p-5 text-center ${good ? 'tint-ok' : 'tint-btn'}`}>
          <p className="text-[40px] leading-none mb-1">{good ? '🎉' : '💪'}</p>
          <p className="text-[19px] font-bold">{res.correct} / {res.total} to‘g‘ri</p>
          <p className="text-[14px] text-tg-hint mt-1">
            {res.score} / {res.max} ball · {res.pct}% {'★'.repeat(res.stars)}{'☆'.repeat(3 - res.stars)}
          </p>
          <p className="text-[13px] text-tg-hint mt-2">
            {good ? 'Ball reytingga qo‘shildi — musobaqada davom eting!' : 'Yana urinib ko‘ring — ball oshadi.'}
          </p>
        </div>

        <div className="card p-3 space-y-1.5">
          <p className="text-[12px] font-semibold text-tg-hint">JAVOBLAR TAHLILI</p>
          {qs.map((q, i) => {
            const d = (res.detail ?? [])[i];
            return (
              <div key={q.id} className="flex items-start gap-2 text-[14px] py-1.5 border-b border-dashed border-black/5 last:border-0">
                <span className={d?.ok ? 'text-ok' : 'text-bad'}>{d?.ok ? '✓' : '✕'}</span>
                <span className="flex-1 min-w-0">
                  <span className="block font-semibold break-words">{cleanQuizText(q.body)}</span>
                  <span className="block text-[13px] text-tg-hint break-words">
                    To‘g‘ri: {cleanQuizText(q.options[(d?.correct ?? 0)] ?? '—')}
                  </span>
                </span>
              </div>
            );
          })}
        </div>

        <button onClick={() => { haptic('light'); reloadCatalog(); load(setId); }} className="btn-primary w-full py-3">
          🔁 Yana ishlash
        </button>
      </div>
    );
  }

  const q = qs[idx];
  const picked = ans[idx];
  const correctIdx = Number(q.correct ?? q.correct_index ?? -1);
  const last = idx === qs.length - 1;
  const sets: any[] = data.sets ?? [];

  const submit = async () => {
    setBusy(true);
    try {
      const r: any = await call('quiz_submit', { testId: data.test.id, answers: ans });
      setRes(r);
      notifyHaptic('success');
      reloadCatalog();
    } catch (e: any) { notifyHaptic('error'); popup(e.message); }
    finally { setBusy(false); }
  };

  return (
    <div className="space-y-2.5">
      {sets.length > 1 && (
        <div className="quiz-sets">
          {sets.map((st: any) => (
            <button
              key={st.id}
              onClick={() => { haptic('light'); setSetId(st.id); }}
              className={`quiz-set ${st.id === data.test.id ? 'on' : ''}`}
            >
              <span className="block truncate">{st.title}</span>
              <span className="block text-[10.5px] opacity-70">{st.count} savol</span>
            </button>
          ))}
        </div>
      )}
      <div className="card p-4">
        <div className="flex items-center justify-between text-[12px] text-tg-hint mb-2">
          <span className="truncate">{data.test.title || 'Dars testi'}</span>
          <span className="tabular">{idx + 1} / {qs.length}</span>
        </div>
        <div className="h-1.5 bg-tg-surface rounded-full overflow-hidden mb-3">
          <div className="h-full bg-tg-btn transition-all" style={{ width: `${((idx + 1) / qs.length) * 100}%` }} />
        </div>
        {picked === undefined && (
          <div className={`quiz-timer ${left <= 10 ? 'hot' : ''}`}>
            <span className="tabular">⏱ {left}s</span>
            <span className="quiz-timer-bar"><i style={{ width: `${Math.max(0, Math.min(100, (left / PER_Q) * 100))}%` }} /></span>
          </div>
        )}
        <p className="text-[19px] font-bold leading-snug">{cleanQuizText(q.body)}</p>
        <div className="mt-3 space-y-2.5">
          {(q.options ?? []).map((opt: string, i: number) => {
            const locked = picked !== undefined;
            const isRight = locked && i === correctIdx;
            const isWrongPick = locked && picked === i && i !== correctIdx;
            return (
              <button
                key={i}
                disabled={locked}
                onClick={() => { const cp = [...ans]; cp[idx] = i; setAns(cp); haptic('light'); }}
                className={`quiz-opt ${picked === i ? 'on' : ''} ${isRight ? 'right' : ''} ${isWrongPick ? 'wrong' : ''}`}
              >
                <span className="quiz-opt-lb">{String.fromCharCode(65 + i)}</span>
                <span className="flex-1 text-left">{cleanQuizText(opt)}</span>
                {isRight && <span className="text-[16px]">✓</span>}
                {isWrongPick && <span className="text-[16px]">✕</span>}
              </button>
            );
          })}
        </div>
        {picked === -1 ? (
          <p className="quiz-fb bad">⏱ Vaqt tugadi — to‘g‘ri javob: {String.fromCharCode(65 + correctIdx)}) {cleanQuizText(q.options?.[correctIdx] ?? '')}</p>
        ) : picked !== undefined && (
          <p className={`quiz-fb ${picked === correctIdx ? 'ok' : 'bad'}`}>
            {picked === correctIdx
              ? '✅ To‘g‘ri!'
              : `❌ Noto‘g‘ri — to‘g‘ri javob: ${String.fromCharCode(65 + correctIdx)}) ${cleanQuizText(q.options?.[correctIdx] ?? '')}`}
          </p>
        )}
      </div>

      <div className="flex gap-2">
        {idx > 0 && (
          <button onClick={() => { setIdx((v) => v - 1); haptic('light'); }} className="btn-ghost flex-1 py-3">← Orqaga</button>
        )}
        {!last ? (
          <button disabled={picked === undefined} onClick={() => { setIdx((v) => v + 1); setLeft(PER_Q); haptic('light'); }}
            className="btn-primary flex-1 py-3 disabled:opacity-45">Keyingi →</button>
        ) : (
          <button disabled={busy || ans.filter((a) => a !== undefined).length < qs.length} onClick={submit}
            className="btn-primary flex-1 py-3 disabled:opacity-45">
            {busy ? 'Tekshirilmoqda…' : '✓ Yakunlash'}
          </button>
        )}
      </div>
      {data.best?.score > 0 && (
        <p className="text-[11.5px] text-tg-hint text-center">Eng yaxshi natijangiz: {data.best.score} ball · {'★'.repeat(data.best.stars ?? 0)}</p>
      )}
    </div>
  );
}


/* ---------------- sahifa matni ---------------- */
function cleanNote(raw: string): string[] {
  const text = String(raw ?? '')
    .replace(/\\r\\n/g, '\n')
    .replace(/\\n/g, '\n')      // bazada "\n" harflari bo'lib qolgan bo'lsa
    .replace(/\u00a0/g, ' ')
    .replace(/\\"/g, '"')
    .replace(/<\/?[a-zA-Z][^>]*>/g, '')    // xom HTML teglar ekranga chiqmasin
    .replace(/&nbsp;/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/\*\*/g, '')
    .replace(/[ \t]+\n/g, '\n');
  return text.split('\n').map((l) => l.trim()).filter((l) => l.length > 0);
}

function LessonNote({ lessonId }: { lessonId: string }) {
  const [body, setBody] = useState<string | null>(null);
  const [open, setOpen] = useState(true);
  useEffect(() => {
    let dead = false;
    setBody(null); setOpen(true);
    const cached = peek<any>('lesson_note', { lessonId });
    if (cached) setBody(cached?.body ?? '');
    cachedCall<any>('lesson_note', { lessonId })
      .then((r) => { if (!dead) setBody(r?.body ?? ''); })
      .catch(() => { if (!dead && !cached) setBody(''); });
    return () => { dead = true; };
  }, [lessonId]);
  if (body === null) return <div className="skeleton h-24 w-full" />;

  const lines = cleanNote(body);
  if (!lines.length) {
    return (
      <div className="card p-4">
        <p className="text-[13px] font-semibold mb-1">📖 Qoida</p>
        <p className="text-[12.5px] text-tg-hint">Bu dars uchun qoida hali qo‘shilmagan. Video va test bilan davom eting.</p>
      </div>
    );
  }
  return (
    <div className="card p-4">
      <button onClick={() => { setOpen((v) => !v); haptic('light'); }} className="flex items-center gap-2 w-full text-left">
        <span className="text-[14px] font-semibold flex-1">📖 Qoida va izoh</span>
        <span className="text-tg-hint text-[12px]">{open ? 'yig‘ish ▲' : 'ochish ▼'}</span>
      </button>
      {open && (
        <div className="note-body mt-2 text-[13.5px] leading-relaxed">
          {lines.map((l, i) => {
            const m = l.match(/^(\d{1,2})[.)]\s*(.+)$/);
            if (m) {
              return (
                <div key={i} className="note-row">
                  <span className="note-num">{m[1]}</span>
                  <span className="flex-1 min-w-0">{m[2]}</span>
                </div>
              );
            }
            return <p key={i} className={/^[\u0600-\u06FF\s]+$/.test(l) ? 'text-center text-[15px]' : ''}>{l}</p>;
          })}
        </div>
      )}
    </div>
  );
}

/* ---------------- dars bo'yicha kim qancha ball olgan ---------------- */
function LessonBoard({ lessonId }: { lessonId: string }) {
  const [data, setData] = useState<any>(null);
  useEffect(() => {
    let dead = false;
    setData(null);
    call<any>('lesson_points', { lessonId }).then((r) => { if (!dead) setData(r); }).catch(() => { if (!dead) setData({ rows: [] }); });
    return () => { dead = true; };
  }, [lessonId]);
  if (!data) return null;
  const me = data.me;
  /* o'z qatorim ro'yxatda takrorlanmasin */
  const rows = (data.rows ?? []).filter((r: any) => r.id !== me?.id);
  return (
    <div className="card p-4">
      <div className="flex items-center gap-2 mb-1">
        <span className="text-[14px] font-semibold flex-1">🏆 Shu darsning reytingi</span>
        {me && (
          <span className="text-[11.5px] text-tg-accent font-semibold">
            {me.rank}-o‘rin / {data.of ?? rows.length + 1} · {me.total} ball
          </span>
        )}
      </div>
      {me && (
        <div className="board-row me">
          <span className="board-rank">{me.rank === 1 ? '🥇' : me.rank === 2 ? '🥈' : me.rank === 3 ? '🥉' : me.rank}</span>
          <span className="avatar-initials sm">{(me.name ?? 'S')[0]}</span>
          <span className="flex-1 min-w-0">
            <span className="block text-[13px] font-medium truncate">Siz</span>
            <span className="block text-[11px] text-tg-hint">test {me.score}/{me.max} · +{me.cards} karta</span>
          </span>
          <span className="text-[13px] font-semibold text-tg-accent tabular">{me.total}</span>
        </div>
      )}
      {rows.length === 0 && <p className="text-[12.5px] text-tg-hint py-2">Hali hech kim test ishlamagan — birinchi bo‘ling!</p>}
      {rows.map((r: any) => (
        <div key={r.id} className={`board-row ${r.id === data.me?.id ? 'me' : ''}`}>
          <span className="board-rank">{r.rank === 1 ? '🥇' : r.rank === 2 ? '🥈' : r.rank === 3 ? '🥉' : r.rank}</span>
          <span className="avatar-initials sm">{(r.name ?? 'O')[0]}</span>
          <span className="flex-1 min-w-0">
            <span className="block text-[13px] font-medium truncate">{r.name}</span>
            <span className="block text-[11px] text-tg-hint">test {r.score}/{r.max} · +{r.cards} karta</span>
          </span>
          <span className="text-[13px] font-semibold text-tg-accent tabular">{r.total}</span>
        </div>
      ))}
    </div>
  );
}

/* ---------------- kim qaysi javobni belgilagan (ustoz/admin) ---------------- */
function LessonAnswers({ lessonId }: { lessonId: string }) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    setBusy(true); setErr(null);
    call<any>('lesson_answers', { lessonId })
      .then((r) => setData(r))
      .catch((e) => setErr(e.message))
      .finally(() => setBusy(false));
  }, [lessonId]);

  return (
    <div className="card p-4">
      <button
        onClick={() => { haptic('light'); const n = !open; setOpen(n); if (n && !data) load(); }}
        className="flex items-center gap-2 w-full text-left"
      >
        <span className="text-[14px] font-semibold flex-1">👁 Kim qaysi javobni belgilagan</span>
        <span className="text-tg-hint text-[12px]">{busy ? '…' : open ? 'yig‘ish ▲' : 'ochish ▼'}</span>
      </button>

      {open && err && <p className="text-[12.5px] text-tg-hint mt-2">{err}</p>}
      {open && !err && busy && <Spinner label="Yuklanmoqda…" />}
      {open && !err && !busy && data && (data.rows ?? []).length === 0 && (
        <p className="text-[12.5px] text-tg-hint mt-2">Hali hech kim bu dars testini ishlamagan.</p>
      )}
      {open && !err && (data?.rows ?? []).map((q: any, qi: number) => (
        <div key={q.id} className="qa-block">
          <p className="qa-q">{qi + 1}. {cleanQuizText(q.body)}</p>
          <div className="qa-opts">
            {(q.options ?? []).map((o: string, i: number) => (
              <span key={i} className={`qa-opt ${i === q.correct ? 'right' : ''}`}>
                {String.fromCharCode(65 + i)}) {cleanQuizText(o)}
              </span>
            ))}
          </div>
          <div className="qa-picks">
            {(q.picks ?? []).map((pk: any, k: number) => (
              <span key={k} className={`qa-pick ${pk.ok ? 'ok' : 'bad'}`}>
                {pk.ok ? '✓' : '✕'} {pk.name}
                {pk.given != null ? ` — ${String.fromCharCode(65 + Number(pk.given))}` : ''}
                <span className="qa-src">{pk.src === 'telegram' ? 'tg' : 'ilova'}</span>
              </span>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/* ---------------- flehkardlar ---------------- */
function LessonCards({ lessonId }: { lessonId: string }) {
  const [cards, setCards] = useState<any[] | null>(null);
  const [i, setI] = useState(0);
  const [flip, setFlip] = useState(false);
  const [earned, setEarned] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const awarded = useRef<Set<string>>(new Set());

  const load = useCallback(() => {
    setCards(null); setErr(null); setI(0); setFlip(false);
    call<any>('cards_list', { lessonId }).then((r) => setCards(r.cards ?? [])).catch((e) => setErr(e.message));
  }, [lessonId]);
  useEffect(load, [load]);

  const award = useCallback((card: any) => {
    if (card.done || awarded.current.has(card.id)) return;
    awarded.current.add(card.id);
    call<any>('card_swipe', { cardId: card.id, lessonId })
      .then((r) => { if (r?.awarded) setEarned((v) => v + r.awarded); })
      .catch(() => { /* jim */ });
  }, [lessonId]);

  if (err) return <ErrorBox text={err} onRetry={load} />;
  if (!cards) return <Spinner label="Flehkardlar yuklanmoqda…" />;
  if (!cards.length) {
    return (
      <div className="card p-5 text-center text-[13px] text-tg-hint">
        <p className="text-[15px] font-semibold mb-1">🃏 Flehkard hali yo‘q</p>
        <p>Bu darsga savollar qo‘shilsa, kartalar avtomatik yasaladi.</p>
      </div>
    );
  }

  const c = cards[i];
  const next = () => { setFlip(false); setI((v) => (v + 1) % cards.length); haptic('light'); };
  const prev = () => { setFlip(false); setI((v) => (v - 1 + cards.length) % cards.length); haptic('light'); };

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between px-1 text-[12px] text-tg-hint">
        <span>🃏 {i + 1} / {cards.length}</span>
        <span>{earned > 0 ? `+${earned} ball yig‘ildi` : 'har karta uchun +1 ball'}</span>
      </div>

      <button onClick={() => { setFlip((v) => { const n = !v; if (n) award(c); return n; }); haptic('medium'); }}
        className={`flashcard ${flip ? 'flipped' : ''}`}>
        <span className="flashcard-tag">{flip ? 'JAVOB' : 'SAVOL'}</span>
        <span className="flashcard-text">{cleanQuizText(flip ? c.back : c.front)}</span>
        <span className="flashcard-hint">{flip ? 'bosing — savolga qaytish' : 'bosing — javobni ko‘rish'}</span>
      </button>

      <div className="flex gap-2">
        <button onClick={prev} className="btn-ghost flex-1 py-3">← Oldingi</button>
        <button onClick={next} className="btn-primary flex-1 py-3">Keyingi →</button>
      </div>
      <p className="text-[11.5px] text-tg-hint text-center">
        Flehkardlar lug‘atni yodlash uchun · kuniga har karta bir marta +1 ball
      </p>
    </div>
  );
}

/* Video ostidagi 4 bo'lim (YouTube pleyeri uchun ham bir xil ko'rinish):
   Qoida · Test · Fleshkard · Reyting — yonma-yon ikonkalar */
function LessonTabs({ lesson, guest, reload }: {
  lesson: any;
  guest: boolean;
  reload: () => void;
}) {
  const [tab, setTab] = useState<'qoida' | 'test' | 'karta' | 'reyting'>('test');
  const acts = [
    { id: 'qoida', icon: '📖', name: 'Qoida' },
    { id: 'test', icon: '📝', name: 'Test' },
    { id: 'karta', icon: '🗂', name: 'Fleshkard' },
    { id: 'reyting', icon: '🏆', name: 'Reyting' },
  ] as const;
  return (
    <div className="space-y-2.5">
      <div className="lesson-acts four" role="tablist" aria-label="Dars bo‘limlari">
        {acts.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id}
            onClick={() => { setTab(t.id); haptic('light'); }}
            className={`lesson-act ${tab === t.id ? 'on' : ''}`}>
            <span>{t.icon}</span>
            <span>{t.name}</span>
          </button>
        ))}
      </div>
      {tab === 'qoida' && (
        <>
          <LessonNote lessonId={lesson.id} />
          <BookRule orderIndex={lesson.order_index} />
        </>
      )}
      {tab === 'test' && (guest
        ? <div className="card p-4 text-[14px] text-tg-hint">Testni ishlash uchun ilovani Telegram orqali oching.</div>
        : <LessonQuiz lessonId={lesson.id} reloadCatalog={reload} />)}
      {tab === 'karta' && (guest
        ? <div className="card p-4 text-[14px] text-tg-hint">Flehkardlar Telegram ichida ishlaydi.</div>
        : <LessonCards lessonId={lesson.id} />)}
      {tab === 'reyting' && (
        <>
          <LessonBoard lessonId={lesson.id} />
          {!guest && <LessonAnswers lessonId={lesson.id} />}
        </>
      )}
    </div>
  );
}

export default function StudentLessons() {
  const guest = !isInTelegram();
  const nav = useNavigate();
  const { data, loading, error, reload } = useApi<any>(guest ? null : 'catalog', {}, { cache: 'catalog' });
  const [guestCat, setGuestCat] = useState<any>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [watched, setWatched] = useState(0);
  const [noPage, setNoPage] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<'qoida' | 'test' | 'karta' | 'reyting'>('test');
  const [pushing, setPushing] = useState(false);
  const [canPush, setCanPush] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    /* chuqur havola (?lesson=...&tab=test) — botdagi «🎬 Dars» tugmasidan kelganda shu dars ochiladi */
    const p = new URLSearchParams(window.location.search);
    const t = p.get('tab');
    setTab(t === 'qoida' || t === 'test' || t === 'karta' || t === 'reyting' ? t : 'test');
  }, [openId]);
  useEffect(() => {
    if (guest) return;
    call('me').then((r: any) => setCanPush(['admin', 'teacher'].includes(String(r?.profile?.role ?? '')))).catch(() => {});
  }, [guest]);

  useEffect(() => {
    if (!guest) return;
    guestCatalog().then(setGuestCat).catch(() => setGuestCat({ lessons: [], total: 0, completed: 0 }));
  }, [guest]);

  const cat = guest ? guestCat : data;
  const lesson = useMemo(() => cat?.lessons?.find((l: any) => l.id === openId), [cat, openId]);

  /* botdagi «🎬 Dars» tugmasi: ?lesson=<id> bilan kelsa — shu darsni darhol ochamiz */
  useEffect(() => {
    const lid = new URLSearchParams(window.location.search).get('lesson');
    if (lid && (cat?.lessons ?? []).some((l: any) => l.id === lid)) setOpenId(lid);
  }, [cat]);

  useEffect(() => { setWatched(0); setSpeed(1); setNoPage(false); }, [openId]);

  /* tezlik: birinchi darsning testini bo'sh vaqtda oldindan yuklab qo'yamiz —
     o'quvchi ochganda test bir zumda ko'rinadi */
  useEffect(() => {
    const first = (cat?.lessons ?? [])[0];
    if (first?.id && !guest) prefetch('lesson_quiz', { lessonId: first.id });
  }, [cat, guest]);

  async function complete() {
    if (!lesson) return;
    setBusy(true);
    try {
      await call('lesson_complete', { lessonId: lesson.id, watchedPercent: Math.round(watched || 100), tasksDone: lesson.tasks?.length ?? 1, testsPassed: lesson.tests_passed });
      notifyHaptic('success');
      popup('Dars yakunlandi ✅');
      setOpenId(null);
      reload();
    } catch (e: any) { notifyHaptic('error'); popup(e.message); }
    finally { setBusy(false); }
  }

  async function pushToGroup() {
    if (!lesson) return;
    setPushing(true);
    try {
      await call('lesson_push', { lessonId: lesson.id });
      notifyHaptic('success');
      popup('Guruhga yuborildi: video + qoida + kitob');
    } catch (e: any) { notifyHaptic('error'); popup(e.message); }
    finally { setPushing(false); }
  }

  if (guest && !guestCat) return <Spinner />;
  if (!guest && loading) return <Spinner />;
  if (!guest && error) return <ErrorBox text={error} onRetry={reload} />;

  if (lesson) {
    const task = lesson.tasks?.[0];
    const videoSrc = tgMedia(lesson.video_url, lesson.id, 'video');
    return (
      <div className="space-y-3">
        <button onClick={() => { setOpenId(null); haptic(); }} className="back-link">← Darslar ro‘yxati</button>

        <div className="lesson-hero">
          <p className="text-[11px] text-white/80">{lesson.module_title}</p>
          <h2 className="text-[19px] font-semibold text-white leading-tight">{lesson.title}</h2>
          <div className="flex flex-wrap items-center gap-2 mt-2 text-[11px] text-white/85">
            <span className="lesson-pill">⏱ {lesson.duration_min} daq</span>
            <span className="lesson-pill">📅 {fmtDate(lesson.deadline_at)}</span>
            {lesson.stars > 0 && <span className="lesson-pill">{'★'.repeat(lesson.stars)}</span>}
            {lesson.tests_passed && <span className="lesson-pill">✓ test topshirilgan</span>}
          </div>
        </div>

        <>
            {lesson.video_url ? (
              ytId(lesson.video_url) ? (
                <VideoBox url={lesson.video_url} />
              ) : (
                <div className="card overflow-hidden p-0">
                  <video
                    ref={videoRef} src={videoSrc} controls playsInline preload="metadata"
                    className="w-full aspect-video bg-black"
                    onTimeUpdate={(e) => {
                      const v = e.currentTarget;
                      if (v.duration) setWatched(Math.min(100, Math.round((v.currentTime / v.duration) * 100)));
                    }}
                  />
                  <div className="flex items-center gap-2 p-3 text-xs">
                    <span className="text-tg-hint">Ko‘rilgan: <b className="text-tg-accent">{watched}%</b></span>
                    <div className="flex-1 h-1.5 bg-tg-surface rounded-full overflow-hidden">
                      <div className="h-full bg-tg-btn" style={{ width: `${watched}%` }} />
                    </div>
                    {[1, 1.25, 1.5, 2].map((s) => (
                      <button key={s} onClick={() => { if (videoRef.current) videoRef.current.playbackRate = s; setSpeed(s); haptic(); }}
                        className={`px-2 py-0.5 rounded ${speed === s ? 'bg-tg-btn text-tg-btnText' : 'bg-tg-surface'}`}>{s}x</button>
                    ))}
                  </div>
                </div>
              )
            ) : (
              <VideoBox url={lesson.video_url} />
            )}

            {/* sahifa: kitob beti (bazadagi page_url) yoki ustoz kanalga tashlagan rasm */}
            {bookPageNo(lesson.page_url) ? (
              <button className="sahifa-row" onClick={() => { haptic('light'); nav(`/kitob/${bookPageNo(lesson.page_url)}`); }}>
                <span className="sahifa-ic">📄</span>
                <span className="flex-1 min-w-0 text-left">
                  <span className="block text-[13px] font-semibold">Sahifa · {bookPageNo(lesson.page_url)}-bet</span>
                  <span className="block text-[11.5px] text-tg-hint">Kitobchadagi qoida va misollar</span>
                </span>
                <span className="text-tg-accent text-[12px]">ochish ›</span>
              </button>
            ) : !noPage && (
              <div className="card overflow-hidden p-0">
                <a href={tgFileUrl(lesson.id, 'page')} target="_blank" rel="noreferrer" className="block">
                  <img
                    src={tgFileUrl(lesson.id, 'page')}
                    alt="Dars sahifasi"
                    loading="lazy"
                    onError={() => setNoPage(true)}
                    className="w-full object-contain bg-tg-surface"
                    style={{ maxHeight: 540 }}
                  />
                </a>
                <div className="flex items-center justify-between px-3 py-2 text-[12px] text-tg-hint">
                  <span>📄 Dars sahifasi</span>
                  <span className="text-tg-accent">kattalashtirish ↗</span>
                </div>
              </div>
            )}

        </>

        {/* video ostida yonma-yon 4 bo'lim: qoida · test · fleshkard · reyting */}
        <div className="lesson-acts four" role="tablist" aria-label="Dars bo‘limlari">
          {([
            { id: 'qoida', icon: '📖', name: 'Qoida' },
            { id: 'test', icon: '📝', name: 'Test' },
            { id: 'karta', icon: '🗂', name: 'Fleshkard' },
            { id: 'reyting', icon: '🏆', name: 'Reyting' },
          ] as const).map((t) => (
            <button key={t.id} role="tab" aria-selected={tab === t.id}
              onClick={() => { setTab(t.id); haptic('light'); }}
              className={`lesson-act ${tab === t.id ? 'on' : ''}`}>
              <span>{t.icon}</span>
              <span>{t.name}</span>
            </button>
          ))}
        </div>

        {tab === 'qoida' && (
          <>
            <LessonNote lessonId={lesson.id} />
            <BookRule orderIndex={lesson.order_index} />
          </>
        )}

        {tab === 'test' && (guest
          ? <div className="card p-4 text-[14px] text-tg-hint">Testni ishlash uchun ilovani Telegram orqali oching.</div>
          : <LessonQuiz lessonId={lesson.id} reloadCatalog={reload} />)}

        {tab === 'karta' && (guest
          ? <div className="card p-4 text-[14px] text-tg-hint">Flehkardlar Telegram ichida ishlaydi.</div>
          : <LessonCards lessonId={lesson.id} />)}

        {tab === 'reyting' && (
          <>
            <LessonBoard lessonId={lesson.id} />
            {!guest && <LessonAnswers lessonId={lesson.id} />}

            {!guest && (
              <button disabled={busy} onClick={complete} className="btn-primary w-full py-3 disabled:opacity-50">
                {busy ? 'Saqlanmoqda…' : 'Darsni yakunladim ✓'}
              </button>
            )}
            {guest && <div className="card p-3 text-xs text-tg-hint">Mehmon rejimi: yakunlash uchun ilovani Telegram orqali oching.</div>}

            {canPush && (
              <button onClick={pushToGroup} disabled={pushing} className="btn-ghost w-full py-2.5 text-[12.5px] disabled:opacity-50">
                {pushing ? 'Yuborilmoqda…' : '📤 Darsni guruhga yuborish (video + qoida + kitob)'}
              </button>
            )}
          </>
        )}
      </div>
    );
  }

  const lessons = cat?.lessons ?? [];
  /* bo'limlar (modullar) bo'yicha tartib — har dars o'z bo'limi ostida */
  const groups: { title: string; items: { l: any; i: number }[] }[] = [];
  lessons.forEach((l: any, i: number) => {
    const title = String(l.module_title ?? '').trim() || 'Darslar';
    const g = groups.find((x) => x.title === title);
    if (g) g.items.push({ l, i });
    else groups.push({ title, items: [{ l, i }] });
  });
  const total = cat?.total ?? 0;
  const done = cat?.completed ?? 0;
  const pct = total ? Math.min(100, Math.round((done / total) * 100)) : 0;
  const ring = 119.4; // 2πr, r = 19
  const nextLesson =
    lessons.find((l: any) => l.unlocked && !l.completed) ??
    lessons.find((l: any) => l.unlocked) ??
    null;

  return (
    <div className="space-y-3">
      {/* bosh karta: halqali progress + keyingi dars */}
      <section className="home-hero">
        <div className="hh-row">
          <div className="hh-txt">
            <p className="hh-k">Kurs progressi</p>
            <p className="hh-v">{done}<i> / {total || '—'} dars</i></p>
            <p className="hh-s">
              {total === 0
                ? 'Darslar yuklanmoqda…'
                : done >= total
                  ? 'Barcha darslar tugatilgan. Barakalla! 🎉'
                  : nextLesson
                    ? `Keyingi: ${nextLesson.title}`
                    : 'Keyingi dars tez orada ochiladi.'}
            </p>
          </div>
          <div className="hh-ring">
            <svg viewBox="0 0 44 44" aria-hidden="true">
              <circle className="trk" cx="22" cy="22" r="19" />
              <circle
                className="fil"
                cx="22" cy="22" r="19"
                style={{ strokeDasharray: ring, strokeDashoffset: ring * (1 - pct / 100) }}
              />
            </svg>
            <span className="hh-pct">{pct}<i>%</i></span>
          </div>
        </div>
        {nextLesson && (
          <button
            className="hh-cta"
            onClick={() => { setOpenId(nextLesson.id); haptic(); }}
          >
            <span>▶</span>
            <span className="nm">Davom etish</span>
            <span className="arw">›</span>
          </button>
        )}
      </section>

      {!guest && <AdBanner />}

      {!guest && (
        <div className="home-tiles">
          <button className="tile tile-ai" onClick={() => { haptic('light'); nav('/agent'); }}>
            <span className="tile-ico">🤖</span>
            <span className="tile-t">AI ustoz</span>
            <span className="tile-s">Savol bering — darhol javob</span>
          </button>
          <button className="tile tile-game" onClick={() => { haptic('light'); nav('/games'); }}>
            <span className="tile-ico">🎮</span>
            <span className="tile-t">So‘z o‘yini</span>
            <span className="tile-s">Lug‘atni mustahkamlash</span>
          </button>
          <button className="tile tile-yt" onClick={() => { haptic('light'); nav('/youtube'); }}>
            <span className="tile-ico">▶️</span>
            <span className="tile-t">YouTube darslari</span>
            <span className="tile-s">Barcha video darslar bir joyda</span>
          </button>
        </div>
      )}

      {!guest && (
        <YouTubeLessons
          renderLesson={(no: number, bookNo?: number) => {
            const list: any[] = cat?.lessons ?? [];
            // faqat shu kitob+raqamli dars: 2-kitob 5-darsi 1-kitob 5-darsi bilan aralashmaydi
            const hit = list.find((l: any) => {
              const title = String(l.title ?? '').replace(/\s+/g, ' ');
              if (bookNo && bookNo !== 1) return title.startsWith(`${bookNo}-kitob · ${no}-dars`);
              return new RegExp(`^${no}\\s*-\\s*dars`, 'i').test(title);
            });
            if (!hit) {
              return (
                <p className="text-[13px] text-tg-hint px-3 py-3">
                  {no
                    ? `${bookNo && bookNo !== 1 ? `${bookNo}-kitob · ` : ''}${no}-dars uchun material hali qo‘shilmagan.`
                    : 'Bu video uchun dars raqami aniqlanmadi.'}
                </p>
              );
            }
            return (
              <div className="space-y-2.5 px-2 pb-2">
                <p className="text-[13px] font-semibold text-tg-accent px-1">{hit.title}</p>
                <LessonTabs key={hit.id} lesson={hit} guest={guest} reload={reload} />
              </div>
            );
          }}
        />
      )}



      {lessons.length === 0 && <Empty text="Hozircha darslar yo'q" />}

      {lessons.length > 0 && (
        <div className="sec-head">
          <span className="sec-t">Darslar</span>
          <span className="sec-n">{done}/{total || lessons.length}</span>
        </div>
      )}

      {groups.map((g) => (
      <div key={g.title} className="mod-group">
        {groups.length > 1 && <p className="mod-title">{g.title}</p>}
      <div className="lesson-list">
        {g.items.map(({ l, i }) => (
          <button
            key={l.id}
            disabled={!l.unlocked}
            onClick={() => { setOpenId(l.id); haptic(); }}
            className={`lcard ${l.completed ? 'done' : ''} ${l.unlocked ? '' : 'locked'}`}
          >
            <span className="lcard-num">
              {l.completed ? '✓' : l.unlocked ? i + 1 : '🔒'}
            </span>
            <span className="lcard-body">
              <span className="lcard-title">{l.title}</span>
              <span className="lcard-meta">
                <span>{l.module_title || 'Dars'}</span>
                <span className="sep" />
                <span>{l.duration_min} daq</span>
                <span className="sep" />
                <span className={l.overdue ? 'bad' : ''}>{fmtDate(l.deadline_at)}</span>
              </span>
            </span>
            {l.stars > 0 && <span className="lcard-star">★{l.stars}</span>}
            <span className="lcard-go">›</span>
          </button>
        ))}
      </div>
      </div>
      ))}
    </div>
  );
}
