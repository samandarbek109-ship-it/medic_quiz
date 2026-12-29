import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { call, guestCatalog, fmtDate } from '../lib/api';
import { useApi, Spinner, Empty, ErrorBox } from '../hooks/useApi';
import { isInTelegram, haptic, notifyHaptic, popup } from '../lib/telegram';
import YouTubeLessons from '../components/YouTubeLessons';

export default function StudentLessons() {
  const guest = !isInTelegram();
  const nav = useNavigate();
  const { data, loading, error, reload } = useApi<any>(guest ? null : 'catalog');
  const [guestCat, setGuestCat] = useState<any>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [watched, setWatched] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [busy, setBusy] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (!guest) return;
    guestCatalog().then(setGuestCat).catch(() => setGuestCat({ lessons: [], total: 0, completed: 0 }));
  }, [guest]);

  const cat = guest ? guestCat : data;
  const lesson = cat?.lessons?.find((l: any) => l.id === openId);

  useEffect(() => { setWatched(0); setSpeed(1); }, [openId]);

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

  if (guest && !guestCat) return <Spinner />;
  if (!guest && loading) return <Spinner />;
  if (!guest && error) return <ErrorBox text={error} onRetry={reload} />;

  if (lesson) {
    const task = lesson.tasks?.[0];
    return (
      <div className="space-y-3">
        <button onClick={() => { setOpenId(null); haptic(); }} className="text-xs text-tg-accent">← Darslar ro'yxati</button>
        <div className="card p-4">
          <p className="text-[11px] text-tg-hint">{lesson.module_title}</p>
          <h2 className="font-bold text-lg">{lesson.title}</h2>
          <p className="text-sm text-tg-hint mt-1">{lesson.description || 'Tavsif kiritilmagan'}</p>
          <div className="flex gap-2 text-[11px] mt-2 text-tg-hint">
            <span>⏱ {lesson.duration_min} daq</span>
            <span>📅 {fmtDate(lesson.deadline_at)}</span>
            {lesson.stars > 0 && <span className="text-warn">{'★'.repeat(lesson.stars)}{'☆'.repeat(3 - lesson.stars)}</span>}
          </div>
        </div>

        {lesson.video_url ? (
          <div className="card overflow-hidden">
            <video
              ref={videoRef} src={lesson.video_url} controls className="w-full aspect-video bg-black"
              onTimeUpdate={(e) => {
                const v = e.currentTarget;
                if (v.duration) setWatched(Math.min(100, Math.round((v.currentTime / v.duration) * 100)));
              }}
            />
            <div className="flex items-center gap-2 p-3 text-xs">
              <span className="text-tg-hint">Ko'rilgan: <b className="text-tg-accent">{watched}%</b></span>
              <div className="flex-1 h-1.5 bg-tg-surface rounded-full overflow-hidden">
                <div className="h-full bg-tg-btn" style={{ width: `${watched}%` }} />
              </div>
              {[1, 1.25, 1.5, 2].map((s) => (
                <button key={s} onClick={() => { if (videoRef.current) videoRef.current.playbackRate = s; setSpeed(s); haptic(); }}
                  className={`px-2 py-0.5 rounded ${speed === s ? 'bg-tg-btn text-tg-btnText' : 'bg-tg-surface'}`}>{s}x</button>
              ))}
            </div>
          </div>
        ) : (
          <div className="card p-6 text-center text-sm text-tg-hint">🎬 Video hali yuklanmagan (o'qituvchi joylaydi)</div>
        )}

        {lesson.pdf_url && (
          <a href={lesson.pdf_url} target="_blank" rel="noreferrer" className="card p-3 flex items-center justify-between text-sm">
            <span>📄 Dars materiali (PDF)</span><span className="text-tg-accent">Yuklab olish ↓</span>
          </a>
        )}

        {task && (
          <div className="card p-4 space-y-2">
            <p className="text-xs text-tg-hint">Vazifa</p>
            <p className="font-semibold text-sm">{task.title}</p>
            <p className="text-[11px] text-tg-hint">Muddat: {fmtDate(task.deadline_at)} · Maks: {task.max_score} ball</p>
            {task.kind === 'test' && !guest && (
              <button onClick={() => nav(`/tests?lesson=${lesson.id}`)} className="btn-primary w-full py-2 text-sm">📝 Testni boshlash</button>
            )}
            {task.kind === 'recitation' && !guest && (
              <button onClick={() => nav('/recitation')} className="btn-primary w-full py-2 text-sm">🎬 Video yodlash topshirish</button>
            )}
          </div>
        )}

        {!guest && (
          <button disabled={busy} onClick={complete} className="btn-primary w-full py-3 disabled:opacity-50">
            {busy ? 'Saqlanmoqda…' : 'Darsni yakunladim ✓'}
          </button>
        )}
        {guest && <div className="card p-3 text-xs text-tg-hint">Mehmon rejimi: yakunlash uchun ilovani Telegram orqali oching.</div>}
      </div>
    );
  }

  const lessons = cat?.lessons ?? [];
  const total = cat?.total ?? 0;
  const done = cat?.completed ?? 0;

  return (
    <div className="space-y-3">
      {/* tezkor yo'nalishlar — 4 ta yirik ikonka, ortiqcha tugmasiz */}
      {!guest && (
        <div className="quick-row">
          {[
            { to: '/live', icon: '🎥', name: 'Jonli' },
            { to: '/games', icon: '🎮', name: 'O‘yinlar' },
            { to: '/tests', icon: '📝', name: 'Testlar' },
            { to: '/recitation', icon: '🎬', name: 'Yodlash' },
            { to: '/finance', icon: '💳', name: 'To‘lov' },
          ].map((q) => (
            <button key={q.to} onClick={() => { haptic('light'); nav(q.to); }} className="quick-tile">
              <span className="quick-ico">{q.icon}</span>
              <span className="quick-name">{q.name}</span>
            </button>
          ))}
        </div>
      )}

      <div className="card p-4">
        <div className="flex items-baseline justify-between mb-2">
          <span className="text-[15px] font-semibold">Kurs progressi</span>
          <span className="text-tg-accent text-[15px] font-semibold tabular">{done}/{total}</span>
        </div>
        <div className="h-2 bg-tg-surface rounded-full overflow-hidden">
          <div className="h-full bg-tg-btn" style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
        </div>
        <p className="text-[12px] text-tg-hint mt-2">Darslar ketma-ket ochiladi: oldingi dars yakunlangach keyingisi ochiladi.</p>
      </div>

      {!guest && (
        <button
          onClick={() => { haptic('light'); nav('/agent'); }}
          className="w-full flex items-center gap-3 p-3.5 rounded-2xl text-left ai-card">
          <span className="w-11 h-11 rounded-2xl grid place-items-center text-[20px] bg-white/20 shrink-0">🤖</span>
          <span className="min-w-0 flex-1">
            <span className="block text-[14px] font-semibold text-white">AI ustoz</span>
            <span className="block text-[11.5px] text-white/80 leading-tight">
              Ilova ichida savol bering — darhol javob beradi
            </span>
          </span>
          <span className="text-white/80 text-[18px]">›</span>
        </button>
      )}

      {!guest && (
        <button onClick={() => { haptic('light'); nav('/games'); }} className="w-full games-card-row">
          <span className="w-11 h-11 rounded-2xl grid place-items-center text-[20px] bg-white/20 shrink-0">🎮</span>
          <span className="min-w-0 flex-1 text-left">
            <span className="block text-[14px] font-semibold text-white">So‘z yodlash o‘yinlari</span>
            <span className="block text-[11.5px] text-white/80 leading-tight">O‘yin orqali lug‘atni mustahkamlash</span>
          </span>
          <span className="text-white/80 text-[18px]">›</span>
        </button>
      )}

      {!guest && <YouTubeLessons />}

      {lessons.length === 0 && <Empty text="Hozircha darslar yo'q" />}

      <div className="list">
        {lessons.map((l: any, i: number) => (
          <button
            key={l.id}
            disabled={!l.unlocked}
            onClick={() => { setOpenId(l.id); haptic(); }}
            className={`list-row w-full text-left ${l.unlocked ? '' : 'opacity-55'}`}
          >
            <span
              className={`w-9 h-9 rounded-full grid place-items-center text-[13px] font-semibold flex-none ${
                l.completed ? 'tint-ok text-ok' : l.unlocked ? 'tint-btn text-tg-accent' : 'bg-tg-surface text-tg-hint'
              }`}
            >
              {l.completed ? '✓' : l.unlocked ? i + 1 : '🔒'}
            </span>
            <span className="flex-1 min-w-0">
              <span className="flex items-center gap-2">
                <span className="flex-1 text-[15px] font-medium truncate">{l.title}</span>
                {l.stars > 0 && <span className="text-warn text-[12px] flex-none">{'★'.repeat(l.stars)}</span>}
              </span>
              <span className="flex items-center gap-2 text-[12.5px] text-tg-hint">
                <span className="truncate">{l.module_title || 'Dars'}</span>
                <span className="flex-none">· {l.duration_min} daq</span>
                <span className={`flex-none ${l.overdue ? 'text-bad' : ''}`}>· {fmtDate(l.deadline_at)}</span>
              </span>
            </span>
            <span className="text-tg-hint text-[18px] leading-none flex-none">›</span>
          </button>
        ))}
      </div>
    </div>
  );
}
