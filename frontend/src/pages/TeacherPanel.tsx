import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { call, fmtDate, fmtDateTime } from '../lib/api';
import { useApi, Spinner, Empty, ErrorBox } from '../hooks/useApi';
import { haptic, notifyHaptic, popup } from '../lib/telegram';
import LessonsManager from '../components/LessonsManager';
import TestsManager from '../components/TestsManager';
import Leaderboard from '../components/Leaderboard';

const TABS = [
  { id: 'queue', label: '✅ Tekshiruv' },
  { id: 'lessons', label: '📚 Darslar' },
  { id: 'tests', label: '📝 Testlar' },
  { id: 'rating', label: '🏆 Reyting' },
  { id: 'live', label: '🎥 Davomat' },
  { id: 'students', label: '👥 O\'quvchilar' },
  { id: 'proctor', label: '🚨 Proktoring' },
];

export default function TeacherPanel() {
  const [tab, setTab] = useState('queue');
  const queue = useApi<any>('teacher_queue', {}, { pollMs: 15000 });
  const sessions = useApi<any[]>('teacher_sessions', {}, { pollMs: 20000 });

  return (
    <div className="space-y-3">
      <div className="flex gap-1 overflow-x-auto no-scrollbar">
        {TABS.map((t) => (
          <button key={t.id} onClick={() => { setTab(t.id); haptic(); }}
            className={`whitespace-nowrap flex-1 px-2 py-1.5 rounded-lg text-[11px] ${tab === t.id ? 'bg-tg-btn text-tg-btnText' : 'bg-tg-surface'}`}>
            {t.label}
          </button>
        ))}
      </div>
      {tab === 'queue' && <QueueTab q={queue} />}
      {tab === 'lessons' && <LessonsManager onChanged={queue.reload} />}
      {tab === 'tests' && <TestsManager />}
      {tab === 'rating' && <Leaderboard />}
      {tab === 'live' && <LiveTab s={sessions} />}
      {tab === 'students' && <StudentsTab />}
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
      await call('teacher_review', {
        recitationId: id, status,
        score: Number(f.score ?? 0), stars: Number(f.stars ?? (status === 'approved' ? 1 : 0)),
        feedback: f.feedback ?? '',
      });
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
            <span className="text-tg-hint">{fmtDateTime(r.created_at)} · {r.duration_sec}s</span>
          </div>
          <p className="text-[11px] text-tg-hint">{r.tasks?.title}</p>
          {r.video_url && <video src={r.video_url} controls className="w-full rounded-lg max-h-56 bg-black" />}
          <div className="flex gap-2">
            <input placeholder="Ball" type="number" className="w-16 bg-tg-surface rounded-lg px-2 py-1 text-xs"
              onChange={(e) => setForm({ ...form, [r.id]: { ...(form[r.id] ?? {}), score: e.target.value } })} />
            <input placeholder="★1-3" type="number" min={1} max={3} className="w-16 bg-tg-surface rounded-lg px-2 py-1 text-xs"
              onChange={(e) => setForm({ ...form, [r.id]: { ...(form[r.id] ?? {}), stars: e.target.value } })} />
            <input placeholder="Izoh" className="flex-1 bg-tg-surface rounded-lg px-2 py-1 text-xs"
              onChange={(e) => setForm({ ...form, [r.id]: { ...(form[r.id] ?? {}), feedback: e.target.value } })} />
          </div>
          <div className="flex gap-2">
            <button onClick={() => review(r.id, 'approved')} className="flex-1 py-1.5 rounded-lg tint-ok text-ok text-xs">Tasdiqlash</button>
            <button onClick={() => review(r.id, 'rejected')} className="flex-1 py-1.5 rounded-lg tint-bad text-bad text-xs">Rad etish</button>
          </div>
        </div>
      ))}
      <div className="card p-3">
        <p className="text-xs text-tg-hint mb-2">Oxirgi test natijalari</p>
        {(q.data?.attempts ?? []).length === 0 && <p className="text-xs text-tg-hint">Hali yo'q</p>}
        {(q.data?.attempts ?? []).map((a: any) => (
          <div key={a.id} className="flex justify-between text-xs py-1.5 border-b border-tg-line last:border-0">
            <span>{a.profiles?.first_name} · {a.tests?.title}</span>
            <span className="text-tg-accent">{a.score}/{a.max_score} {a.status === 'auto_finished' && '🚨'}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function LiveTab({ s }: any) {
  const groups = useApi<any[]>('groups_list', {}, { pollMs: 60000 });
  const [form, setForm] = useState<any>({
    groupId: '', title: '', startsAt: '', durationMin: 60,
    provider: 'jitsi', roomUrl: '', zoomPasscode: '',
  });
  const [busy, setBusy] = useState(false);

  async function create() {
    if (!form.title.trim()) return popup('Dars nomini kiriting');
    if (!form.groupId) return popup('Guruhni tanlang');
    setBusy(true);
    try {
      await call('live_save', {
        groupId: form.groupId, title: form.title,
        startsAt: form.startsAt ? new Date(form.startsAt).toISOString() : new Date().toISOString(),
        durationMin: Number(form.durationMin ?? 60),
        provider: form.provider,
        roomUrl: form.roomUrl || null,
        zoomMeetingId: form.roomUrl || null,
        zoomPasscode: form.zoomPasscode || null,
      });
      notifyHaptic('success');
      popup(form.provider === 'jitsi'
        ? "Jonli dars yaratildi ✅ Xona avtomatik ochildi — o'quvchilar ilova ichida qo'shiladi"
        : 'Jonli dars rejalashtirildi ✅');
      setForm({ groupId: form.groupId, title: '', startsAt: '', durationMin: 60, provider: form.provider, roomUrl: '', zoomPasscode: '' });
      s.reload();
    } catch (e: any) { popup(e.message); }
    finally { setBusy(false); }
  }

  async function remove(id: string) {
    try { await call('live_delete', { sessionId: id }); notifyHaptic('success'); popup("O'chirildi"); s.reload(); }
    catch (e: any) { popup(e.message); }
  }

  if (s.loading) return <Spinner />;
  if (s.error) return <ErrorBox text={s.error} onRetry={s.reload} />;
  const sessions = s.data ?? [];

  async function waive(a: any) {
    try { await call('teacher_waive', { attendanceId: a.id, studentId: a.student_id }); notifyHaptic('success'); popup('Jarima bekor qilindi'); s.reload(); }
    catch (e: any) { popup(e.message); }
  }

  return (
    <div className="space-y-3">
      <div className="card p-3 space-y-2">
        <p className="text-xs text-tg-hint">Yangi jonli dars</p>
        <select value={form.groupId} onChange={(e) => setForm({ ...form, groupId: e.target.value })}
          className="w-full bg-tg-surface rounded-lg px-2 py-2 text-xs">
          <option value="">Guruhni tanlang</option>
          {(groups.data ?? []).map((g: any) => <option key={g.id} value={g.id}>{g.name}</option>)}
        </select>
        <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })}
          placeholder="Dars nomi (masalan: Arab tili — 3-mavzu)" className="w-full bg-tg-surface rounded-lg px-3 py-2 text-sm" />
        <div className="flex gap-2">
          <input type="datetime-local" value={form.startsAt} onChange={(e) => setForm({ ...form, startsAt: e.target.value })}
            className="flex-1 bg-tg-surface rounded-lg px-2 py-2 text-xs" />
          <input type="number" min={5} value={form.durationMin} onChange={(e) => setForm({ ...form, durationMin: e.target.value })}
            placeholder="daqiqa" className="w-20 bg-tg-surface rounded-lg px-2 py-2 text-xs" />
        </div>
        <div className="grid grid-cols-4 gap-1.5">
          {[
            { k: 'jitsi', t: 'Ilova ichida', i: '🎥' },
            { k: 'meet', t: 'Meet', i: '📹' },
            { k: 'zoom', t: 'Zoom', i: '🟦' },
            { k: 'youtube', t: 'YouTube', i: '▶️' },
          ].map((pr) => (
            <button key={pr.k} onClick={() => setForm({ ...form, provider: pr.k })}
              className={`rounded-xl py-2 text-[11px] font-medium flex flex-col items-center gap-1 ${
                form.provider === pr.k ? 'bg-tg-btn text-tg-btnText' : 'bg-tg-surface text-tg-hint'
              }`}>
              <span className="text-[15px] leading-none">{pr.i}</span>{pr.t}
            </button>
          ))}
        </div>
        {form.provider === 'jitsi' ? (
          <p className="text-[11px] text-tg-hint">
            Xona avtomatik yaratiladi (meet.jit.si) — o‘quvchi ilovadan chiqmasdan video darsga kiradi.
            Xohlasangiz o‘z Jitsi havolangizni qo‘yishingiz mumkin.
          </p>
        ) : null}
        <div className="flex gap-2">
          <input value={form.roomUrl} onChange={(e) => setForm({ ...form, roomUrl: e.target.value })}
            placeholder={form.provider === 'jitsi' ? 'Jitsi havolasi (ixtiyoriy — avtomatik yaratiladi)'
              : form.provider === 'zoom' ? 'Zoom havolasi yoki ID'
                : form.provider === 'meet' ? 'https://meet.google.com/…'
                  : 'https://youtube.com/live/…'}
            className="flex-1 bg-tg-surface rounded-lg px-2 py-2 text-xs" />
          {form.provider === 'zoom' && (
            <input value={form.zoomPasscode} onChange={(e) => setForm({ ...form, zoomPasscode: e.target.value })}
              placeholder="Parol" className="w-20 bg-tg-surface rounded-lg px-2 py-2 text-xs" />
          )}
        </div>
        <button onClick={create} disabled={busy} className="btn-primary w-full py-2 text-sm disabled:opacity-50">
          {busy ? '⏳' : 'Rejalashtirish'}
        </button>
      </div>

      {sessions.length === 0 && <Empty text="Jonli darslar yo'q" />}
      {sessions.map((x: any) => (
        <div key={x.id} className="card p-3">
          <div className="flex justify-between items-start gap-2">
            <div>
              <p className="text-sm font-semibold">{x.title}</p>
              <p className="text-[11px] text-tg-hint mb-1">
                {fmtDateTime(x.starts_at)} · {(x.attendance ?? []).length} yozuv
                {x.provider ? ` · ${x.provider === 'jitsi' ? 'ilova ichida' : x.provider}` : ''}
                {x.is_live ? ' · 🔴 jonli' : ''}
              </p>
            </div>
            <div className="flex flex-col items-end gap-1">
              <button onClick={() => remove(x.id)} className="text-[11px] px-2 py-1 rounded tint-bad text-bad">o'chirish</button>
            </div>
          </div>
          <div className="flex gap-2 mt-1.5">
            <button
              onClick={async () => {
                try {
                  await call('live_toggle', { sessionId: x.id, isLive: !x.is_live });
                  notifyHaptic('success');
                  popup(x.is_live ? 'Dars tugadi' : "Dars jonli deb belgilandi — o'quvchilarga xabar ketdi");
                  s.reload();
                } catch (e: any) { popup(e.message); }
              }}
              className={`flex-1 py-1.5 rounded-lg text-[11.5px] font-medium ${
                x.is_live ? 'tint-bad text-bad' : 'tint-ok text-ok'
              }`}>
              {x.is_live ? '⏹ Darsni tugatish' : '🔴 Jonli efirni boshlash'}
            </button>
            {(x.room_url || x.zoom_meeting_id) && (
              <button
                onClick={() => {
                  const raw = String(x.room_url ?? x.zoom_meeting_id ?? '').trim();
                  const url = /^https?:\/\//i.test(raw) ? raw : `https://zoom.us/j/${raw}`;
                  const wa: any = (window as any).Telegram?.WebApp;
                  if (wa?.openLink) wa.openLink(url); else window.open(url, '_blank');
                }}
                className="flex-1 py-1.5 rounded-lg text-[11.5px] font-medium bg-tg-surface text-tg-accent">
                🎥 Xonani ochish
              </button>
            )}
          </div>
          {(x.attendance ?? []).length === 0 && <p className="text-[11px] text-tg-hint">Davomat yo'q</p>}
          {(x.attendance ?? []).map((a: any) => (
            <div key={a.id} className="flex items-center justify-between text-xs py-1">
              <span>{a.profiles?.first_name} {a.profiles?.last_name}</span>
              <span className="flex items-center gap-2">
                <span className={a.status === 'present' ? 'text-ok' : a.status === 'late' ? 'text-warn' : 'text-bad'}>
                  {a.status} · {a.duration_minutes} daq{a.penalty_points ? ` · −${a.penalty_points}` : ''}
                </span>
                {a.penalty_points > 0 && <button onClick={() => waive(a)} className="text-tg-accent">bekor qilish</button>}
              </span>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

function StudentsTab() {
  const pupils = useApi<any[]>('teacher_students', {}, { pollMs: 30000 });
  const nav = useNavigate();
  if (pupils.loading) return <Spinner />;
  if (pupils.error) return <ErrorBox text={pupils.error} onRetry={pupils.reload} />;
  const list = (pupils.data ?? []).filter((u: any) => u.role === 'student');
  if (!list.length) return <Empty text="O'quvchilar yo'q — ular botga kirganda paydo bo'ladi" />;

  async function dm(u: any) {
    try { await call('chat_dm_open', { userId: u.id }); haptic(); nav('/chat'); }
    catch (e: any) { notifyHaptic('error'); popup(e.message); }
  }

  return (
    <div className="space-y-2">
      {list.map((u: any) => (
        <div key={u.id} className="card p-3 flex items-center gap-2">
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold truncate">{u.first_name} {u.last_name}</p>
            <p className="text-[11px] text-tg-hint truncate">
              @{u.username ?? '—'}{u.group ? ` · ${u.group}` : ''} · obuna {fmtDate(u.subscription_end)}
            </p>
          </div>
          <button onClick={() => dm(u)} className="px-2 py-1 rounded-lg tint-btn text-tg-accent text-[11px]">💬 yozish</button>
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
            <p className="font-semibold text-warn">{l.event}</p>
            <p className="text-tg-hint">{l.profiles?.first_name} {l.profiles?.last_name}</p>
          </div>
          <span className="text-tg-hint">{fmtDateTime(l.created_at)}</span>
        </div>
      ))}
    </div>
  );
}
