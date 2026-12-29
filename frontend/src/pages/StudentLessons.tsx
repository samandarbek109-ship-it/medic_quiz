import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { call, guestCatalog, fmtDate } from '../lib/api';
import { useApi, Spinner, Empty, ErrorBox } from '../hooks/useApi';
import { isInTelegram, haptic, notifyHaptic, popup } from '../lib/telegram';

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
        <button onClick={() => { setOpenId(null); haptic(); }} className="text-xs text-sky-400">← Darslar ro'yxati</button>
        <div className="card p-4">
          <p className="text-[11px] text-slate-400">{lesson.module_title}</p>
          <h2 className="font-bold text-lg">{lesson.title}</h2>
          <p className="text-sm text-slate-400 mt-1">{lesson.description || 'Tavsif kiritilmagan'}</p>
          <div className="flex gap-2 text-[11px] mt-2 text-slate-400">
            <span>⏱ {lesson.duration_min} daq</span>
            <span>📅 {fmtDate(lesson.deadline_at)}</span>
            {lesson.stars > 0 && <span className="text-amber-400">{'★'.repeat(lesson.stars)}{'☆'.repeat(3 - lesson.stars)}</span>}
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
              <span className="text-slate-400">Ko'rilgan: <b className="text-sky-400">{watched}%</b></span>
              <div className="flex-1 h-1.5 bg-white/10 rounded-full overflow-hidden">
                <div className="h-full bg-sky-500" style={{ width: `${watched}%` }} />
              </div>
              {[1, 1.25, 1.5, 2].map((s) => (
                <button key={s} onClick={() => { if (videoRef.current) videoRef.current.playbackRate = s; setSpeed(s); haptic(); }}
                  className={`px-2 py-0.5 rounded ${speed === s ? 'bg-sky-500 text-white' : 'bg-white/10'}`}>{s}x</button>
              ))}
            </div>
          </div>
        ) : (
          <div className="card p-6 text-center text-sm text-slate-400">🎬 Video hali yuklanmagan (o'qituvchi joylaydi)</div>
        )}

        {lesson.pdf_url && (
          <a href={lesson.pdf_url} target="_blank" rel="noreferrer" className="card p-3 flex items-center justify-between text-sm">
            <span>📄 Dars materiali (PDF)</span><span className="text-sky-400">Yuklab olish ↓</span>
          </a>
        )}

        {task && (
          <div className="card p-4 space-y-2">
            <p className="text-xs text-slate-400">Vazifa</p>
            <p className="font-semibold text-sm">{task.title}</p>
            <p className="text-[11px] text-slate-400">Muddat: {fmtDate(task.deadline_at)} · Maks: {task.max_score} ball</p>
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
        {guest && <div className="card p-3 text-xs text-slate-400">Mehmon rejimi: yakunlash uchun ilovani Telegram orqali oching.</div>}
      </div>
    );
  }

  const lessons = cat?.lessons ?? [];
  const total = cat?.total ?? 0;
  const done = cat?.completed ?? 0;

  return (
    <div className="space-y-3">
      <div className="card p-4">
        <div className="flex justify-between text-sm mb-2">
          <span className="font-semibold">Kurs progressi</span>
          <span className="text-sky-400">{done}/{total}</span>
        </div>
        <div className="h-2 bg-white/10 rounded-full overflow-hidden">
          <div className="h-full bg-sky-500 transition-all" style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
        </div>
        <p className="text-[11px] text-slate-400 mt-2">Darslar ketma-ket ochiladi: oldingi dars yakunlangach keyingisi ochiladi.</p>
      </div>

      {lessons.length === 0 && <Empty text="Hozircha darslar yo'q" />}

      {lessons.map((l: any) => (
        <button
          key={l.id} disabled={!l.unlocked} onClick={() => { setOpenId(l.id); haptic(); }}
          className={`card w-full text-left p-4 flex gap-3 ${l.unlocked ? '' : 'opacity-50'}`}
        >
          <div className="text-2xl">{!l.unlocked ? '🔒' : l.completed ? '✅' : '▶️'}</div>
          <div className="flex-1 min-w-0">
            <p className="text-[11px] text-slate-400">{l.module_title}</p>
            <p className="font-semibold text-sm truncate">{l.title}</p>
            <div className="flex gap-3 text-[11px] text-slate-400 mt-1">
              <span>⏱ {l.duration_min} daq</span>
              <span className={l.overdue ? 'text-rose-400' : ''}>📅 {fmtDate(l.deadline_at)}</span>
              {l.stars > 0 && <span className="text-amber-400">{'★'.repeat(l.stars)}</span>}
            </div>
          </div>
        </button>
      ))}
    </div>
  );
}
