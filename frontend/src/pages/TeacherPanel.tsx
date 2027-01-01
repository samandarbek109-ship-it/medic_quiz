import { useEffect, useRef, useState } from 'react';
import { call, fmtDate, fmtDateTime, fixUrl, fmtSum, avatarUrl, getAsUser } from '../lib/api';
import { ProviderPicker, ProviderIcon, copyLink } from '../components/LiveProvider';
import { useApi, Spinner, Empty, ErrorBox } from '../hooks/useApi';
import { haptic, notifyHaptic, popup, confirmPopup } from '../lib/telegram';
import LessonsManager from '../components/LessonsManager';
import TestsManager from '../components/TestsManager';
import PlanCard from '../components/PlanCard';
import YouTubeLessons from '../components/YouTubeLessons';

import { SubTabs, type Section } from '../components/Sections';
import { panelSections } from '../lib/panelSections';

/* ---------------- USTOZ: sozlamalar faqat ----------------
   O'quvchilarning har bir harakati (savol-javob, faollik, reyting) bu yerda
   ko'rinmaydi — ustozni chalg'itmaydi. Faqat boshqaruv + shaxsiy sozlamalar:
   darslar, testlar, jonli dars, so'rovnoma va sozlamalar (guruh, narx, havola). */
const SECTIONS: Section[] = [
  { id: 'lessons', label: 'Darslar', icon: 'book' },
  { id: 'tests', label: 'Testlar', icon: 'check' },
  { id: 'live', label: 'Jonli', icon: 'video' },
  { id: 'polls', label: 'So‘rovnoma', icon: 'grid' },
  { id: 'qa', label: 'Savol-javob', icon: 'chat' },
  { id: 'tasks', label: 'Topshiriqlar', icon: 'star' },
  { id: 'helpers', label: 'Yordamchilar', icon: 'people' },
  { id: 'settings', label: 'Sozlamalar', icon: 'person' },
];

export default function TeacherPanel() {
  const [sec, setSec] = useState('lessons');
  const sessions = useApi<any[]>('teacher_sessions', {}, { pollMs: 20000 });
  const pick = (id: string) => {
    haptic();
    setSec(id);
  };
  useEffect(() => {
    panelSections.publish(SECTIONS, pick);
  });

  return (
    <div className="space-y-3">
      {/* to'lov holati — ustozga darhol ko'rinib turadi */}
      <TolovCard onNavigate={setSec} />
      <PlanCard />
      {sec === 'lessons' && <LessonsManager />}
      {sec === 'tests' && <TestsManager />}
      {sec === 'live' && <LiveTab s={sessions} />}
      {sec === 'polls' && <PollTab />}
      {sec === 'qa' && <QaTab />}
      {sec === 'tasks' && <TasksTab />}
      {sec === 'helpers' && <HelpersTab />}
      {sec === 'settings' && <SettingsTab />}
    </div>
  );
}

/* ---------------- to'lov holati — eng muhim ma'lumotlar sodda ko'rinishda ---------------- */
function TolovCard({ onNavigate }: { onNavigate: (sec: string) => void }) {
  const course = useApi<any>('teacher_course_get', {}, { pollMs: 60000 });
  const groups = useApi<any[]>('groups_list', {}, { pollMs: 60000 });
  const stats = useApi<any>('teacher_stats', {}, { pollMs: 60000 });

  const price = course.data?.price_uzs ?? 0;
  const fallbackCount = (groups.data ?? []).reduce((s: number, g: any) => s + (g.group_members ?? []).length, 0);
  const studentCount = stats.data?.total_students ?? fallbackCount;
  const paid = Number(stats.data?.paid_students ?? 0);
  const unpaid = Number(stats.data?.unpaid_students ?? 0);
  const revenue = Number(stats.data?.revenue ?? 0) || studentCount * price;

  return (
    <div className="card p-4">
      <p className="text-sm font-semibold mb-3">💳 To'lov holati</p>
      <div className="grid grid-cols-3 gap-2">
        <div className="tint-ok rounded-xl p-3 text-center">
          <p className="text-[11px] text-tg-hint">Oylik narx</p>
          <p className="text-[15px] font-bold text-tg-accent tabular">{price ? `${price.toLocaleString()} so'm` : '—'}</p>
        </div>
        <div className="tint-btn rounded-xl p-3 text-center">
          <p className="text-[11px] text-tg-hint">O'quvchilar</p>
          <p className="text-[15px] font-bold tabular">{studentCount || '—'}</p>
        </div>
        <div className="tint-warn rounded-xl p-3 text-center">
          <p className="text-[11px] text-tg-hint">Tushum</p>
          <p className="text-[15px] font-bold text-tg-accent tabular">{revenue ? `${revenue.toLocaleString()} so'm` : '—'}</p>
        </div>
      </div>
      {/* to'lagan / to'lamagan — aniq ko'rinadi */}
      <div className="flex gap-2 mt-2">
        <div className="flex-1 rounded-xl tint-ok py-2 text-center">
          <p className="text-[11px] text-tg-hint">To‘lagan</p>
          <p className="text-[14px] font-bold text-ok tabular">{paid}</p>
        </div>
        <div className="flex-1 rounded-xl tint-bad py-2 text-center">
          <p className="text-[11px] text-tg-hint">To‘lamagan</p>
          <p className="text-[14px] font-bold text-bad tabular">{unpaid}</p>
        </div>
        <div className="flex-1 rounded-xl bg-tg-surface py-2 text-center">
          <p className="text-[11px] text-tg-hint">Kutilgan</p>
          <p className="text-[14px] font-bold tabular">{unpaid && price ? fmtSum(unpaid * price) : '—'}</p>
        </div>
      </div>
      <div className="flex gap-2 mt-3">
        <button onClick={() => { haptic('light'); onNavigate('settings'); }} className="btn-ghost flex-1 py-2 text-[12.5px]">
           Narxni o'zgartirish
        </button>
        <button onClick={() => { haptic('light'); onNavigate('settings'); }} className="btn-ghost flex-1 py-2 text-[12.5px]">
          Guruhlar
        </button>
      </div>
    </div>
  );
}

/* ---------------- SOZLAMALAR: guruhlar · kurs narxi · shaxsiy havola ---------------- */
function SettingsTab() {
  const groups = useApi<any[]>('groups_list', {}, { pollMs: 30000 });
  const [openGroups, setOpenGroups] = useState(false);
  const [price, setPrice] = useState('');
  const [priceBusy, setPriceBusy] = useState(false);
  const [link, setLink] = useState<string>('');
  const [linkBusy, setLinkBusy] = useState(false);
  const course = useApi<any>('teacher_course_get', {}, { pollMs: 60000 });

  useEffect(() => {
    if (course.data) setPrice(String(course.data.price_uzs ?? 0));
  }, [course.data]);

  async function savePrice() {
    setPriceBusy(true);
    try {
      await call('teacher_course_set', { price_uzs: Math.max(0, Math.round(Number(price) || 0)) });
      notifyHaptic('success');
      popup('Kurs narxi saqlandi ✅');
      course.reload();
    } catch (e: any) { popup(e.message); }
    finally { setPriceBusy(false); }
  }

  async function getLink() {
    setLinkBusy(true);
    try {
      const r: any = await call('teacher_link_get', {});
      setLink(r?.link ?? '');
      if (r?.link) { copyLink(r.link); popup('Shaxsiy havola nusxalandi ✅'); }
    } catch (e: any) { popup(e.message); }
    finally { setLinkBusy(false); }
  }

  return (
    <div className="space-y-3">
      {/* guruhlar */}
      <div className="card p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm font-semibold">Guruhlar</p>
            <p className="text-[11px] text-tg-hint mt-0.5">
              O'z guruhingizni boshqaring — o'quvchilar shu guruhga qo'shiladi.
            </p>
          </div>
          <button onClick={() => { setOpenGroups((v) => !v); haptic('light'); }}
            className="btn-ghost px-3 py-2 text-[12.5px]">{openGroups ? 'yopish' : '+ guruh'}</button>
        </div>
        {openGroups && <GroupForm onDone={() => groups.reload()} />}
        {(groups.data ?? []).length === 0 && !openGroups && (
          <p className="text-[12px] text-tg-hint">Hali guruh yo'q — «+ guruh» tugmasidan yarating.</p>
        )}
        {(groups.data ?? []).map((g: any) => (
          <div key={g.id} className="flex items-center justify-between rounded-xl bg-tg-surface px-3 py-2">
            <div className="min-w-0">
              <p className="text-[13px] font-semibold truncate">{g.name}</p>
              <p className="text-[11px] text-tg-hint">
                {(g.group_members ?? []).length} o'quvchi · {g.schedule ?? 'jadval yo‘q'}
              </p>
            </div>
            <button onClick={() => { haptic('light'); popup(`«${g.name}» — ${(g.group_members ?? []).length} o'quvchi`); }}
              className="text-[11px] px-2 py-1 rounded-lg tint-btn text-tg-accent">a'zolar</button>
          </div>
        ))}
      </div>

      {/* kurs narxi */}
      <div className="card p-4 space-y-3">
        <div>
          <p className="text-sm font-semibold">Kurs narxi</p>
          <p className="text-[11px] text-tg-hint mt-0.5">
            O'z kursingiz narxini belgilang — o'quvchilar to'lov sahifasida ko'radi.
          </p>
        </div>
        {course.data?.title && <p className="text-[11px] text-tg-hint">Kurs: {course.data.title}</p>}
        <div className="flex gap-2">
          <input type="number" min={0} value={price} onChange={(e) => setPrice(e.target.value)}
            className="flex-1 bg-tg-surface rounded-xl px-3 py-2.5 text-[14px]" />
          <button onClick={savePrice} disabled={priceBusy}
            className="btn-primary px-4 py-2.5 text-[13px] font-semibold disabled:opacity-50">
            {priceBusy ? 'Saqlanmoqda…' : 'Saqlash'}
          </button>
        </div>
      </div>

      {/* shaxsiy havola */}
      <div className="card p-4 space-y-3">
        <div>
          <p className="text-sm font-semibold">Shaxsiy havola</p>
          <p className="text-[11px] text-tg-hint mt-0.5">
            Bu havola o'z talabalaringizga bering — ular ilova orqali sizning guruhingizga qo'shiladi.
          </p>
        </div>
        {link && (
          <div className="rounded-xl bg-tg-surface px-3 py-2 text-[12px] break-all text-tg-hint">{link}</div>
        )}
        <button onClick={getLink} disabled={linkBusy}
          className="btn-ghost w-full py-2.5 text-[13px] font-medium disabled:opacity-50">
          {linkBusy ? 'Olingan…' : link ? '🔄 Yangi havola olish' : '🔗 Shaxsiy havola olish'}
        </button>
      </div>

      {/* YouTube arslarini sinxronize qilish — ustoz YouTube'dan arslarni topib bazaga kiritadi */}
      <div className="card p-4 space-y-3">
        <div>
          <p className="text-sm font-semibold">YouTube arslarini sinxronize qilish</p>
          <p className="text-[11px] text-tg-hint mt-0.5">
            YouTube kanalingizdagi barcha arslarni avtomatik toping va bazaga kiriting.
            Yangi arslar qo'shilganda ularni avtomatik sinxronize qilinadi.
          </p>
        </div>
        <YouTubeLessons staff />
      </div>
    </div>
  );
}

/* ---------------- guruh yaratish — rasm yoki harf bilan ---------------- */
function GroupForm({ onDone }: { onDone: () => void }) {
  const [name, setName] = useState('');
  const [schedule, setSchedule] = useState('');
  const [avatar, setAvatar] = useState<string>(''); // data URL yoki harf
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const onFile = (f: File | null | undefined) => {
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => setAvatar(String(reader.result ?? ''));
    reader.readAsDataURL(f);
  };

  async function create() {
    if (!name.trim()) return popup('Guruh nomini kiriting');
    setBusy(true);
    try {
      await call('group_save', { name, schedule: schedule || null, avatar: avatar || null });
      notifyHaptic('success');
      popup('Guruh yaratildi ✅');
      setName(''); setSchedule(''); setAvatar('');
      onDone();
    } catch (e: any) { popup(e.message); }
    finally { setBusy(false); }
  }
  return (
    <div className="space-y-2 rounded-xl bg-tg-surface p-3">
      <div className="flex items-center gap-2">
        <button onClick={() => fileRef.current?.click()} className="group-avatar-btn" title="rasm yoki harf">
          {avatar ? <img src={avatar} alt="" className="w-9 h-9 rounded-full object-cover" /> : <span>👥</span>}
        </button>
        <input ref={fileRef} type="file" accept="image/*" style={{ display: 'none' }}
          onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ''; }} />
        <span className="text-[11px] text-tg-hint">Rasm tanlash yoki harf yozish mumkin</span>
      </div>
      <input value={name} onChange={(e) => setName(e.target.value)}
        placeholder="Guruh nomi (masalan 102-guruh)"
        className="w-full bg-tg-surface rounded-lg px-3 py-2 text-[13px]" />
      <input value={schedule} onChange={(e) => setSchedule(e.target.value)}
        placeholder="Jadval (Du/Cho/Ju 18:00)"
        className="w-full bg-tg-surface rounded-lg px-3 py-2 text-[12px]" />
      <button onClick={create} disabled={busy}
        className="btn-primary w-full py-2 text-[13px] font-semibold disabled:opacity-50">
        {busy ? 'Yaratilmoqda…' : 'Guruh yaratish'}
      </button>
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
        ) : form.provider === 'meet' ? (
          <p className="text-[11px] text-tg-hint">
            Google Meet havolasini qo‘ying — o‘quvchilarga <b>ilova ichida xona</b> (Jitsi) avtomatik tayinlanadi,
            Google Meet blocking/503 bo‘lsa ham darsni vaqtida o‘tish mumkin.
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
        </div>
      ))}
    </div>
  );
}

/* ---------------- YORDAMCHILAR ----------------
   Ustoz o'z ish maydoniga yordamchi qo'shadi: yordamchi ustozning guruhlari,
   darslari, testlari va o'quvchilari bilan ishlaydi (lekin tarif/to'lov yo'q).
   Yordamchi botga /start yozgan bo'lishi kerak (profili bazada bo'lsin). */
function HelpersTab() {
  const me = useApi<any>('me', {}, { pollMs: 0 });
  const isAdmin = String(me.data?.profile?.role ?? '') === 'admin';
  const cabinet = getAsUser();
  const enabled = !isAdmin || !!cabinet;
  const list = useApi<any[]>(enabled ? 'assistants_list' : null, {}, { pollMs: 60000 });
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);

  async function add() {
    if (!q.trim()) return popup('Telegram ID yoki @username kiriting');
    setBusy(true);
    try {
      const r: any = await call('assistant_add', { query: q.trim() });
      notifyHaptic('success');
      popup(`✅ Yordamchi qo‘shildi: ${r?.first_name ?? ''} ${r?.last_name ?? ''}`.trim());
      setQ('');
      list.reload();
    } catch (e: any) { notifyHaptic('error'); popup(e.message); }
    finally { setBusy(false); }
  }

  async function remove(u: any) {
    confirmPopup(`«${u.first_name} ${u.last_name ?? ''}» yordamchilikdan chiqarilsinmi?`, async () => {
      try {
        await call('assistant_remove', { userId: u.id });
        notifyHaptic('success');
        popup('Chiqarildi');
        list.reload();
      } catch (e: any) { popup(e.message); }
    });
  }

  async function copyLink() {
    try {
      const r: any = await call('teacher_link_get', {});
      if (r?.link) { await navigator.clipboard?.writeText(r.link).catch(() => {}); popup('Havola nusxalandi ✅'); }
    } catch (e: any) { popup(e.message); }
  }

  if (isAdmin && !cabinet) {
    return (
      <div className="card p-4">
        <p className="text-sm font-semibold">👥 Yordamchilar</p>
        <p className="text-[12px] text-tg-hint mt-1">
          Yordamchilarni boshqarish uchun avval «Admin → Odamlar → Ustozlar» bo‘limidan
          kerakli ustoz kabinetiga kiring («Kirish» tugmasi).
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="card p-4 space-y-2">
        <div>
          <p className="text-sm font-semibold">👥 Yordamchilar</p>
          <p className="text-[11px] text-tg-hint mt-0.5">
            Yordamchi sizning guruhingiz, darslaringiz va o‘quvchilaringiz bilan ishlay oladi —
            sizning kabinetingizga o‘z Telegram akkaunti bilan kiradi. Uning shaxsiy havolasi ham
            ishlaydi (o‘quvchi sizning guruhingizga qo‘shiladi).
          </p>
        </div>
        <div className="flex gap-2">
          <input value={q} onChange={(e) => setQ(e.target.value)}
            placeholder="Telegram ID yoki @username"
            className="flex-1 bg-tg-surface rounded-xl px-3 py-2.5 text-[13px]" />
          <button onClick={add} disabled={busy}
            className="btn-primary px-4 py-2.5 text-[13px] font-semibold disabled:opacity-50">
            {busy ? '…' : 'Qo‘shish'}
          </button>
        </div>
        <p className="text-[11px] text-tg-hint">
          Yordamchi avval botga <b>/start</b> yozgan bo‘lishi kerak.
        </p>
      </div>

      {list.loading && <Spinner />}
      {list.error && <ErrorBox text={list.error} onRetry={list.reload} />}
      {(list.data ?? []).length === 0 && !list.loading && <Empty text="Hozircha yordamchi yo‘q" />}
      {(list.data ?? []).map((u: any) => (
        <div key={u.id} className="card p-3 flex items-center gap-3">
          <img src={avatarUrl(u.first_name, u.photo_url)} className="w-9 h-9 rounded-full" alt="" />
          <div className="flex-1 min-w-0">
            <p className="text-[13px] font-semibold truncate">{u.first_name} {u.last_name ?? ''}</p>
            <p className="text-[11px] text-tg-hint truncate">
              {u.username ? `@${u.username} · ` : ''}tg {u.telegram_id}
            </p>
          </div>
          <button onClick={() => remove(u)} className="px-2 py-1 rounded-lg tint-bad text-bad text-[11px]">
            chiqarish
          </button>
        </div>
      ))}

      <div className="card p-4 space-y-2">
        <p className="text-sm font-semibold">Shaxsiy havola</p>
        <p className="text-[11px] text-tg-hint">
          Shu havolani yordamchingizga ham bering — u orqali kelgan o‘quvchilar sizning guruhingizga qo‘shiladi.
        </p>
        <button onClick={copyLink} className="btn-ghost w-full py-2.5 text-[13px] font-medium">
          🔗 Havolani nusxalash
        </button>
      </div>
    </div>
  );
}

/* ---------------- SAVOL-JAVOB: o'quvchilar savollari (faqat o'z o'quvchilari) ----------------
   Backend: qa_list (status pending|answered) · qa_answer (Telegram + ilova orqali yetadi). */
function QaTab() {
  const [status, setStatus] = useState<'pending' | 'answered'>('pending');
  const { data, loading, error, reload } = useApi<any[]>('qa_list', { status }, { pollMs: 30000 });
  const [openId, setOpenId] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const list = data ?? [];

  async function send(id: string) {
    if (!text.trim()) return popup('Javob matnini yozing');
    setBusy(true);
    try {
      await call('qa_answer', { threadId: id, answer: text.trim() });
      notifyHaptic('success');
      popup('Javob yuborildi ✅');
      setText(''); setOpenId(null); reload();
    } catch (e: any) { notifyHaptic('error'); popup(e.message); }
    finally { setBusy(false); }
  }

  return (
    <div className="space-y-2.5">
      <div className="flex gap-2">
        {(['pending', 'answered'] as const).map((k) => (
          <button key={k} onClick={() => { setStatus(k); haptic('light'); }}
            className={`flex-1 py-2 rounded-xl text-[12.5px] font-semibold ${status === k ? 'bg-tg-btn text-tg-btnText' : 'bg-tg-surface text-tg-hint'}`}>
            {k === 'pending' ? `Kutilayotgan${status === 'pending' && list.length ? ` · ${list.length}` : ''}` : 'Javob berilgan'}
          </button>
        ))}
      </div>
      {loading && !data && <Spinner label="Savollar yuklanmoqda…" />}
      {error && <ErrorBox text={error} onRetry={reload} />}
      {!loading && !list.length && (
        <Empty text={status === 'pending'
          ? "Hozircha savol yo‘q. O‘quvchilar ilovadagi «Savol-javob» bo‘limidan savol yuboradi."
          : 'Hali javob berilgan savol yo‘q.'} />
      )}
      {list.map((t: any) => {
        const who = t.profiles ? `${t.profiles.first_name ?? ''} ${t.profiles.last_name ?? ''}`.trim() || (t.profiles.username ? '@' + t.profiles.username : 'O‘quvchi') : 'O‘quvchi';
        const open = openId === t.id;
        return (
          <div key={t.id} className="card p-3 space-y-2">
            <div className="flex items-center gap-2">
              <span className="text-[12px] font-semibold flex-1 truncate">{who}</span>
              <span className="text-[11px] text-tg-hint">{t.lessons?.title ? String(t.lessons.title).slice(0, 26) : fmtDate(t.created_at)}</span>
            </div>
            <p className="text-[13.5px] leading-snug whitespace-pre-wrap">{t.question}</p>
            {t.answer && (
              <div className="rounded-xl bg-tg-surface p-2.5 text-[12.5px] leading-snug">
                <span className="text-tg-hint text-[11px] block mb-1">✔️ Javob</span>
                {t.answer}
              </div>
            )}
            {t.status !== 'answered' && !open && (
              <button onClick={() => { setOpenId(t.id); setText(''); haptic('light'); }} className="btn-primary w-full py-2.5 text-[13px]">
                Javob yozish
              </button>
            )}
            {open && (
              <div className="space-y-2">
                <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3}
                  placeholder="Javobingizni yozing…
O‘quvchiga Telegram orqali ham yetadi."
                  className="tg-input w-full text-[13px]" />
                <div className="flex gap-2">
                  <button onClick={() => { setOpenId(null); setText(''); }} className="btn-ghost flex-1 py-2 text-[12.5px]">Bekor</button>
                  <button onClick={() => send(t.id)} disabled={busy} className="btn-primary flex-1 py-2 text-[12.5px] disabled:opacity-50">
                    {busy ? 'Yuborilmoqda…' : 'Yuborish'}
                  </button>
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/* ---------------- TOPSHIRIQLAR: o'quvchi yuborgan ovoz/rasm/matn topshiriqlarini ko'rish ------ */
function TasksTab() {
  const [status, setStatus] = useState<'pending' | 'accepted' | 'redo'>('pending');
  const { data, loading, error, reload } = useApi<any[]>('submissions_list', { status }, { pollMs: 30000 });
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<Record<string, string>>({});
  const list = data ?? [];

  async function review(id: string, verdict: 'accepted' | 'redo') {
    setBusy(id);
    try {
      await call('submission_review', { id, status: verdict, note: note[id] ?? '' });
      notifyHaptic('success');
      popup(verdict === 'accepted' ? 'Qabul qilindi ✅' : 'Qayta ishlashga yuborildi');
      reload();
    } catch (e: any) { notifyHaptic('error'); popup(e.message); }
    finally { setBusy(null); }
  }

  return (
    <div className="space-y-2.5">
      <div className="flex gap-2">
        {(['pending', 'accepted', 'redo'] as const).map((k) => (
          <button key={k} onClick={() => { setStatus(k); haptic('light'); }}
            className={`flex-1 py-2 rounded-xl text-[12.5px] font-semibold ${status === k ? 'bg-tg-btn text-tg-btnText' : 'bg-tg-surface text-tg-hint'}`}>
            {k === 'pending' ? 'Kutilayotgan' : k === 'accepted' ? 'Qabul qilingan' : 'Qayta ishlash'}
          </button>
        ))}
      </div>
      {loading && !data && <Spinner label="Topshiriqlar yuklanmoqda…" />}
      {error && <ErrorBox text={error} onRetry={reload} />}
      {!loading && !list.length && (
        <Empty text={status === 'pending'
          ? "Hozircha topshiriq yo‘q. O‘quvchi botga ovoz/rasm yuborib «topshiriq» deb yozsa shu yerga tushadi."
          : 'Bu holatda topshiriq yo‘q.'} />
      )}
      {list.map((s: any) => {
        const who = s.profile ? `${s.profile.first_name ?? ''} ${s.profile.last_name ?? ''}`.trim() || 'O‘quvchi' : 'O‘quvchi';
        return (
          <div key={s.id} className="card p-3 space-y-2">
            <div className="flex items-center gap-2">
              <span className="text-[12px] font-semibold flex-1 truncate">{who}</span>
              <span className="text-[11px] text-tg-hint">{fmtDateTime(s.created_at)}</span>
            </div>
            {s.kind === 'photo' && (
              <a href={s.file_url} target="_blank" rel="noreferrer" className="block">
                <img src={s.file_url} alt="topshiriq" loading="lazy" className="w-full rounded-xl object-contain bg-tg-surface" style={{ maxHeight: 360 }} />
              </a>
            )}
            {s.kind === 'voice' && (
              <audio src={s.file_url} controls className="w-full" />
            )}
            {s.caption && <p className="text-[12.5px] text-tg-hint whitespace-pre-wrap">{s.caption}</p>}
            {s.text && <p className="text-[13.5px] leading-snug whitespace-pre-wrap">{s.text}</p>}
            {s.status === 'pending' ? (
              <>
                <input value={note[s.id] ?? ''} onChange={(e) => setNote((n) => ({ ...n, [s.id]: e.target.value }))}
                  placeholder="Izoh (ixtiyoriy)" className="tg-input w-full text-[12.5px]" />
                <div className="flex gap-2">
                  <button onClick={() => review(s.id, 'redo')} disabled={busy === s.id} className="btn-ghost flex-1 py-2 text-[12.5px] disabled:opacity-50">
                    ↺ Qayta ishlash
                  </button>
                  <button onClick={() => review(s.id, 'accepted')} disabled={busy === s.id} className="btn-primary flex-1 py-2 text-[12.5px] disabled:opacity-50">
                    {busy === s.id ? '…' : '✓ Qabul'}
                  </button>
                </div>
              </>
            ) : (
              <div className="text-[11.5px] text-tg-hint">
                {s.status === 'accepted' ? '✅ Qabul qilingan' : '↺ Qayta ishlashga yuborilgan'}
                {s.review_note ? ` · ${s.review_note}` : ''}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
