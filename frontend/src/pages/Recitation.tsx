import { useEffect, useRef, useState } from 'react';
import { call, fileToBase64, fmtDate } from '../lib/api';
import { useApi, Spinner, Empty, ErrorBox } from '../hooks/useApi';
import { isInTelegram, haptic, notifyHaptic, popup } from '../lib/telegram';

const LIMIT_SEC = 120;

export default function Recitation() {
  const guest = !isInTelegram();
  const { data, loading, error, reload } = useApi<any>(guest ? null : 'recitation_tasks');
  const [taskId, setTaskId] = useState<string>('');
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const recRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunks = useRef<Blob[]>([]);
  const timerRef = useRef<any>(null);

  useEffect(() => () => { stopStream(); if (preview) URL.revokeObjectURL(preview); }, [preview]);

  function stopStream() {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    clearInterval(timerRef.current);
  }

  async function start() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: 640, height: 480 }, audio: true,
      });
      streamRef.current = stream;
      chunks.current = [];
      const rec = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp8,opus', videoBitsPerSecond: 500_000 });
      rec.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
      rec.onstop = () => {
        const b = new Blob(chunks.current, { type: 'video/webm' });
        setBlob(b);
        setPreview(URL.createObjectURL(b));
        stopStream();
      };
      recRef.current = rec;
      rec.start(1000);
      setRecording(true); setSeconds(0); setBlob(null); setPreview(null);
      timerRef.current = setInterval(() => {
        setSeconds((s) => {
          if (s + 1 >= LIMIT_SEC) { rec.stop(); setRecording(false); }
          return s + 1;
        });
      }, 1000);
      haptic();
    } catch { notifyHaptic('error'); popup('Kamera va mikrofon ruxsati kerak'); }
  }

  function stop() { recRef.current?.stop(); setRecording(false); }

  async function send() {
    if (!blob) return;
    setBusy(true);
    try {
      const b64 = await fileToBase64(blob);
      const task: any = (data?.tasks ?? []).find((t: any) => t.id === taskId);
      await call('recitation_submit', {
        taskId: taskId || null, lessonId: task?.lesson_id ?? null,
        videoBase64: b64, mime: 'video/webm', durationSec: seconds,
      });
      notifyHaptic('success');
      popup('Video yuborildi — o\'qituvchi tekshiradi ✅');
      setBlob(null); setPreview(null); reload();
    } catch (e: any) { notifyHaptic('error'); popup(e.message); }
    finally { setBusy(false); }
  }

  if (guest) return <Empty text="Yodlash topshirig'i Telegram orqali ochiladi" />;
  if (loading) return <Spinner />;
  if (error) return <ErrorBox text={error} onRetry={reload} />;

  const tasks = data?.tasks ?? [];
  const mine = data?.mine ?? [];

  return (
    <div className="space-y-3">
      <div className="card p-4 space-y-2">
        <p className="text-sm font-semibold">🎬 Video yodlash</p>
        <p className="text-[11px] text-slate-400">
          Faqat shu yerda yozib olish mumkin (galereyadan yuklash bloklangan). Maksimal {LIMIT_SEC / 60} daqiqa, video avtomatik siqiladi.
        </p>
        <select value={taskId} onChange={(e) => setTaskId(e.target.value)} className="w-full bg-white/10 rounded-xl px-3 py-2 text-sm">
          <option value="">Topshiriqni tanlang…</option>
          {tasks.map((t: any) => <option key={t.id} value={t.id}>{t.title} — {t.lessons?.title ?? ''}</option>)}
        </select>

        {recording ? (
          <div className="text-center py-3">
            <p className="text-rose-400 text-2xl font-bold tabular-nums">● {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</p>
            <button onClick={stop} className="mt-2 px-4 py-2 rounded-xl bg-rose-500/20 text-rose-300 text-sm">Yozishni to'xtatish</button>
          </div>
        ) : (
          <button onClick={start} className="btn-primary w-full py-2.5 text-sm">Kamerani yoqish va yozish</button>
        )}

        {preview && (
          <div className="space-y-2">
            <video src={preview} controls className="w-full rounded-xl" />
            <button disabled={busy} onClick={send} className="btn-primary w-full py-2.5 text-sm disabled:opacity-50">
              {busy ? 'Yuborilmoqda…' : 'O\'qituvchiga yuborish →'}
            </button>
          </div>
        )}
      </div>

      <div className="card p-4">
        <p className="text-xs text-slate-400 mb-2">Yuborilgan videolar</p>
        {mine.length === 0 && <p className="text-xs text-slate-500">Hali yuborilmagan</p>}
        {mine.map((r: any) => (
          <div key={r.id} className="flex justify-between text-xs py-1.5 border-b border-white/5 last:border-0">
            <span>{fmtDate(r.created_at)} · {r.duration_sec}s</span>
            <span className={r.status === 'approved' ? 'text-emerald-400' : r.status === 'rejected' ? 'text-rose-400' : 'text-amber-400'}>
              {r.status === 'approved' ? `${r.score} ball ${'★'.repeat(r.stars ?? 0)}` : r.status === 'rejected' ? 'rad etildi' : 'tekshirilmoqda'}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
