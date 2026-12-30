import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { call, fmtDate, fmtDateTime, timeAgo, fixUrl } from '../lib/api';
import { ProviderPicker, ProviderIcon, copyLink } from '../components/LiveProvider';
import { useApi, Spinner, Empty, ErrorBox } from '../hooks/useApi';
import { haptic, notifyHaptic, popup } from '../lib/telegram';
import LessonsManager from '../components/LessonsManager';
import TestsManager from '../components/TestsManager';
import Leaderboard from '../components/Leaderboard';
import Games from './Games';
import PlanCard from '../components/PlanCard';

import { SubTabs, type Section } from '../components/Sections';
import { panelSections } from '../lib/panelSections';

// 4 ta yirik bo'lim — qolgani ichida (tugmalar ko'payib ketmasin)
const SECTIONS: Section[] = [
  { id: 'check', label: 'Tekshiruv', icon: 'check' },
  { id: 'content', label: 'Darslar', icon: 'book' },
  { id: 'live', label: 'Jonli', icon: 'video' },
  { id: 'people', label: "O'quvchilar", icon: 'people' },
  { id: 'games', label: 'O‘yinlar', icon: 'grid' },
];
const SUBS: Record<string, Section[]> = {
  check: [{ id: 'queue', label: 'Navbat', icon: '' }, { id: 'proctor', label: 'Proktoring', icon: '' }],
  content: [{ id: 'lessons', label: 'Darslar', icon: '' }, { id: 'tests', label: 'Testlar', icon: '' }],
  live: [{ id: 'live', label: 'Jonli dars', icon: '' }, { id: 'polls', label: 'So‘rovnoma', icon: '' }],
  people: [{ id: 'students', label: 'Ro‘yxat', icon: '' }, { id: 'rating', label: 'Reyting', icon: '' }],
};

export default function TeacherPanel() {
  const [sec, setSec] = useState('check');
  const [tab, setTab] = useState('queue');
  const queue = useApi<any>('teacher_queue', {}, { pollMs: 15000 });
  const sessions = useApi<any[]>('teacher_sessions', {}, { pollMs: 20000 });
  const pick = (id: string) => {
    haptic();
    setSec(id);
    const first = SUBS[id]?.[0]?.id;
    if (first) setTab(first);
  };
  // bo'limlar tepada tugma qatori bo'lib chiqmaydi — menyu oynasidan tanlanadi
  useEffect(() => {
    panelSections.publish(SECTIONS, pick);
  });

  return (
    <div className="space-y-3">
      <PlanCard />
      {sec !== 'games' && <SubTabs items={SUBS[sec] ?? []} value={tab} onChange={(v) => { haptic('light'); setTab(v); }} />}
      {sec === 'games' && <Games />}
      {sec !== 'games' && tab === 'queue' && <QueueTab q={queue} />}
      {sec !== 'games' && tab === 'lessons' && <LessonsManager onChanged={queue.reload} />}
      {sec !== 'games' && tab === 'tests' && <TestsManager />}
      {sec !== 'games' && tab === 'rating' && <Leaderboard />}
      {sec !== 'games' && tab === 'live' && <LiveTab s={sessions} />}
      {sec !== 'games' && tab === 'polls' && <PollTab />}
      {sec !== 'games' && tab === 'students' && <StudentsTab />}
      {sec !== 'games' && tab === 'proctor' && <ProctorTab q={queue} />}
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

/* ---------------- so'rovnomalar (ustoz yaratadi, o'quvchi chatda ovoz beradi) ---------------- */
function PollTab() {
  const groups = useApi<any[]>('groups_list', {}, { pollMs: 60000 });
  const [groupId, setGroupId] = useState('');
  const [question, setQuestion] = useState('');
  const [opts, setOpts] = useState<string[]>(['', '']);
  const [busy, setBusy] = useState(false);
  const list = useApi<any>(groupId ? 'poll_list' : null, groupId ? { groupId } : {});

  async function create() {
    if (!question.trim()) return popup('Savolni yozing');
    const options = opts.map((o) => o.trim()).filter(Boolean);
    if (options.length < 2) return popup('Kamida 2 ta variant kiriting');
    if (!groupId) return popup('Guruhni tanlang');
    setBusy(true);
    try {
      await call('poll_create', { groupId, question, options });
      notifyHaptic('success');
      popup('So‘rovnoma yaratildi ✅ O‘quvchilar chatda ovoz beradi');
      setQuestion(''); setOpts(['', '']);
      list.reload();
    } catch (e: any) { popup(e.message); }
    finally { setBusy(false); }
  }

  return (
    <div className="space-y-3">
      <div className="card p-3 space-y-2">
        <p className="text-[15px] font-semibold">Yangi so‘rovnoma</p>
        <select value={groupId} onChange={(e) => setGroupId(e.target.value)}
          className="w-full bg-tg-surface rounded-xl px-3 py-2.5 text-[13px]">
          <option value="">Guruhni tanlang</option>
          {(groups.data ?? []).map((g: any) => <option key={g.id} value={g.id}>{g.name}</option>)}
        </select>
        <input value={question} onChange={(e) => setQuestion(e.target.value)}
          placeholder="Savol (masalan: Bugungi dars sizga foydalimi?)"
          className="w-full bg-tg-surface rounded-xl px-3 py-2.5 text-[14px]" />
        {opts.map((o, i) => (
          <div key={i} className="flex gap-2">
            <input value={o} onChange={(e) => setOpts(opts.map((x, j) => (j === i ? e.target.value : x)))}
              placeholder={`Variant ${i + 1}`} className="flex-1 bg-tg-surface rounded-xl px-3 py-2.5 text-[13px]" />
            {opts.length > 2 && (
              <button onClick={() => setOpts(opts.filter((_, j) => j !== i))} className="icon-btn"
                style={{ width: 38, height: 38, color: 'var(--tg-bad)' }} aria-label="olib tashlash">✕</button>
            )}
          </div>
        ))}
        {opts.length < 6 && (
          <button onClick={() => setOpts([...opts, ''])} className="text-[12.5px] text-tg-accent">
            + variant qo‘shish
          </button>
        )}
        <button onClick={create} disabled={busy}
          className="btn-primary w-full py-3 text-[14px] font-semibold disabled:opacity-50">
          {busy ? 'Yuborilmoqda…' : 'So‘rovnoma yuborish'}
        </button>
      </div>

      {(list.data?.polls ?? []).map((p: any) => (
        <div key={p.id} className="card p-3">
          <p className="text-[14px] font-semibold">{p.question}</p>
          <p className="text-[11.5px] text-tg-hint mb-1.5">Jami {p.total} ovoz · {fmtDateTime(p.created_at)}</p>
          {(p.options ?? []).map((o: string, i: number) => {
            const pct = p.total ? Math.round(((p.counts?.[i] ?? 0) / p.total) * 100) : 0;
            return (
              <div key={i} className="relative flex items-center gap-2 py-1.5 text-[13px]">
                <div className="absolute left-0 top-1 bottom-1 rounded-lg bg-tg-surface" style={{ width: `${pct}%` }} />
                <span className="relative flex-1">{o}</span>
                <span className="relative text-tg-hint text-[12px]">{p.counts?.[i] ?? 0} · {pct}%</span>
              </div>
            );
          })}
        </div>
      ))}
      {groupId && (list.data?.polls ?? []).length === 0 && <Empty text="Bu guruhda so‘rovnoma yo‘q" />}
    </div>
  );
}

/** datetime-local uchun hozirgi vaqt */
function localNow(): string {
  const d = new Date(Date.now() - new Date().getTimezoneOffset() * 60000);
  return d.toISOString().slice(0, 16);
}

/** dars havolasini aniqlash (eski zoom ID ham ishlaydi) */
function roomUrlOf(x: any): string {
  const raw = String(x?.room_url ?? x?.zoom_meeting_id ?? '').trim();
  if (!raw) return '';
  if (/^https?:\/\//i.test(raw)) return raw;
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+/i.test(raw)) return `https://${raw}`;
  if (String(x?.provider ?? '').toLowerCase() === 'zoom' || /^\d{8,}$/.test(raw)) {
    return `https://zoom.us/j/${raw}${x?.zoom_passcode ? `?pwd=${encodeURIComponent(x.zoom_passcode)}` : ''}`;
  }
  return raw;
}
/** havolani Telegram brauzerida ochish */
function openRoom(url: string) {
  const wa: any = (window as any).Telegram?.WebApp;
  if (wa?.openLink) wa.openLink(url); else window.open(url, '_blank');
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
    if (form.provider !== 'jitsi' && !form.roomUrl.trim()) {
      return popup(form.provider === 'zoom'
        ? 'Zoom havolasini yoki ID ni kiriting'
        : form.provider === 'meet' ? 'Google Meet havolasini kiriting' : 'Efir havolasini kiriting');
    }
    setBusy(true);
    try {
      await call('live_save', {
        groupId: form.groupId, title: form.title,
        startsAt: form.startsAt ? new Date(form.startsAt).toISOString() : new Date().toISOString(),
        durationMin: Number(form.durationMin ?? 60),
        provider: form.provider,
        roomUrl: fixUrl(form.roomUrl) || null,
        zoomMeetingId: fixUrl(form.roomUrl) || null,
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
        <p className="text-[15px] font-semibold">Yangi jonli dars</p>
        <select value={form.groupId} onChange={(e) => setForm({ ...form, groupId: e.target.value })}
          className="w-full bg-tg-surface rounded-xl px-3 py-2.5 text-[13px]">
          <option value="">Guruhni tanlang</option>
          {(groups.data ?? []).map((g: any) => <option key={g.id} value={g.id}>{g.name}</option>)}
        </select>
        <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })}
          placeholder="Dars nomi (masalan: Arab tili — 3-mavzu)" className="w-full bg-tg-surface rounded-xl px-3 py-2.5 text-[14px]" />
        <div className="flex gap-2">
          <input type="datetime-local" value={form.startsAt} onChange={(e) => setForm({ ...form, startsAt: e.target.value })}
            className="flex-1 bg-tg-surface rounded-xl px-3 py-2.5 text-[13px]" />
          <input type="number" min={5} value={form.durationMin} onChange={(e) => setForm({ ...form, durationMin: e.target.value })}
            placeholder="daqiqa" className="w-20 bg-tg-surface rounded-xl px-2 py-2.5 text-[13px] text-center" />
        </div>
        <p className="text-[12px] font-semibold text-tg-hint pt-1">Qayerda o‘tkazamiz?</p>
        <ProviderPicker value={form.provider} onChange={(k) => setForm({ ...form, provider: k })} />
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
            className="flex-1 bg-tg-surface rounded-xl px-3 py-2.5 text-[13px]" />
          {form.provider === 'zoom' && (
            <input value={form.zoomPasscode} onChange={(e) => setForm({ ...form, zoomPasscode: e.target.value })}
              placeholder="Parol" className="w-20 bg-tg-surface rounded-xl px-2 py-2.5 text-[13px]" />
          )}
        </div>
        <div className="flex gap-2">
          <button onClick={create} disabled={busy}
            className="btn-primary flex-1 py-3 text-[13.5px] font-semibold disabled:opacity-50">
            {busy ? 'Yaratilmoqda…' : 'Kalendarga qo‘shish'}
          </button>
          <button onClick={() => { setForm({ ...form, startsAt: localNow() }); haptic('light'); }}
            className="btn-ghost px-3 py-3 text-[13px]">🕒 Hozir</button>
        </div>
      </div>

      {sessions.length === 0 && <Empty text="Jonli darslar yo'q" />}
      {sessions.map((x: any) => (
        <div key={x.id} className="card p-3">
          <div className="flex justify-between items-start gap-2">
            <div className="flex items-start gap-2 min-w-0">
              <ProviderIcon k={x.provider} size={38} />
              <div className="min-w-0">
              <p className="text-[14px] font-semibold leading-tight">{x.title}</p>
              <p className="text-[11px] text-tg-hint mb-1">
                {fmtDateTime(x.starts_at)} · {(x.attendance ?? []).length} yozuv
                {x.provider ? ` · ${x.provider === 'jitsi' ? 'ilova ichida' : x.provider}` : ''}
                {x.is_live ? ' · jonli' : ''}
              </p>
              </div>
            </div>
            <div className="flex flex-col items-end gap-1">
              <button onClick={() => remove(x.id)} aria-label="o‘chirish" title="O‘chirish"
                className="icon-btn" style={{ width: 38, height: 38, color: 'var(--tg-bad)' }}>
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M6.5 7l.8 12.1A2 2 0 0 0 9.3 21h5.4a2 2 0 0 0 2-1.9L17.5 7" />
                </svg>
              </button>
            </div>
          </div>
          <div className="flex items-center gap-2 mt-2">
            <button
              onClick={async () => {
                try {
                  await call('live_toggle', { sessionId: x.id, isLive: !x.is_live });
                  notifyHaptic('success');
                  popup(x.is_live ? 'Dars tugadi' : "Dars jonli deb belgilandi — o'quvchilarga xabar ketdi");
                  s.reload();
                } catch (e: any) { popup(e.message); }
              }}
              className={`flex-1 h-11 rounded-xl text-[12.5px] font-semibold flex items-center justify-center gap-1.5 ${
                x.is_live ? 'tint-bad text-bad' : 'tint-ok text-ok'
              }`}>
              <span className={x.is_live ? '' : 'live-dot'} />
              {x.is_live ? 'Darsni tugatish' : 'Efirni boshlash'}
            </button>
            {roomUrlOf(x) ? (
              <>
                <button onClick={() => openRoom(roomUrlOf(x))} className="icon-btn" aria-label="xonani ochish" title="Xonani ochish">
                  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M15 10.5V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2v-3.5l5 3.5V7l-5 3.5z" />
                  </svg>
                </button>
                <button onClick={() => copyLink(roomUrlOf(x))} className="icon-btn" aria-label="havolani nusxalash" title="Nusxalash">
                  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="9" y="9" width="11" height="11" rx="2.5" /><path d="M15 6.5V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h1.5" />
                  </svg>
                </button>
              </>
            ) : (
              <span className="chip tint-warn text-warn text-[11px]">havola yo‘q</span>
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
  // oxirgi faollik — bitta so'rovda (chat_seen)
  const [seen, setSeen] = useState<Record<string, { online: boolean; lastSeen: string | null }>>({});
  const ids = (pupils.data ?? []).map((u: any) => u.id).join(',');
  useEffect(() => {
    if (!ids) return;
    let dead = false;
    call<any>('chat_seen', { userIds: ids.split(',') })
      .then((r) => { if (!dead) setSeen(r?.seen ?? {}); })
      .catch(() => { /* jim */ });
    return () => { dead = true; };
  }, [ids]);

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
            <p className="text-sm font-semibold truncate flex items-center gap-1.5">
              {u.first_name} {u.last_name}
              {seen[u.id]?.online && <span className="w-2 h-2 rounded-full bg-green-500" title="onlayn" />}
            </p>
            <p className="text-[11px] text-tg-hint truncate">
              @{u.username ?? '—'}{u.group ? ` · ${u.group}` : ''}
            </p>
            <p className="text-[11px] truncate">
              {seen[u.id]?.online
                ? <span className="text-green-500 font-medium">● hozir onlayn</span>
                : <span className="text-tg-hint">oxirgi faollik: {timeAgo(seen[u.id]?.lastSeen)}</span>}
              <span className="text-tg-hint"> · obuna {fmtDate(u.subscription_end)}</span>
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
