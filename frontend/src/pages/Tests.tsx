import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { call, getSupabase } from '../lib/api';
import { useApi, Spinner, Empty, ErrorBox } from '../hooks/useApi';
import { isInTelegram, haptic, notifyHaptic, popup } from '../lib/telegram';

function shuffle<T>(a: T[]): T[] {
  const r = [...a];
  for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; }
  return r;
}

/** savol/variantdagi xom teg va literal belgilarni tozalash */
function cleanQ(v: unknown): string {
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

export default function Tests() {
  const guest = !isInTelegram();
  const [params] = useSearchParams();
  const lessonFilter = params.get('lesson');
  const catalog = useApi<any>(guest ? null : 'catalog');
  const [tests, setTests] = useState<any[]>([]);
  const [loadingTests, setLoadingTests] = useState(!guest);

  const [test, setTest] = useState<any>(null);
  const [attemptId, setAttemptId] = useState<string | null>(null);
  const [questions, setQuestions] = useState<any[]>([]);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [left, setLeft] = useState(0);
  const [warnings, setWarnings] = useState(0);
  const [result, setResult] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [cameraOk, setCameraOk] = useState<boolean | null>(null);
  const [plays, setPlays] = useState(0);
  const [htmlScore, setHtmlScore] = useState<{ score: number; max: number } | null>(null);
  const [htmlFull, setHtmlFull] = useState(false);
  const htmlFrame = useRef<HTMLIFrameElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const finishedRef = useRef(false);

  useEffect(() => {
    if (guest) return;
    setLoadingTests(true);
    getSupabase()
      .then((sb) => sb.from('tests').select('id,title,kind,duration_sec,max_plays,lesson_id').eq('is_active', true))
      .then(({ data }: any) => setTests(data ?? []))
      .catch(() => setTests([]))
      .finally(() => setLoadingTests(false));
  }, [guest]);

  // taymer
  useEffect(() => {
    if (!attemptId || left <= 0) return;
    const t = setInterval(() => setLeft((v) => v - 1), 1000);
    return () => clearInterval(t);
  }, [attemptId]);
  useEffect(() => { if (attemptId && left === 0) submit(true); }, [left]);

  // anti-cheat: copy/paste/contextmenu + tab switch
  useEffect(() => {
    if (!attemptId) return;
    const block = (e: Event) => { e.preventDefault(); return false; };
    const onHide = () => { if (document.hidden) logWarning('visibility_hidden'); };
    const onBlur = () => logWarning('window_blur');
    document.addEventListener('copy', block); document.addEventListener('cut', block);
    document.addEventListener('paste', block); document.addEventListener('contextmenu', block);
    document.addEventListener('visibilitychange', onHide); window.addEventListener('blur', onBlur);
    return () => {
      document.removeEventListener('copy', block); document.removeEventListener('cut', block);
      document.removeEventListener('paste', block); document.removeEventListener('contextmenu', block);
      document.removeEventListener('visibilitychange', onHide); window.removeEventListener('blur', onBlur);
    };
  }, [attemptId]);

  async function logWarning(event: string) {
    if (!attemptId || finishedRef.current) return;
    try {
      const r = await call('proctoring_log', { attemptId, event, detail: { at: new Date().toISOString() } });
      setWarnings(r.warnings);
      notifyHaptic('warning');
      if (r.autoFinish) { popup('3 ogohlantirish! Test avtomatik yakunlandi.'); submit(true); }
      else popup(`⚠️ Diqqat! Ogohlantirish ${r.warnings}/3`);
    } catch {}
  }

  async function start(t: any) {
    setBusy(true);
    try {
      if (!cameraOk && t.kind !== 'html') {
        await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' } });
        setCameraOk(true);
      }
      const a = await call('test_start', { testId: t.id });
      const g = await call('test_get', { testId: t.id });
      if (g.blocked) { popup(`Bu testni allaqachon topshirgansiz (${g.last_score?.score}/${g.last_score?.max}). Qayta topshirish uchun o'qituvchi ruxsati kerak.`); return; }
      setTest({ ...t, ...g.test });
      setHtmlScore(null);
      setHtmlFull(false);
      setAttemptId(a.id);
      setQuestions(shuffle(g.questions ?? []).map((q: any) => ({ ...q, opts: shuffle((q.options ?? []).map((o: string, i: number) => ({ o, i }))) })));
      setAnswers({}); setResult(null); setWarnings(0); setPlays(0); finishedRef.current = false;
      setLeft(g.test?.duration_sec ?? t.duration_sec ?? 600);
      haptic();
    } catch (e: any) { notifyHaptic('error'); popup(e.message ?? 'Kamera ruxsati kerak'); }
    finally { setBusy(false); }
  }

  async function submit(auto = false) {
    if (!attemptId || finishedRef.current) return;
    finishedRef.current = true;
    setBusy(true);
    try {
      const r = test?.kind === 'html'
        ? await call('html_test_submit', {
          attemptId,
          score: htmlScore?.score ?? htmlScore?.max ?? 100,
          max: htmlScore?.max ?? 100,
        })
        : await call('test_submit', { attemptId, answers, autoFinished: auto });
      setResult({ ...r, auto });
      notifyHaptic(r.score / Math.max(1, r.max_score) >= 0.6 ? 'success' : 'error');
      catalog.reload();
    } catch (e: any) { popup(e.message); }
    finally { setBusy(false); setAttemptId(null); setTest(null); setQuestions([]); }
  }

  // HTML test sahifasi natijani postMessage bilan yuboradi
  useEffect(() => {
    if (test?.kind !== 'html' || !attemptId) return;
    const onMsg = (e: MessageEvent) => {
      const d: any = e.data;
      if (!d || d.type !== 'score') return;
      const max = Math.max(1, Number(d.max ?? 100) || 100);
      const score = Math.max(0, Math.min(max, Number(d.score ?? 0) || 0));
      setHtmlScore({ score, max });
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [test?.kind, attemptId]);

  const unlockedLessons = useMemo(
    () => new Set((catalog.data?.lessons ?? []).filter((l: any) => l.unlocked).map((l: any) => l.id)),
    [catalog.data],
  );
  const available = tests.filter((t) => !lessonFilter ? true : t.lesson_id === lessonFilter);

  if (guest) return <Empty text="Testlar Telegram orqali ochiladi" />;

  if (attemptId && test && test.kind === 'html') {
    return (
      <div className="space-y-2">
        <div className="card p-3 flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold truncate">{test.title}</p>
            <p className="text-[11px] text-tg-hint">
              🧩 HTML test{htmlScore ? ` · natija: ${htmlScore.score}/${htmlScore.max}` : ' · topshiring'}
            </p>
          </div>
          <button onClick={() => setHtmlFull(true)} className="chip bg-tg-surface text-[11.5px]">⤢ kattalashtirish</button>
          <button disabled={busy} onClick={() => submit(false)} className="btn-primary px-3 py-2 text-[12.5px] disabled:opacity-50">
            {busy ? '…' : 'Yakunlash'}
          </button>
        </div>
        <div className={`card overflow-hidden ${htmlFull ? 'fixed inset-0 z-40 rounded-none m-0' : ''}`}>
          <iframe
            ref={htmlFrame}
            title={test.title}
            srcDoc={test.html ?? '<p style="font-family:sans-serif;padding:20px">HTML topilmadi</p>'}
            sandbox="allow-scripts allow-forms allow-modals allow-popups"
            className={htmlFull ? 'w-full h-[100dvh] border-0 bg-white' : 'w-full h-[68vh] border-0 bg-white'}
          />
        </div>
        {htmlFull && (
          <button onClick={() => setHtmlFull(false)}
            className="fixed bottom-4 right-4 z-50 btn-primary px-4 py-2 text-[13px] shadow-lg">
            Yopish
          </button>
        )}
        <p className="text-[11px] text-tg-hint text-center">
          Test ichida ishlang — natija avtomatik olinadi. “Yakunlash” bosilganda ball saqlanadi.
        </p>
      </div>
    );
  }

  if (attemptId && test) {
    return (
      <div className="space-y-3">
        <div className="card p-3 flex justify-between items-center sticky top-14 z-10">
          <div>
            <p className="text-sm font-semibold">{test.title}</p>
            <p className="text-[11px] text-tg-hint">{Object.keys(answers).length}/{questions.length} javob berildi</p>
          </div>
          <div className={`chip ${left < 60 ? 'tint-bad text-bad' : 'bg-tg-surface'}`}>
            ⏱ {String(Math.floor(left / 60)).padStart(2, '0')}:{String(left % 60).padStart(2, '0')}
          </div>
        </div>
        {warnings > 0 && <div className="text-[11px] text-warn">⚠️ Ogohlantirishlar: {warnings}/3</div>}

        {test.kind === 'listening' && (
          <div className="card p-3">
            <audio ref={audioRef} src={questions[0]?.audio_url ?? ''} controls
              onPlay={() => setPlays((p) => p + 1)}
              onSeeking={(e) => { const a = e.currentTarget; if (a.currentTime > (test.seek_limit_sec ?? 10)) a.currentTime = 0; }}
              onEnded={() => {}} className="w-full" />
            <p className="text-[11px] text-tg-hint mt-2">Tinglash: {plays}/{test.max_plays} urinish · orqaga surish cheklangan</p>
          </div>
        )}

        {questions.map((q, qi) => (
          <div key={q.id} className="card p-4">
            <p className="text-[17px] font-semibold leading-snug mb-2.5">{qi + 1}. {cleanQ(q.body)}</p>
            <div className="space-y-2">
              {q.opts.map(({ o, i }: any) => (
                <button key={i} onClick={() => { setAnswers((a) => ({ ...a, [q.id]: i })); haptic(); }}
                  className={`w-full text-left text-[15.5px] font-medium leading-snug px-3.5 py-3 rounded-xl ${answers[q.id] === i ? 'bg-tg-btn text-tg-btnText' : 'bg-tg-surface'}`}>
                  {cleanQ(o)}
                </button>
              ))}
            </div>
          </div>
        ))}

        <button disabled={busy} onClick={() => submit(false)} className="btn-primary w-full py-3 disabled:opacity-50">
          {busy ? 'Yuborilmoqda…' : 'Testni yakunlash'}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {result && (
        <div className="card p-4 text-center">
          <p className="text-sm text-tg-hint">{result.auto ? 'Avtomatik yakunlandi' : 'Natija'}</p>
          <p className="text-3xl font-bold my-1">{result.score}/{result.max_score}</p>
          <p className="text-warn">{'★'.repeat(result.stars)}{'☆'.repeat(3 - result.stars)}</p>
          {!result.onTime && <p className="text-[11px] text-bad mt-1">Kech topshirildi — jarima yozildi</p>}
        </div>
      )}

      {loadingTests && <Spinner />}
      {!loadingTests && available.length === 0 && <Empty text="Faol testlar yo'q" />}

      {available.map((t) => {
        const locked = t.lesson_id && !unlockedLessons.has(t.lesson_id);
        return (
          <div key={t.id} className="card p-4 flex justify-between items-center">
            <div>
              <p className="text-sm font-semibold">{t.title}</p>
              <p className="text-[11px] text-tg-hint">
                {t.kind === 'listening' ? '🎧 Tinglash' : t.kind === 'html' ? '🧩 HTML test' : '📝 Test'} · ⏱ {Math.round((t.duration_sec ?? 600) / 60)} daq · 1 urinish
              </p>
            </div>
            <button disabled={locked || busy} onClick={() => start(t)}
              className={`px-3 py-2 rounded-xl text-xs font-semibold ${locked ? 'bg-tg-surface text-tg-hint' : 'btn-primary'}`}>
              {locked ? '🔒' : 'Boshlash'}
            </button>
          </div>
        );
      })}
      <video ref={videoRef} className="hidden" muted playsInline />
      <p className="text-[11px] text-tg-hint text-center">Test davomida kamera tekshiriladi; copy/paste va oyna almashtirish qayd etiladi.</p>
    </div>
  );
}
