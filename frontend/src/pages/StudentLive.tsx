import { useEffect, useState } from 'react';
import { call, fmtDateTime } from '../lib/api';
import { useApi, Spinner, Empty, ErrorBox } from '../hooks/useApi';
import { isInTelegram, haptic, notifyHaptic, popup } from '../lib/telegram';

const STATUS: Record<string, { label: string; cls: string }> = {
  present: { label: 'Keldi ✅', cls: 'bg-emerald-500/20 text-emerald-300' },
  late: { label: 'Kechikdi ⚠️', cls: 'bg-amber-500/20 text-amber-300' },
  absent: { label: 'Kelmadi ❌', cls: 'bg-rose-500/20 text-rose-300' },
};

export default function StudentLive() {
  const guest = !isInTelegram();
  const { data, loading, error, reload } = useApi<any[]>(guest ? null : 'live_list');
  const [active, setActive] = useState<{ id: string; startedAt: number } | null>(null);
  const [now, setNow] = useState(Date.now());
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  async function join(s: any) {
    setBusy(true);
    try {
      await call('live_join', { sessionId: s.id });
      setActive({ id: s.id, startedAt: Date.now() });
      notifyHaptic('success');
      popup('Darsga qo\'shildingiz. Zoom havolasi ochilmoqda…');
      if (s.zoom_meeting_id) window.open(`https://zoom.us/j/${s.zoom_meeting_id}`, '_blank');
      reload();
    } catch (e: any) { notifyHaptic('error'); popup(e.message); }
    finally { setBusy(false); }
  }

  async function leave(s: any) {
    setBusy(true);
    try {
      const r = await call('live_leave', { sessionId: s.id });
      notifyHaptic(r.penalty ? 'warning' : 'success');
      popup(`Chiqdingiz. Davomat: ${r.status} · ${r.durationMinutes} daq${r.penalty ? ` · jarima ${r.penalty} ball` : ''}`);
      setActive(null);
      reload();
    } catch (e: any) { notifyHaptic('error'); popup(e.message); }
    finally { setBusy(false); }
  }

  if (guest) return <Empty text="Jonli darslar Telegram orqali ochiladi" />;
  if (loading) return <Spinner />;
  if (error) return <ErrorBox text={error} onRetry={reload} />;
  const sessions = data ?? [];
  if (!sessions.length) return <Empty text="Jonli darslar rejalashtirilmagan" />;

  return (
    <div className="space-y-3">
      <p className="text-[11px] text-slate-400">
        Davomat: 0–10 daq kirdi = <b className="text-emerald-300">keldi</b>, 10–20 daq = <b className="text-amber-300">kechikdi</b> (jarima),
        20 daqdan keyin kirish yopiladi; 30 daqdan kam qatnashish = <b className="text-rose-300">kelmadi</b>.
      </p>
      {sessions.map((s) => {
        const start = new Date(s.starts_at).getTime();
        const minutesLate = Math.floor((now - start) / 60000);
        const open = minutesLate >= -15 && minutesLate <= s.late_window;
        const isActive = active?.id === s.id;
        const inRoom = isActive && active ? Math.floor((now - active.startedAt) / 60000) : 0;
        return (
          <div key={s.id} className="card p-4 space-y-2">
            <div className="flex justify-between">
              <p className="font-semibold text-sm">{s.title}</p>
              <span className="text-[11px] text-slate-400">{fmtDateTime(s.starts_at)}</span>
            </div>
            <div className="flex gap-3 text-[11px] text-slate-400">
              <span>⏱ {s.duration_min} daq</span>
              {s.my_attendance?.status && (
                <span className={`chip ${STATUS[s.my_attendance.status]?.cls}`}>{STATUS[s.my_attendance.status]?.label}</span>
              )}
            </div>
            {isActive ? (
              <div className="space-y-2">
                <div className="text-emerald-300 text-xs">🔴 Darsda: {inRoom} daqiqa</div>
                <button disabled={busy} onClick={() => leave(s)} className="w-full py-2 rounded-xl bg-rose-500/20 text-rose-300 text-sm">Darsdan chiqish</button>
              </div>
            ) : s.my_attendance?.status && s.my_attendance.status !== 'absent' ? (
              <div className="text-xs text-slate-400">Qatnashdingiz: {s.my_attendance.duration_minutes} daq</div>
            ) : (
              <button
                disabled={!open || busy} onClick={() => join(s)}
                className={`w-full py-2 rounded-xl text-sm font-semibold ${open ? 'btn-primary' : 'bg-white/5 text-slate-500'}`}
              >
                {open ? (minutesLate > s.present_window ? 'Kechikib qo\'shilish' : 'Darsga qo\'shilish') : 'Kirish oynasi yopiq'}
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}
