import { useState } from 'react';
import { call, fmtDate, fmtDateTime } from '../lib/api';
import { useApi, Spinner, Empty, ErrorBox } from '../hooks/useApi';
import { haptic, notifyHaptic, popup } from '../lib/telegram';

const TABS = [
  { id: 'queue', label: 'Tekshiruv' },
  { id: 'lessons', label: 'Darslar' },
  { id: 'live', label: 'Davomat' },
  { id: 'proctor', label: 'Proktoring' },
];

export default function TeacherPanel() {
  const [tab, setTab] = useState('queue');
  const queue = useApi<any>('teacher_queue');
  const lessons = useApi<any[]>('teacher_lessons');
  const sessions = useApi<any[]>('teacher_sessions');

  return (
    <div className="space-y-3">
      <div className="flex gap-1">
        {TABS.map((t) => (
          <button key={t.id} onClick={() => { setTab(t.id); haptic(); }}
            className={`flex-1 py-1.5 rounded-lg text-[11px] ${tab === t.id ? 'bg-sky-500 text-white' : 'bg-white/10'}`}>{t.label}</button>
        ))}
      </div>

      {tab === 'queue' && <QueueTab q={queue} />}
      {tab === 'lessons' && <LessonsTab l={lessons} />}
      {tab === 'live' && <LiveTab s={sessions} />}
      {tab === 'proctor' && <ProctorTab q={queue} />}
    </div>
  );
}

function QueueTab({ q }: any) {
  const [form, setForm] = useState<Record<string, any>>({});
  if (q.loading) return <Spinner />;
  if (q.error) return <ErrorBox text={q.error} onRetry={q.reload} />;
  const recs = q.data?.recitations ?? [];

  async function review(id: string, status: string) {
    const f = form[id] ?? {};
    try {
      await call('teacher_review', { recitationId: id, status, score: Number(f.score ?? 0), stars: Number(f.stars ?? 0), feedback: f.feedback ?? '' });
      notifyHaptic('success'); popup('Baholandi ✅'); q.reload();
    } catch (e: any) { popup(e.message); }
  }

  return (
    <div className="space-y-3">
      {recs.length === 0 && <Empty text="Tekshiruv navbati bo'sh" />}
      {recs.map((r: any) => (
        <div key={r.id} className="card p-3 space-y-2">
          <div className="flex justify-between text-xs">
            <span className="font-semibold">{r.profiles?.first_name} {r.profiles?.last_name}</span>
            <span className="text-slate-400">{fmtDateTime(r.created_at)} · {r.duration_sec}s</span>
          </div>
          <p className="text-[11px] text-slate-400">{r.tasks?.title}</p>
          {r.video_url && <video src={r.video_url} controls className="w-full rounded-lg max-h-56 bg-black" />}
          <div className="flex gap-2">
            <input placeholder="Ball" type="number" className="w-16 bg-white/10 rounded-lg px-2 py-1 text-xs"
              onChange={(e) => setForm({ ...form, [r.id]: { ...(form[r.id] ?? {}), score: e.target.value } })} />
            <input placeholder="★ 1-3" type="number" min={1} max={3} className="w-16 bg-white/10 rounded-lg px-2 py-1 text-xs"
              onChange={(e) => setForm({ ...form, [r.id]: { ...(form[r.id] ?? {}), stars: e.target.value } })} />
            <input placeholder="Izoh" className="flex-1 bg-white/10 rounded-lg px-2 py-1 text-xs"
              onChange={(e) => setForm({ ...form, [r.id]: { ...(form[r.id] ?? {}), feedback: e.target.value } })} />
          </div>
          <div className="flex gap-2">
            <button onClick={() => review(r.id, 'approved')} className="flex-1 py-1.5 rounded-lg bg-emerald-500/20 text-emerald-300 text-xs">Tasdiqlash</button>
            <button onClick={() => review(r.id, 'rejected')} className="flex-1 py-1.5 rounded-lg bg-rose-500/20 text-rose-300 text-xs">Rad etish</button>
          </div>
        </div>
      ))}

      <div className="card p-3">
        <p className="text-xs text-slate-400 mb-2">Oxirgi test natijalari</p>
        {(q.data?.attempts ?? []).map((a: any) => (
          <div key={a.id} className="flex justify-between text-xs py-1.5 border-b border-white/5 last:border-0">
            <span>{a.profiles?.first_name} · {a.tests?.title}</span>
            <span className="text-sky-400">{a.score}/{a.max_score} {a.status === 'auto_finished' && '🚨'}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function LessonsTab({ l }: any) {
  const [form, setForm] = useState<any>({ title: '', deadlineAt: '', videoUrl: '' });
  if (l.loading) return <Spinner />;
  if (l.error) return <ErrorBox text={l.error} onRetry={l.reload} />;

  async function save() {
    if (!form.title) return popup('Nom kiriting');
    try {
      await call('lesson_save', { title: form.title, deadlineAt: form.deadlineAt || null, videoUrl: form.videoUrl || null, durationMin: Number(form.durationMin ?? 30) });
      notifyHaptic('success'); popup('Dars qo\'shildi ✅'); setForm({ title: '', deadlineAt: '', videoUrl: '' }); l.reload();
    } catch (e: any) { popup(e.message); }
  }

  return (
    <div className="space-y-3">
      <div className="card p-3 space-y-2">
        <p className="text-xs text-slate-400">Yangi dars qo'shish</p>
        <input placeholder="Dars nomi" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })}
          className="w-full bg-white/10 rounded-lg px-3 py-2 text-sm" />
        <input placeholder="Video havolasi (mp4)" value={form.videoUrl} onChange={(e) => setForm({ ...form, videoUrl: e.target.value })}
          className="w-full bg-white/10 rounded-lg px-3 py-2 text-xs" />
        <div className="flex gap-2">
          <input type="datetime-local" value={form.deadlineAt} onChange={(e) => setForm({ ...form, deadlineAt: e.target.value })}
            className="flex-1 bg-white/10 rounded-lg px-2 py-2 text-xs" />
          <button onClick={save} className="btn-primary px-3 text-xs">Qo'shish</button>
        </div>
      </div>
      {(l.data ?? []).map((x: any) => (
        <div key={x.id} className="card p-3 flex justify-between text-xs">
          <div>
            <p className="font-semibold text-sm">{x.title}</p>
            <p className="text-slate-400">Muddat: {fmtDate(x.deadline_at)} · {(x.tasks ?? []).length} vazifa</p>
          </div>
          <span className="text-slate-500">#{x.order_index}</span>
        </div>
      ))}
    </div>
  );
}

function LiveTab({ s }: any) {
  if (s.loading) return <Spinner />;
  if (s.error) return <ErrorBox text={s.error} onRetry={s.reload} />;
  const sessions = s.data ?? [];
  if (!sessions.length) return <Empty text="Jonli darslar yo'q" />;

  async function waive(a: any) {
    try {
      await call('teacher_waive', { attendanceId: a.id, studentId: a.student_id });
      notifyHaptic('success'); popup('Jarima bekor qilindi'); s.reload();
    } catch (e: any) { popup(e.message); }
  }

  return (
    <div className="space-y-3">
      {sessions.map((x: any) => (
        <div key={x.id} className="card p-3">
          <p className="text-sm font-semibold">{x.title}</p>
          <p className="text-[11px] text-slate-400 mb-2">{fmtDateTime(x.starts_at)} · {(x.attendance ?? []).length} yozuv</p>
          {(x.attendance ?? []).map((a: any) => (
            <div key={a.id} className="flex items-center justify-between text-xs py-1">
              <span>{a.profiles?.first_name} {a.profiles?.last_name}</span>
              <span className="flex items-center gap-2">
                <span className={
                  a.status === 'present' ? 'text-emerald-400' : a.status === 'late' ? 'text-amber-400' : 'text-rose-400'}>
                  {a.status} · {a.duration_minutes} daq{a.penalty_points ? ` · −${a.penalty_points}` : ''}
                </span>
                {(a.penalty_points > 0) && <button onClick={() => waive(a)} className="text-sky-400">bekor qilish</button>}
              </span>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

function ProctorTab({ q }: any) {
  if (q.loading) return <Spinner />;
  const logs = q.data?.proctoring ?? [];
  return (
    <div className="space-y-2">
      {logs.length === 0 && <Empty text="Proktoring hodisalari yo'q" />}
      {logs.map((l: any) => (
        <div key={l.id} className="card p-3 text-xs flex justify-between">
          <div>
            <p className="font-semibold text-amber-300">{l.event}</p>
            <p className="text-slate-400">{l.profiles?.first_name} {l.profiles?.last_name}</p>
          </div>
          <span className="text-slate-500">{fmtDateTime(l.created_at)}</span>
        </div>
      ))}
    </div>
  );
}
