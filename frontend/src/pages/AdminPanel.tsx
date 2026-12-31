import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { call, fmtDate, fmtDateTime, fmtSum , avatarUrl, fileToBase64, setAsUser } from '../lib/api';
import { useApi, Spinner, Empty, ErrorBox } from '../hooks/useApi';
import { haptic, notifyHaptic, popup, confirmPopup } from '../lib/telegram';
import LessonsManager from '../components/LessonsManager';
import { AdsManager } from '../components/Ads';
import TestsManager from '../components/TestsManager';
import Leaderboard from '../components/Leaderboard';
import Games from './Games';

import { SubTabs, type Section } from '../components/Sections';
import { panelSections } from '../lib/panelSections';

/* ---------------- ADMIN: 3 ta yirik ikonka ---------------- */
type View = 'home' | 'people' | 'subs' | 'lessons' | 'look';

export default function AdminPanel() {
  const [view, setView] = useState<View>('home');
  const [peopleTab, setPeopleTab] = useState<'teachers' | 'students' | 'groups'>('teachers');
  const [subsTab, setSubsTab] = useState<'payments' | 'plans' | 'stats'>('payments');
  const [lessonsTab, setLessonsTab] = useState<'lessons' | 'tests' | 'ads'>('lessons');

  const go = (v: View) => { haptic('light'); setView(v); };
  // panel bo'limlari (menyudan ham kirish mumkin)
  useEffect(() => {
    panelSections.publish(
      [
        { id: 'home', label: 'Admin · bosh sahifa', icon: 'grid' },
        { id: 'people', label: 'Odamlar', icon: 'people' },
        { id: 'subs', label: 'Obunalar', icon: 'wallet' },
        { id: 'lessons', label: 'Darslar', icon: 'book' },
        { id: 'look', label: 'Ko‘rinish (fon)', icon: 'spark' },
      ],
      (id: string) => go(id as View),
    );
  });

  if (view === 'home') {
    return (
      <div className="space-y-3">
        <AdminHead stats />
        <div className="admin3">
          <button className="admin3-card tint-blue" onClick={() => go('people')}>
            <span className="admin3-ic">👥</span>
            <span className="admin3-t">Odamlar</span>
            <span className="admin3-s">Ustozlar · o‘quvchilar · guruhlar</span>
          </button>
          <button className="admin3-card tint-violet" onClick={() => go('subs')}>
            <span className="admin3-ic">💳</span>
            <span className="admin3-t">Obunalar</span>
            <span className="admin3-s">To‘lovlar · tariflar · tushum</span>
          </button>
          <button className="admin3-card tint-mint" onClick={() => go('lessons')}>
            <span className="admin3-ic">📚</span>
            <span className="admin3-t">Darslar</span>
            <span className="admin3-s">Darslar · testlar · reklama</span>
          </button>
        </div>
        <div className="card p-3">
          <p className="text-sm font-semibold mb-1">Tez havolalar</p>
          <div className="flex flex-wrap gap-2 pt-1">
            <button className="chip" onClick={() => go('people')}>Ustozlar</button>
            <button className="chip" onClick={() => go('subs')}>To‘lovni tasdiqlash</button>
            <button className="chip" onClick={() => go('lessons')}>Reklama qo‘yish</button>
            <button className="chip" onClick={() => go('look')}>Ko‘rinish (fon)</button>
            <button className="chip" onClick={() => go('people')}>Guruhlar</button>
          </div>
        </div>
      </div>
    );
  }

  const back = <button className="admin-back" onClick={() => go('home')}>‹ Admin</button>;

  if (view === 'look') {
    return (
      <div className="space-y-3">
        {back}
        <LookTab />
      </div>
    );
  }

  if (view === 'people') {
    return (
      <div className="space-y-3">
        {back}
        <SubTabs
          items={[
            { id: 'teachers', label: 'Ustozlar', icon: '' },
            { id: 'students', label: "O‘quvchilar", icon: '' },
            { id: 'groups', label: 'Guruhlar', icon: '' },
          ]}
          value={peopleTab}
          onChange={(v) => { haptic('light'); setPeopleTab(v as any); }}
        />
        {peopleTab === 'groups' ? <GroupsTab /> : <UsersTab role={peopleTab} />}
      </div>
    );
  }

  if (view === 'subs') {
    return (
      <div className="space-y-3">
        {back}
        <SubTabs
          items={[
            { id: 'payments', label: 'To‘lovlar', icon: '' },
            { id: 'plans', label: 'Tariflar', icon: '' },
            { id: 'stats', label: 'Statistika', icon: '' },
          ]}
          value={subsTab}
          onChange={(v) => { haptic('light'); setSubsTab(v as any); }}
        />
        {subsTab === 'payments' && <FinanceTab />}
        {subsTab === 'plans' && <PlansTab />}
        {subsTab === 'stats' && <StatsTab />}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {back}
      <SubTabs
        items={[
          { id: 'lessons', label: 'Darslar', icon: '' },
          { id: 'tests', label: 'Testlar', icon: '' },
          { id: 'ads', label: 'Reklama', icon: '' },
        ]}
        value={lessonsTab}
        onChange={(v) => { haptic('light'); setLessonsTab(v as any); }}
      />
      {lessonsTab === 'lessons' && <LessonsManager />}
      {lessonsTab === 'tests' && <TestsManager />}
      {lessonsTab === 'ads' && <AdsManager />}
    </div>
  );
}

/** admin bosh sahifasidagi qisqa ko‘rsatkichlar */
function AdminHead({ stats }: { stats?: boolean }) {
  const a = useApi<any>(stats ? 'admin_analytics' : null, {}, { pollMs: 30000 });
  const s = a.data?.stats ?? {};
  return (
    <div className="card p-3">
      <p className="text-sm font-semibold">Boshqaruv markazi</p>
      <p className="text-[12px] text-tg-hint mt-0.5">Hamma narsa uchta bo‘limda — tartib bilan.</p>
      <div className="grid grid-cols-3 gap-2 pt-2">
        <div className="mini-stat"><b>{s.users ?? '—'}</b><span>foydalanuvchi</span></div>
        <div className="mini-stat"><b>{s.teachers ?? '—'}</b><span>ustoz</span></div>
        <div className="mini-stat"><b>{s.lessons ?? '—'}</b><span>dars</span></div>
      </div>
    </div>
  );
}

/* ---------------- OBONA NARXI VA TO'LOV KARTASI ---------------- */
function PlansTab() {
  const plans = useApi<any>('admin_plans_get', {}, { pollMs: 30000 });
  const [price, setPrice] = useState('');
  const [days, setDays] = useState('');
  const [card, setCard] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [tplans, setTplans] = useState<Record<string, { price_uzs: string; days: string }>>({});
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const p = plans.data;
    if (p) {
      setPrice(String(p.price_uzs ?? 0));
      setDays(String(p.subscription_days ?? 30));
      setCard(p.card ?? null);
      const next: Record<string, { price_uzs: string; days: string }> = {};
      for (const k of ['start', 'pro', 'business']) {
        const v = p.plans?.[k] ?? {};
        next[k] = { price_uzs: String(v.price_uzs ?? 0), days: String(v.days ?? 30) };
      }
      setTplans(next);
    }
  }, [plans.data]);

  async function savePlans() {
    setBusy(true);
    try {
      await call('admin_plans_set', {
        plans: (['start', 'pro', 'business'] as const).map((k) => ({
          plan: k,
          price_uzs: Math.max(0, Math.round(Number(tplans[k]?.price_uzs ?? 0) || 0)),
          days: Math.min(3650, Math.max(1, Math.round(Number(tplans[k]?.days ?? 30) || 30))),
        })),
      });
      notifyHaptic('success');
      popup('Tarif narxlari saqlandi ✅');
      plans.reload();
    } catch (e: any) { popup(e.message); }
    finally { setBusy(false); }
  }

  if (plans.loading && !plans.data) return <Spinner />;
  if (plans.error && !plans.data) return <ErrorBox text={plans.error} onRetry={plans.reload} />;

  async function save() {
    setBusy(true);
    try {
      await call('admin_plans_set', {
        price_uzs: Math.max(0, Math.round(Number(price) || 0)),
        subscription_days: Math.min(3650, Math.max(1, Math.round(Number(days) || 30))),
      });
      notifyHaptic('success');
      popup('Obuna narxi saqlandi ✅');
      plans.reload();
    } catch (e: any) { popup(e.message); }
    finally { setBusy(false); }
  }

  async function uploadCard(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    setBusy(true);
    try {
      const b64 = await fileToBase64(f);
      await call('admin_card_set', { card: `data:${f.type};base64,${b64}` });
      notifyHaptic('success');
      popup('Karta yuklandi ✅');
      plans.reload();
    } catch (err: any) { popup(err.message); }
    finally { setBusy(false); e.target.value = ''; }
  }

  return (
    <div className="space-y-3">
      <div className="card p-4 space-y-3">
        <div>
          <p className="text-sm font-semibold">Obuna narxi</p>
          <p className="text-[11px] text-tg-hint mt-0.5">
            O'quvchilar to'lov qilgan obuna narxi — o'zgartirsangiz ilovadagi to'lov sahifasi ham yangilanadi.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label className="text-[11px] text-tg-hint">Narx (so'm / obuna)</label>
            <input type="number" min={0} value={price} onChange={(e) => setPrice(e.target.value)}
              className="w-full bg-tg-surface rounded-xl px-3 py-2.5 text-[14px]" />
          </div>
          <div className="space-y-1.5">
            <label className="text-[11px] text-tg-hint">Muddat (kun)</label>
            <input type="number" min={1} max={3650} value={days} onChange={(e) => setDays(e.target.value)}
              className="w-full bg-tg-surface rounded-xl px-3 py-2.5 text-[14px]" />
          </div>
        </div>
        <button onClick={save} disabled={busy}
          className="btn-primary w-full py-3 text-[14px] font-semibold disabled:opacity-50">
          {busy ? 'Saqlanmoqda…' : 'Narxni saqlash'}
        </button>
        {plans.data?.title && (
          <p className="text-[11px] text-tg-hint">Kurs: {plans.data.title}</p>
        )}
      </div>

      <div className="card p-4 space-y-3">
        <div>
          <p className="text-sm font-semibold">Ustoz tariflari (obuna narxlari)</p>
          <p className="text-[11px] text-tg-hint mt-0.5">
            Ustozlar obuna bo‘lish sahifasida ko‘radigan START · PRO · BUSINESS narxlari.
          </p>
        </div>
        {(['start', 'pro', 'business'] as const).map((k) => (
          <div key={k} className="grid grid-cols-[70px_1fr_80px] gap-2 items-center">
            <span className="text-[12px] font-semibold uppercase">{k}</span>
            <input type="number" min={0} value={tplans[k]?.price_uzs ?? ''}
              onChange={(e) => setTplans({ ...tplans, [k]: { ...(tplans[k] ?? { days: '30' }), price_uzs: e.target.value } })}
              placeholder="so'm" className="bg-tg-surface rounded-xl px-3 py-2 text-[13px]" />
            <input type="number" min={1} max={3650} value={tplans[k]?.days ?? ''}
              onChange={(e) => setTplans({ ...tplans, [k]: { ...(tplans[k] ?? { price_uzs: '0' }), days: e.target.value } })}
              placeholder="kun" className="bg-tg-surface rounded-xl px-2 py-2 text-[13px] text-center" />
          </div>
        ))}
        <button onClick={savePlans} disabled={busy}
          className="btn-primary w-full py-3 text-[14px] font-semibold disabled:opacity-50">
          {busy ? 'Saqlanmoqda…' : 'Tarif narxlarini saqlash'}
        </button>
      </div>

      <div className="card p-4 space-y-3">
        <div>
          <p className="text-sm font-semibold">To'lov karta</p>
          <p className="text-[11px] text-tg-hint mt-0.5">
            Rasm yuklang — o'quvchilar to'lov sahifasida ko'radi.
          </p>
        </div>
        {card && (
          <div className="flex items-center gap-3">
            <img src={card} alt="to'lov karta" className="w-28 h-18 rounded-xl object-cover bg-tg-surface" />
            <span className="text-[12px] text-tg-hint">Yuklangan ✅</span>
          </div>
        )}
        {!card && <p className="text-[12px] text-tg-hint">Hozircha karta yuklanmagan.</p>}
        <input ref={fileRef} type="file" accept="image/*" hidden onChange={uploadCard} />
        <button disabled={busy} onClick={() => fileRef.current?.click()}
          className="btn-ghost w-full py-2.5 text-[13px] font-medium disabled:opacity-50">
          {busy ? 'Yuklanmoqda…' : '💳 Karta yuklash'}
        </button>
      </div>
    </div>
  );
}

/* ---------------- A'ZOLAR ---------------- */
function UsersTab({ role: roleFilter, plans }: { role?: 'teachers' | 'students'; plans?: boolean } = {}) {
  const users = useApi<any[]>('admin_users', {}, { pollMs: 20000 });
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('all');
  const [me, setMe] = useState<any>(null);
  useEffect(() => { call('me').then((r: any) => setMe(r.profile)).catch(() => {}); }, []);

  const list = useMemo(() => {
    let arr = users.data ?? [];
    // bo'lim bo'yicha: ustozlar / o'quvchilar
    if (roleFilter === 'teachers') arr = arr.filter((u: any) => u.role === 'teacher' || u.role === 'admin');
    else if (roleFilter === 'students') arr = arr.filter((u: any) => u.role === 'student');
    if (filter !== 'all') arr = arr.filter((u: any) => filter === 'blocked' ? u.is_blocked : u.role === filter);
    const s = q.trim().toLowerCase();
    if (s) arr = arr.filter((u: any) =>
      `${u.first_name} ${u.last_name} ${u.username} ${u.telegram_id}`.toLowerCase().includes(s));
    return arr;
  }, [users.data, q, filter, roleFilter]);

  async function setRole(u: any, role: string) {
    try {
      await call('admin_set_role', { userId: u.id, role });
      notifyHaptic('success');
      popup(`Rol: ${role}`);
      users.reload();
      // ustoz qildik — shaxsiy havola generated qilinadi
      if (role === 'teacher') {
        try {
          const r: any = await call('admin_teacher_link', { userId: u.id });
          if (r?.link) {
            await navigator.clipboard?.writeText(r.link).catch(() => {});
            popup(`✅ Ustoz qilindi · shaxsiy havola nusxalandi:\n${r.link}`);
          }
        } catch { /* havola yetishmasa — jim */ }
      }
    }
    catch (e: any) { notifyHaptic('error'); popup(e.message); users.reload(); }
  }
  async function teacherLink(u: any) {
    try {
      const r: any = await call('admin_teacher_link', { userId: u.id });
      if (r?.link) {
        await navigator.clipboard?.writeText(r.link).catch(() => {});
        popup(`📎 ${r.name ?? ''} shaxsiy havola:\n${r.link}`);
      }
    } catch (e: any) { popup(e.message); }
  }
  async function block(u: any) {
    try { await call('admin_block', { userId: u.id, blocked: !u.is_blocked }); notifyHaptic('success'); users.reload(); }
    catch (e: any) { popup(e.message); }
  }
  async function extend(u: any, days: number) {
    try { await call('subscription_set', { userId: u.id, days }); notifyHaptic('success'); popup(`+${days} kun`); users.reload(); }
    catch (e: any) { popup(e.message); }
  }
  async function setPlan(u: any, plan: string) {
    try { await call('subscription_set', { userId: u.id, days: 0, plan }); notifyHaptic('success'); popup(`Tarif: ${plan.toUpperCase()}`); users.reload(); }
    catch (e: any) { popup(e.message); }
  }
  async function dm(u: any) {
    try { await call('chat_dm_open', { userId: u.id }); haptic(); nav('/chat'); }
    catch (e: any) { notifyHaptic('error'); popup(e.message); }
  }

  if (users.loading) return <Spinner />;
  if (users.error) return <ErrorBox text={users.error} onRetry={users.reload} />;

  return (
    <div className="space-y-2">
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ism / username / telegram_id bo'yicha izlash"
        className="w-full bg-tg-surface rounded-xl px-3 py-2 text-sm" />
      <div className="flex gap-1 text-[11px]">
        {[['all', 'Hammasi'], ['student', 'O\'quvchi'], ['teacher', 'O\'qituvchi'], ['admin', 'Admin'], ['blocked', 'Bloklangan']].map(([k, l]) => (
          <button key={k} onClick={() => setFilter(k)}
            className={`flex-1 py-1 rounded-lg ${filter === k ? 'bg-tg-btn text-tg-btnText' : 'bg-tg-surface'}`}>{l}</button>
        ))}
      </div>
      <p className="text-[11px] text-tg-hint">{list.length} ta foydalanuvchi</p>

      {list.length === 0 && <Empty text="Foydalanuvchi topilmadi" />}
      {list.map((u: any) => {
        const isMe = me?.id === u.id;
        const expired = u.subscription_end && new Date(u.subscription_end) < new Date();
        return (
          <div key={u.id} className="card p-3 space-y-2">
            <div className="flex items-center gap-2">
              <img src={avatarUrl(u.first_name, u.photo_url)} className="w-9 h-9 rounded-full" alt="" />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold truncate">
                  {u.first_name} {u.last_name} {isMe && <span className="text-[10px] text-tg-accent">(siz)</span>}
                </p>
                <p className="text-[11px] text-tg-hint truncate">
                  @{u.username ?? '—'} · tg {u.telegram_id}{u.group_name ? ` · ${u.group_name}` : ''}
                </p>
              </div>
              <div className="text-right text-[10px]">
                <span className={`chip ${u.role === 'admin' ? 'tint-btn text-tg-accent' : u.role === 'teacher' ? 'tint-ok text-ok' : 'bg-tg-surface'}`}>{u.role}</span>
                {u.is_blocked && <p className="text-bad mt-1">blok</p>}
                {['teacher', 'admin'].includes(String(u.role)) && <p className="text-[9px] uppercase tracking-wider text-tg-hint mt-1">{u.plan ?? 'free'}</p>}
              </div>
            </div>
            <p className={`text-[11px] ${expired ? 'text-bad' : 'text-tg-hint'}`}>Obuna: {fmtDate(u.subscription_end)}</p>
            <div className="flex flex-wrap gap-1.5 text-[11px]">
              {!isMe && (
                <>
                  <select value={u.role} onChange={(e) => setRole(u, e.target.value)}
                    className="bg-tg-surface rounded-lg px-2 py-1">
                    <option value="student">student</option><option value="teacher">teacher</option><option value="admin">admin</option>
                  </select>
                  <button onClick={() => block(u)} className={`px-2 py-1 rounded-lg ${u.is_blocked ? 'tint-ok text-ok' : 'tint-bad text-bad'}`}>
                    {u.is_blocked ? 'blokdan chiqarish' : 'bloklash'}
                  </button>
                  <button onClick={() => extend(u, 30)} className="px-2 py-1 rounded-lg bg-tg-surface">+30 kun</button>
                  {['teacher', 'admin'].includes(String(u.role)) && (
                    <select value={u.plan ?? 'free'} onChange={(e) => setPlan(u, e.target.value)}
                      className="bg-tg-surface rounded-lg px-2 py-1">
                      <option value="free">free</option><option value="start">start</option>
                      <option value="pro">pro</option><option value="business">business</option>
                    </select>
                  )}
                  {String(u.role) === 'teacher' && (
                    <>
                      <button onClick={() => teacherLink(u)} className="px-2 py-1 rounded-lg bg-tg-surface">🔗 havola</button>
                      <button
                        onClick={() => {
                          haptic('light');
                          setAsUser({ id: u.id, name: `${u.first_name ?? ''} ${u.last_name ?? ''}`.trim() || u.username || 'Ustoz' });
                          try {
                            localStorage.setItem('aura_view_as', 'teacher');
                            localStorage.removeItem('mq_cache_v1');
                          } catch { /* ignore */ }
                          /* rol ko'rinishi ham almashadi — to'liq qayta yuklaymiz */
                          window.location.assign(`${import.meta.env.BASE_URL || '/'}teacher`);
                        }}
                        className="px-2 py-1 rounded-lg tint-ok text-ok">👁 kabinet</button>
                    </>
                  )}
                  <button onClick={() => dm(u)} className="px-2 py-1 rounded-lg tint-btn text-tg-accent">💬 yozish</button>
                </>
              )}
              {u.telegram_id && (
                <a href={`https://t.me/${u.username ?? ''}`} target="_blank" rel="noreferrer"
                  className={`px-2 py-1 rounded-lg bg-tg-surface ${u.username ? '' : 'hidden'}`}>Telegram</a>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* ---------------- GURUHLAR ---------------- */
function GroupsTab() {
  const groups = useApi<any[]>('groups_list', {}, { pollMs: 30000 });
  const users = useApi<any[]>('admin_users', {}, { pollMs: 30000 });
  const [form, setForm] = useState<any>({ name: '', schedule: '', teacherId: '' });
  const [openId, setOpenId] = useState<string | null>(null);
  const [sel, setSel] = useState<Record<string, Set<string>>>({});

  if (groups.loading) return <Spinner />;
  if (groups.error) return <ErrorBox text={groups.error} onRetry={groups.reload} />;

  const teachers = (users.data ?? []).filter((u: any) => u.role === 'teacher' || u.role === 'admin');
  const students = (users.data ?? []).filter((u: any) => u.role === 'student');

  async function create() {
    if (!form.name.trim()) return popup('Guruh nomini kiriting');
    if ((groups.data ?? []).some((g: any) => (g.name ?? '').trim().toLowerCase() === form.name.trim().toLowerCase())) {
      return popup('Bu nomdagi guruh allaqachon bor');
    }
    try {
      await call('group_save', { name: form.name, schedule: form.schedule || null, teacherId: form.teacherId || null });
      notifyHaptic('success'); popup('Guruh yaratildi ✅'); setForm({ name: '', schedule: '', teacherId: '' }); groups.reload();
    } catch (e: any) { popup(e.message); }
  }

  async function saveMembers(g: any) {
    const set = sel[g.id] ?? new Set((g.group_members ?? []).map((m: any) => m.student_id));
    try {
      await call('group_members_set', { groupId: g.id, studentIds: [...set] });
      notifyHaptic('success'); popup(`${set.size} o'quvchi saqlandi`); groups.reload(); setOpenId(null);
    } catch (e: any) { popup(e.message); }
  }

  return (
    <div className="space-y-3">
      <div className="card p-3 space-y-2">
        <p className="text-xs text-tg-hint">Yangi guruh</p>
        <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })}
          placeholder="Guruh nomi (masalan 102-guruh)" className="w-full bg-tg-surface rounded-lg px-3 py-2 text-sm" />
        <input value={form.schedule} onChange={(e) => setForm({ ...form, schedule: e.target.value })}
          placeholder="Jadval (Du/Cho/Ju 18:00)" className="w-full bg-tg-surface rounded-lg px-3 py-2 text-xs" />
        <select value={form.teacherId} onChange={(e) => setForm({ ...form, teacherId: e.target.value })}
          className="w-full bg-tg-surface rounded-lg px-2 py-2 text-xs">
          <option value="">O'qituvchi tanlanmagan</option>
          {teachers.map((t: any) => <option key={t.id} value={t.id}>{t.first_name} {t.last_name}</option>)}
        </select>
        <button onClick={create} className="btn-primary w-full py-2 text-sm">Guruh yaratish</button>
      </div>

      {(groups.data ?? []).length === 0 && <Empty text="Guruhlar yo'q" />}
      {(groups.data ?? []).map((g: any) => {
        const members = g.group_members ?? [];
        const editing = openId === g.id;
        const set = sel[g.id] ?? new Set<string>(members.map((m: any) => m.student_id));
        return (
          <div key={g.id} className="card p-3 space-y-2">
            <div className="flex justify-between">
              <div>
                <p className="text-sm font-semibold">{g.name}</p>
                <p className="text-[11px] text-tg-hint">
                  {g.schedule ?? 'jadval yo\'q'} · {g.teacher ? `${g.teacher.first_name} ${g.teacher.last_name}` : 'o\'qituvchisiz'} · {members.length} o'quvchi
                </p>
              </div>
              <button onClick={() => setOpenId(editing ? null : g.id)} className="text-[11px] px-2 py-1 rounded bg-tg-surface">
                {editing ? 'yopish' : 'a\'zolar'}
              </button>
            </div>
            {editing && (
              <div className="space-y-1 max-h-64 overflow-y-auto">
                {students.length === 0 && <p className="text-[11px] text-tg-hint">O'quvchilar yo'q — ular botga kirganda paydo bo'ladi</p>}
                {students.map((s: any) => (
                  <label key={s.id} className="flex items-center gap-2 text-xs p-1.5 rounded bg-tg-surface">
                    <input type="checkbox" checked={set.has(s.id)} onChange={(e) => {
                      const next = new Set(set);
                      e.target.checked ? next.add(s.id) : next.delete(s.id);
                      setSel({ ...sel, [g.id]: next });
                    }} />
                    <span className="flex-1 truncate">{s.first_name} {s.last_name} <span className="text-tg-hint">@{s.username ?? '—'}</span></span>
                  </label>
                ))}
                <button onClick={() => saveMembers(g)} className="btn-primary w-full py-2 text-xs mt-1">Saqlash</button>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/* ---------------- MOLIYA ---------------- */
function FinanceTab() {
  const payments = useApi<any[]>('admin_payments', {}, { pollMs: 20000 });
  if (payments.loading) return <Spinner />;
  if (payments.error) return <ErrorBox text={payments.error} onRetry={payments.reload} />;
  const list = payments.data ?? [];
  if (!list.length) return <Empty text="To'lovlar yo'q" />;

  async function review(p: any, status: string) {
    try { await call('admin_payment_review', { paymentId: p.id, status }); notifyHaptic('success'); payments.reload(); }
    catch (e: any) { popup(e.message); }
  }
  return (
    <div className="space-y-2">
      {list.map((p) => (
        <div key={p.id} className="card p-3 space-y-2">
          <div className="flex justify-between text-xs">
            <span className="font-semibold">{p.profiles?.first_name} {p.profiles?.last_name}</span>
            <span className={p.status === 'approved' ? 'text-ok' : p.status === 'rejected' ? 'text-bad' : 'text-warn'}>{p.status}</span>
          </div>
          <p className="text-[11px] text-tg-hint">{fmtSum(p.amount_uzs)} · {p.method} · {fmtDateTime(p.created_at)}</p>
          <div className="flex gap-2">
            {p.receipt_url && <a href={p.receipt_url} target="_blank" rel="noreferrer" className="text-[11px] text-tg-accent px-2 py-1 rounded bg-tg-surface">🧾 Chek</a>}
            {p.status === 'pending' && (
              <>
                <button onClick={() => review(p, 'approved')} className="flex-1 py-1.5 rounded-lg tint-ok text-ok text-xs">Tasdiqlash</button>
                <button onClick={() => review(p, 'rejected')} className="flex-1 py-1.5 rounded-lg tint-bad text-bad text-xs">Rad etish</button>
              </>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

/* ---------------- ANALITIKA ---------------- */
function StatsTab() {
  const stats = useApi<any>('admin_analytics', {}, { pollMs: 20000 });
  if (stats.loading) return <Spinner />;
  if (stats.error) return <ErrorBox text={stats.error} onRetry={stats.reload} />;
  const s = stats.data?.stats ?? {};
  const labels: Record<string, string> = {
    users: 'Foydalanuvchi', students: 'O\'quvchi', teachers: 'O\'qituvchi', admins: 'Admin',
    groups: 'Guruh', lessons: 'Dars', attempts: 'Test urinish', recitPending: 'Tekshiruv',
    paymentsPending: 'To\'lov kutilmoqda', live: 'Jonli dars', revenue: 'Tushum (so\'m)',
  };
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        {Object.entries(s).map(([k, v]) => (
          <div key={k} className="card p-3">
            <p className="text-xl font-bold">{k === 'revenue' ? fmtSum(Number(v)) : String(v)}</p>
            <p className="text-[10px] text-tg-hint">{labels[k] ?? k}</p>
          </div>
        ))}
      </div>
      <div className="card p-3">
        <p className="text-xs text-tg-hint mb-2">Qarzdorlar</p>
        {(stats.data?.debtors ?? []).length === 0 && <p className="text-xs text-tg-hint">Yo'q 👍</p>}
        {(stats.data?.debtors ?? []).map((d: any) => (
          <div key={d.id} className="flex justify-between text-xs py-1">
            <span>{d.first_name} {d.last_name}</span>
            <span className="text-bad">{fmtDate(d.subscription_end)}</span>
          </div>
        ))}
      </div>
      <div className="card p-3">
        <p className="text-xs text-tg-hint mb-2">Audit jurnali</p>
        {(stats.data?.audit ?? []).map((a: any) => (
          <div key={a.id} className="flex justify-between text-[11px] py-1 border-b border-tg-line last:border-0">
            <span>{a.action} · {a.profiles?.first_name ?? 'system'}</span>
            <span className="text-tg-hint">{fmtDateTime(a.created_at)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------------- STANDART KO'RINISH (butun ilova uchun fon/uslub/o'lcham) ----------------
   Admin belgilaydi: yangi foydalanuvchilar shu ko'rinishni ko'radi.
   Har bir foydalanuvchi o'zi «Ko'rinish» sahifasida o'zgartirsa — o'sha ustun turadi. */
const LOOK_THEMES: { k: string; name: string }[] = [
  { k: 'aura-day', name: 'Aura · kunduz' },
  { k: 'aura-night', name: 'Aura · tun' },
  { k: 'royal', name: 'Royal' },
  { k: 'sand', name: 'Sand' },
  { k: 'mint', name: 'Mint' },
];
const LOOK_BGS: { k: string; name: string }[] = [
  { k: 'theme', name: 'Uslub foni' },
  { k: 'madina', name: 'Madina' },
  { k: 'sea', name: 'Dengiz' },
  { k: 'waterfall', name: 'Sharshara' },
  { k: 'mountain', name: 'Tog‘' },
  { k: 'meadow', name: 'Dala' },
  { k: 'white', name: 'Oq' },
  { k: 'black', name: 'Qora' },
];
const LOOK_DENS: { k: string; name: string }[] = [
  { k: 'compact', name: 'Ixcham' },
  { k: 'normal', name: 'Qulay' },
  { k: 'large', name: 'Katta' },
];

function LookTab() {
  const plans = useApi<any>('admin_plans_get', {}, { pollMs: 0 });
  const [look, setLook] = useState<{ theme: string; bg: string; density: string }>({ theme: 'aura-night', bg: 'theme', density: 'normal' });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const d = plans.data?.default_look;
    if (d) setLook({ theme: d.theme ?? 'aura-night', bg: d.bg ?? 'theme', density: d.density ?? 'normal' });
  }, [plans.data]);

  async function save() {
    setBusy(true);
    try {
      await call('admin_default_look_set', { look });
      notifyHaptic('success');
      popup('Standart ko‘rinish saqlandi ✅');
      plans.reload();
    } catch (e: any) { popup(e.message); }
    finally { setBusy(false); }
  }

  if (plans.loading && !plans.data) return <Spinner />;

  return (
    <div className="space-y-3">
      <div className="card p-4 space-y-3">
        <div>
          <p className="text-sm font-semibold">Standart ko‘rinish</p>
          <p className="text-[11px] text-tg-hint mt-0.5">
            Yangi foydalanuvchilar ilovani shu uslub, fon va o‘lcham bilan ko‘radi.
            Foydalanuvchi «Ko‘rinish» sahifasida o‘zgartirsa — uning tanlovi ustun bo‘ladi.
          </p>
        </div>

        <div>
          <p className="text-[11px] text-tg-hint mb-1.5">Uslub</p>
          <div className="flex flex-wrap gap-1.5">
            {LOOK_THEMES.map((t) => (
              <button key={t.k} onClick={() => setLook({ ...look, theme: t.k })}
                className={`px-2.5 py-1.5 rounded-xl text-[12px] ${look.theme === t.k ? 'bg-tg-btn text-tg-btnText' : 'bg-tg-surface'}`}>
                {t.name}
              </button>
            ))}
          </div>
        </div>

        <div>
          <p className="text-[11px] text-tg-hint mb-1.5">Fon</p>
          <div className="flex flex-wrap gap-1.5">
            {LOOK_BGS.map((b) => (
              <button key={b.k} onClick={() => setLook({ ...look, bg: b.k })}
                className={`px-2.5 py-1.5 rounded-xl text-[12px] ${look.bg === b.k ? 'bg-tg-btn text-tg-btnText' : 'bg-tg-surface'}`}>
                {b.name}
              </button>
            ))}
          </div>
        </div>

        <div>
          <p className="text-[11px] text-tg-hint mb-1.5">O‘lcham</p>
          <div className="look-seg">
            {LOOK_DENS.map((d) => (
              <button key={d.k} onClick={() => setLook({ ...look, density: d.k })}
                className={look.density === d.k ? 'on' : ''}>
                {d.name}
              </button>
            ))}
          </div>
        </div>

        <button onClick={save} disabled={busy}
          className="btn-primary w-full py-3 text-[14px] font-semibold disabled:opacity-50">
          {busy ? 'Saqlanmoqda…' : 'Standart ko‘rinishni saqlash'}
        </button>
      </div>
    </div>
  );
}
