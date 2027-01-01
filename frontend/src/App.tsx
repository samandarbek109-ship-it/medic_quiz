import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { BrowserRouter, Routes, Route, NavLink, useLocation, useNavigate, Navigate } from 'react-router-dom';
import { initTelegram, getTgUser, haptic, showBackButton, isInTelegram, popup } from './lib/telegram';
import { call, hasBackend, avatarUrl, getAsUser, setAsUser } from './lib/api';
import { applyRemoteLook } from './lib/look';
import { AudioDock } from './components/AudioRoom';
import { peek } from './lib/cache';
import { panelSections, type PanelSection } from './lib/panelSections';

// Sahifalar lazy — birinchi ochilish tez bo'lishi uchun (code splitting)
const StudentLessons = lazy(() => import('./pages/StudentLessons'));
const StudentLive = lazy(() => import('./pages/StudentLive'));
const Agent = lazy(() => import('./pages/Agent'));
const Games = lazy(() => import('./pages/Games'));
const ChatPage = lazy(() => import('./pages/StudentChat'));
const StudentResults = lazy(() => import('./pages/StudentResults'));
const StudentFinance = lazy(() => import('./pages/StudentFinance'));
const StudentQa = lazy(() => import('./pages/StudentQa'));
const Tests = lazy(() => import('./pages/Tests'));
const Recitation = lazy(() => import('./pages/Recitation'));
const Book = lazy(() => import('./pages/Book'));
const TeacherPanel = lazy(() => import('./pages/TeacherPanel'));
const AdminPanel = lazy(() => import('./pages/AdminPanel'));
const Look = lazy(() => import('./pages/Look'));
const YouTubePage = lazy(() => import('./pages/YouTube'));

type Profile = {
  id: string;
  role: 'student' | 'teacher' | 'admin';
  first_name: string;
  last_name?: string;
  username?: string;
  photo_url?: string;
  is_blocked?: boolean;
};

/* ---------------- Telegram uslubidagi ikonkalar (bir xil qalinlik) ---------------- */
const I = {
  book: 'M4 5.5A2.5 2.5 0 0 1 6.5 3H19v16.5H6.5A2.5 2.5 0 0 0 4 22z',
  video: 'M15 10.5 21 7v10l-6-3.5M3 7.5A1.5 1.5 0 0 1 4.5 6h9A1.5 1.5 0 0 1 15 7.5v9A1.5 1.5 0 0 1 13.5 18h-9A1.5 1.5 0 0 1 3 16.5z',
  chat: 'M21 11.5a8.4 8.4 0 0 1-9 8.4 9.9 9.9 0 0 1-2.9-.4L4 21l1.6-3.7A8.4 8.4 0 1 1 21 11.5z',
  chart: 'M4 20V10m5 10V4m5 16v-7m5 7V8',
  spark: 'M12 3l1.9 4.6L18.5 9.5 13.9 11.4 12 16l-1.9-4.6L5.5 9.5l4.6-1.9zM18.5 15.5l.9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9z',
  wallet: 'M3 8.5A2.5 2.5 0 0 1 5.5 6H18a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3H5.5A2.5 2.5 0 0 1 3 16.5zM16 12.5h2',
  grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  person: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 21a7.5 7.5 0 0 1 15 0',
  star: 'M12 3.6l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.8-5.2 2.8 1-5.8L3.5 9.8l5.9-.9z',
  menu: 'M4 7h16M4 12h16M4 17h10',
  check: 'M4.5 12.5 9.5 17.5 19.5 6.5',
};

function Icon({ d, active, size = 22 }: { d: string; active?: boolean; size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor"
      strokeWidth={active ? 2 : 1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

/** Bitta sahifadagi xato butun ilovani "oq ekran"ga aylantirmasin */
class Boundary extends Component<{ children: ReactNode; resetKey: string }, { err: string | null }> {
  state = { err: null as string | null };
  static getDerivedStateFromError(e: any) { return { err: e?.message ?? 'Xatolik' }; }
  static getDerivedStateFromProps(props: any, st: any) {
    return props.resetKey !== st.resetKey ? { err: null, resetKey: props.resetKey } : null;
  }
  componentDidCatch(e: any) { console.error('UI xatosi:', e); }
  render() {
    if (!this.state.err) return this.props.children;
    return (
      <div className="card p-5 text-center text-[13.5px]">
        <p className="text-[15px] font-semibold mb-1">Sahifa yuklanmadi</p>
        <p className="text-tg-hint mb-3">{this.state.err}</p>
        <button className="btn-primary px-4 py-2 text-[14px]" onClick={() => { this.setState({ err: null }); location.reload(); }}>
          Qayta yuklash
        </button>
      </div>
    );
  }
}

function PageSkeleton() {
  return (
    <div className="space-y-2 pt-1">
      {[0, 1, 2].map((i) => <div key={i} className="skeleton h-16 w-full" />)}
    </div>
  );
}

function GuestScreen() {
  return (
    <div className="arabesque min-h-full flex flex-col items-center justify-center gap-4 px-6 text-center">
      <div className="text-5xl">📖</div>
      <h1 className="text-xl font-semibold">Arab tili — o'quv platformasi</h1>
      <p className="text-sm text-tg-hint">
        Darslar, testlar, jonli darslar, yozib olingan darslar va guruh chati — hammasi bitta joyda.
        Ilova Telegram Mini App sifatida ishlaydi: uni botimiz orqali oching.
      </p>
      <div className="card p-4 text-left text-xs text-tg-hint space-y-1">
        <p>1. Botni oching va <b>/start</b> bosing</p>
        <p>2. Pastdagi «Ochish» tugmasi orqali ilovaga kiring</p>
        <p>3. Profil avtomatik yaratiladi — darslar darhol ochiladi</p>
      </div>
    </div>
  );
}

type Tab = { to: string; icon: keyof typeof I; name: string };

/** ilova versiyasi — `public/version.json` bilan solishtiriladi (eski kesh aniqlanadi) */
const APP_V = 63;

const VIEW_KEY = 'aura_view_as';
const VIEW_LABEL: Record<string, string> = { admin: 'Admin', teacher: 'O‘qituvchi', student: 'O‘quvchi' };

type Rank = { rank: number; score: number; total: number };
type Progress = { done: number; total: number; ready: boolean; finished: { id: string; title: string }[] };
type ProfStat = Progress & { rank: Rank | null };

function Shell() {
  const [profile, setProfile] = useState<Profile | null>(null);
  // «Ko‘rinish» — admin ilovani har bir rol uchun sinab ko‘rishi uchun
  const [viewAs, setViewAs] = useState<'admin' | 'teacher' | 'student' | null>(() => {
    try { const v = localStorage.getItem(VIEW_KEY); return v === 'admin' || v === 'teacher' || v === 'student' ? v : null; }
    catch { return null; }
  });
  const [viewOpen, setViewOpen] = useState(false);
  /* «ustoz kabineti» — admin boshqa ustoz maydonida ishlayotganda (lib/api dagi asUserId) */
  const [cabinet, setCabinet] = useState<{ id: string; name: string } | null>(() => getAsUser());
  const [menuOpen, setMenuOpen] = useState(false);
  const [profOpen, setProfOpen] = useState(false);
  const [panelList, setPanelList] = useState<PanelSection[]>([]);
  const setView = (v: 'admin' | 'teacher' | 'student' | null) => {
    setViewAs(v);
    try { if (v) localStorage.setItem(VIEW_KEY, v); else localStorage.removeItem(VIEW_KEY); } catch { /* ignore */ }
    /* rol ko'rinishi o'zgarsa — «ustoz kabineti» rejimidan chiqamiz */
    if (v !== 'teacher' && getAsUser()) {
      setAsUser(null);
      setCabinet(null);
      try { localStorage.removeItem('mq_cache_v1'); } catch { /* ignore */ }
    }
    setViewOpen(false);
    haptic('light');
  };
  const [loading, setLoading] = useState(hasBackend && isInTelegram());
  const [error, setError] = useState<string | null>(null);
  const loc = useLocation();
  const nav = useNavigate();

  useEffect(() => {
    initTelegram();
    if (!hasBackend || !isInTelegram()) { setLoading(false); return; }
    call<{ profile: Profile }>('me')
      .then((r) => setProfile(r.profile))
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  /* serverdagi ko'rinish: admin belgilagan standart + foydalanuvchining o'z tanlovi */
  useEffect(() => {
    if (!hasBackend || !isInTelegram()) return;
    call<any>('look_get')
      .then((r) => { applyRemoteLook(r?.default, r?.mine); })
      .catch(() => { /* keshdagi/mahalliy ko'rinish qoladi */ });
  }, []);

  /* «ustoz kabineti» (asUserId) — faqat admin uchun; boshqa rolga o'tsa tozalanadi */
  useEffect(() => {
    if (profile && profile.role !== 'admin' && getAsUser()) setAsUser(null);
  }, [profile]);

  /* ustozning shaxsiy havolasi (?invite=token) — ochilgan zahoti guruhga qo'shiladi */
  useEffect(() => {
    if (!hasBackend || !isInTelegram()) return;
    const token = new URLSearchParams(window.location.search).get('invite');
    if (!token) return;
    call<any>('invite_join', { token })
      .then((r) => { if (r?.ok) popup(`✅ «${r.teacher ?? 'Ustoz'}» guruhiga qo‘shildiڭىز`); })
      .catch(() => { /* havola active bo'lmasa — jim */ });
  }, []);

  useEffect(() => {
    showBackButton(loc.pathname !== '/', () => window.history.back());
  }, [loc.pathname]);

  useEffect(() => panelSections.subscribe(() => setPanelList([...panelSections.list()])), []);

  // bo'sh vaqtda chat chunk'ini oldindan yuklaymiz — chat bir zumda ochiladi
  useEffect(() => {
    if (!profile) return;
    const idle = (cb: () => void) =>
      'requestIdleCallback' in window ? (window as any).requestIdleCallback(cb, { timeout: 3000 }) : setTimeout(cb, 1800);
    const id = idle(() => { import('./pages/StudentChat'); });
    return () => {
      if ('cancelIdleCallback' in window && typeof id === 'number') (window as any).cancelIdleCallback(id);
    };
  }, [profile]);

  // eski keshni aniqlash: serverdagi versiya boshqacha bo'lsa — "yangilash" taklif qilinadi
  const [stale, setStale] = useState(false);
  useEffect(() => {
    let dead = false;
    const check = () => {
      fetch(`${import.meta.env.BASE_URL}version.json?t=${Date.now()}`, { cache: 'no-store' })
        .then((r) => r.json())
        .then((j) => {
          if (dead) return;
          const v = Number(j?.v);
          if (!v || v === APP_V) return;
          // bir marta avtomatik yangilaymiz (?v= — keshni chetlab o'tadi)
          const key = 'aura_seen_v';
          let seen = '';
          try { seen = sessionStorage.getItem(key) ?? ''; } catch { /* ignore */ }
          if (seen === String(v)) { setStale(true); return; }
          try { sessionStorage.setItem(key, String(v)); } catch { /* ignore */ }
          const u = new URL(location.href);
          u.searchParams.set('v', String(v));
          location.replace(u.toString());
        })
        .catch(() => { /* jim */ });
    };
    check();
    const onVis = () => { if (document.visibilityState === 'visible') check(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { dead = true; document.removeEventListener('visibilitychange', onVis); };
  }, []);

  const hardReload = async () => {
    try {
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
      if (navigator.serviceWorker) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister()));
      }
    } catch { /* ignore */ }
    location.reload();
  };

  // oxirgi faollik: ilova ochilganda va har 5 daqiqada "men onlaynman" signali
  useEffect(() => {
    if (!profile) return;
    const beat = () => { call('chat_touch', {}).catch(() => { /* jim */ }); };
    beat();
    const t = setInterval(beat, 5 * 60 * 1000);
    return () => clearInterval(t);
  }, [profile]);

  /* 🔴 jonli efir indikatori — keshdan darhol, keyin 90 soniyada bir yangilanadi */
  const [liveNow, setLiveNow] = useState<any>(() => {
    const rows = peek<any[]>('live_list', {}, 3600_000) ?? [];
    return rows.find((r: any) => r.is_live) ?? null;
  });
  useEffect(() => {
    if (!isInTelegram() || !hasBackend) return;
    let dead = false;
    const pull = () => call<any[]>('live_list').then((rows) => {
      if (!dead) setLiveNow((rows ?? []).find((r: any) => r.is_live) ?? null);
    }).catch(() => {});
    const t = setTimeout(pull, 1200);
    const iv = setInterval(pull, 90000);
    return () => { dead = true; clearTimeout(t); clearInterval(iv); };
  }, []);

  /* profil oynasi: bajarilgan darslar + reytingdagi o'rin (keshdan darhol, keyin yangilanadi) */
  const [prog, setProg] = useState<ProfStat>(() => {
    const cat = peek<any>('catalog');
    const res = peek<any>('results');
    return { ...readProgress(cat), rank: readRank(res) };
  });
  useEffect(() => {
    if (!profOpen) return;
    let dead = false;
    Promise.all([
      call<any>('catalog').catch(() => peek<any>('catalog')),
      call<any>('results').catch(() => peek<any>('results')),
    ]).then(([cat, res]) => {
      if (dead) return;
      setProg({ ...readProgress(cat), rank: readRank(res) });
    }).catch(() => { /* kesh bilan qolamiz */ });
    return () => { dead = true; };
  }, [profOpen]);

  if (loading) {
    return (
      <div className="min-h-full px-4 pt-6">
        <div className="flex items-center gap-3 mb-4">
          <div className="skeleton w-10 h-10 rounded-full" />
          <div className="flex-1 space-y-2">
            <div className="skeleton h-3.5 w-32" />
            <div className="skeleton h-2.5 w-20" />
          </div>
        </div>
        <PageSkeleton />
      </div>
    );
  }
  if (!hasBackend) return <div className="p-6 text-center text-sm text-rose-500">Supabase sozlanmagan (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY)</div>;
  if (!isInTelegram()) return <GuestScreen />;
  if (error) return <div className="p-6 text-center text-sm text-rose-500">{error}</div>;

  const st = getTgUser();
  const realRole = profile?.role ?? 'student';
  // faqat haqiqiy admin ko‘rinishni almashtira oladi
  const role: 'admin' | 'teacher' | 'student' = realRole === 'admin' && viewAs ? viewAs : realRole;
  const blocked = !!profile?.is_blocked;
  const asUser = cabinet;
  const inCabinet = realRole === 'admin' && !!asUser;
  const isChat = loc.pathname === '/chat';
  const fullName = [profile?.first_name, profile?.last_name].filter(Boolean).join(' ') || 'O‘quvchi';

  // AI va O'yin — header ichida profile yonida (Claude style — faqat ikonka, yozuv yo'q)
  const isStudent = role === 'student';
  const aiIcon = '🤖', gameIcon = '🎮';

  // pastki panel — faqat 3 ta asosiy yo'nalish
  const tabs: Tab[] = blocked
    ? [{ to: '/chat', icon: 'chat', name: 'Guruhlar' }, { to: '/finance', icon: 'wallet', name: 'To‘lov' }]
    : role === 'student'
      ? [
          { to: '/', icon: 'book', name: 'Darslar' },
          { to: '/chat', icon: 'chat', name: 'Guruhlar' },
          { to: '/results', icon: 'chart', name: 'Reyting' },
        ]
      : role === 'teacher'
        ? [
            { to: '/', icon: 'person', name: 'Panel' },
            { to: '/chat', icon: 'chat', name: 'Guruhlar' },
            { to: '/results', icon: 'chart', name: 'Reyting' },
          ]
        : [
            { to: '/', icon: 'grid', name: 'Admin' },
            { to: '/chat', icon: 'chat', name: 'Guruhlar' },
            { to: '/results', icon: 'chart', name: 'Reyting' },
          ];

  /* menyu — barcha qo'shimcha funksiyalar ustun ko'rinishida */
  /* Menyu — FAQAT pastdagi 3 tabda yo‘q bo‘lgan bo‘limlar.
     Darslar · Guruhlar · Reyting pastda turadi, bu yerda takrorlanmaydi. */
  const menuItems = [
    { to: '/look', icon: '🎨', name: 'Ko‘rinish va fon' },
    { to: '/kitob', icon: '📖', name: 'Kitob · 23 dars qoidasi' },
    { to: '/youtube', icon: '▶️', name: 'YouTube darslari' },
    { to: '/live', icon: '🎥', name: 'Jonli darslar' },
    ...(role === 'student' ? [] : [{ to: '/tests', icon: '📝', name: 'Testlar bazasi' }]),
    { to: '/finance', icon: '💳', name: 'To‘lov va obuna' },
    ...(role === 'student' ? [{ to: '/qa', icon: '❓', name: 'Savol-javob' }] : []),
  ];

  return (
    <div className={`aura-app flex flex-col ${isChat ? 'h-full overflow-hidden' : 'min-h-full'}`}>
      {/* fon qatlami: Madina / oq / qora / o'z rasmi (uslub fonida ko'rinmaydi) */}
      <div className="app-bg" aria-hidden="true" />
      {/* yuqori chap: profil surati + AI + O'yin ikonkalari (Claude style — faqat ikonka) */}
      <header className="tg-header sticky top-0 z-30">
        <div className="hg">
          <button className="prof" onClick={() => { setProfOpen(true); haptic('light'); }} aria-label="profil va ko'rinish">
            <img
              src={avatarUrl(profile?.first_name, profile?.photo_url || st?.photo_url)}
              className="avatar w-10 h-10" alt="" decoding="async"
            />
            <span className={`profile-dot ${blocked ? 'bad' : 'ok'}`} />
          </button>
          {isStudent && (
            <div className="hg-icons">
              <button className="hg-icon" onClick={() => { haptic('light'); nav('/agent'); }} aria-label="AI ustoz">
                <span className="hg-icon-emoji">🤖</span>
              </button>
              <button className="hg-icon" onClick={() => { haptic('light'); nav('/games'); }} aria-label="So'z o'yini">
                <span className="hg-icon-emoji">🎮</span>
              </button>
            </div>
          )}
          <button className="hg-menu" onClick={() => { setMenuOpen(true); haptic('light'); }} aria-label="bo‘limlar">
            <Icon d={I.menu} size={22} />
          </button>
        </div>
      </header>

      {/* PROFIL: bajarilgan darslar + reytingdagi o'rin */}
      {profOpen && (
        <div className="sheet-wrap" onClick={() => setProfOpen(false)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <div className="act-handle" />
            <div className="prof-top">
              <img src={avatarUrl(profile?.first_name, profile?.photo_url || st?.photo_url)} className="avatar w-14 h-14" alt="" />
              <div className="min-w-0 flex-1">
                <p className="prof-name">{fullName}</p>
                <p className="prof-role">
                  {profile?.username ? `@${profile.username} · ` : ''}
                  {role === 'admin' ? 'admin' : role === 'teacher' ? 'o‘qituvchi' : 'o‘quvchi'}
                  {inCabinet ? ` · ${asUser?.name} kabineti` : ''}
                </p>
              </div>
              {realRole === 'admin' && (
                <button className="view-chip" onClick={() => { setProfOpen(false); setViewOpen(true); haptic('light'); }}>
                  <span>👁</span><span className="view-chip-tx">{viewAs ? VIEW_LABEL[viewAs] : 'Ko‘rinish'}</span>
                </button>
              )}
            </div>

            <button className="menu-row" style={{ width: '100%', marginTop: 4 }}
              onClick={() => { setProfOpen(false); haptic('light'); nav('/look'); }}>
              <span className="menu-ic">🎨</span>
              <span className="flex-1 text-left">Ko‘rinish · uslub va fon</span>
              <span className="menu-go">›</span>
            </button>

            <div className="stat-row">
              <button className="stat" onClick={() => { setProfOpen(false); haptic('light'); nav('/results'); }}>
                <span className="stat-k">Reytingdagi o‘rningiz</span>
                <span className="stat-v">{prog.rank ? `${prog.rank.rank}-o‘rin` : '—'}</span>
                <span className="stat-s">{prog.rank ? `${prog.rank.score} ball · ${prog.rank.total} o‘quvchi` : 'hali ball yo‘q'}</span>
              </button>
              <div className="stat">
                <span className="stat-k">Bajarilgan darslar</span>
                <span className="stat-v">{prog.done}/{prog.total || '—'}</span>
                <span className="stat-s">{prog.total ? `${Math.round((prog.done / prog.total) * 100)}% tugallandi` : 'yuklanmoqda…'}</span>
              </div>
            </div>

            <p className="seen-title">Tugatilgan darslar</p>
            {prog.finished.length === 0 ? (
              <p className="sheet-empty">Hali dars tugatilmagan. Birinchi darsdan boshlang — video, test va kartalar bir joyda.</p>
            ) : (
              <div className="done-list">
                {prog.finished.slice(0, 6).map((l) => (
                  <div key={l.id} className="done-item">
                    <span className="done-ic"><Icon d={I.check} size={15} /></span>
                    <span className="flex-1 min-w-0 truncate">{l.title}</span>
                  </div>
                ))}
                {prog.finished.length > 6 && <p className="sheet-empty">yana {prog.finished.length - 6} dars</p>}
              </div>
            )}

            <button className="act-close" onClick={() => setProfOpen(false)}>Yopish</button>
          </div>
        </div>
      )}

      {/* MENYU: bo'limlar (va panel bo'limlari) ustun ko'rinishida */}
      {menuOpen && (
        <div className="sheet-wrap" onClick={() => setMenuOpen(false)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <div className="act-handle" />
            <p className="sheet-title">Bo‘limlar</p>
            <div className="menu-col">
              {menuItems.map((it) => (
                <button key={it.to + it.name} className={`menu-row ${loc.pathname === it.to ? 'on' : ''}`}
                  onClick={() => { setMenuOpen(false); haptic('light'); nav(it.to); }}>
                  <span className="menu-ic">{it.icon}</span>
                  <span className="flex-1 text-left">{it.name}</span>
                  <span className="menu-go">›</span>
                </button>
              ))}
              {panelList.length > 0 && (
                <>
                  <p className="seen-title mt-3">Panel bo‘limlari</p>
                  {panelList.map((s) => (
                    <button key={s.id} className="menu-row"
                      onClick={() => { panelSections.pick(s.id); setMenuOpen(false); haptic('light'); nav('/'); }}>
                      <span className="menu-ic menu-ic-svg">
                        <Icon d={I[(s.icon as keyof typeof I)] ?? I.grid} size={18} />
                      </span>
                      <span className="flex-1 text-left">{s.label}</span>
                      <span className="menu-go">›</span>
                    </button>
                  ))}
                </>
              )}
            </div>
            <button className="act-close" onClick={() => setMenuOpen(false)}>Yopish</button>
          </div>
        </div>
      )}

      {inCabinet && (
        <div className="cabinet-bar">
          <span className="min-w-0 truncate">👁 <b>{asUser?.name}</b> kabineti</span>
          <button
            onClick={() => {
              setAsUser(null);
              setCabinet(null);
              try { localStorage.removeItem('mq_cache_v1'); } catch { /* ignore */ }
              /* kesh tozalangach ma'lumot yangilanadi */
              location.reload();
            }}
            className="shrink-0 px-2 py-1 rounded-lg bg-tg-surface text-[11px] font-semibold">
            Chiqish
          </button>
        </div>
      )}

      {liveNow && loc.pathname !== '/live' && (
        <NavLink to="/live" className="live-banner" onClick={() => haptic('light')}>
          <span className="live-dot" />
          <span className="flex-1 min-w-0 truncate">Jonli efir: {liveNow.title}</span>
          <span className="text-tg-accent">qo‘shilish →</span>
        </NavLink>
      )}

      {/* --- rejim tanlash: admin / o‘qituvchi / o‘quvchi --- */}
      {viewOpen && (
        <div className="sheet-wrap" onClick={() => setViewOpen(false)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <div className="act-handle" />
            <p className="sheet-title">👁 Qaysi ko‘rinishda sinab ko‘rasiz?</p>
            <p className="sheet-sub">Ilova tanlangan rol uchun qanday ishlashini ko‘rasiz. Ma’lumotlaringiz o‘zgarmaydi.</p>
            <div className="menu-col">
              {(['admin', 'teacher', 'student'] as const).map((v) => (
                <button key={v} className={`menu-row ${role === v ? 'on' : ''}`} onClick={() => setView(v)}>
                  <span className="menu-ic">{v === 'admin' ? '🛡' : v === 'teacher' ? '👨‍🏫' : '🎓'}</span>
                  <span className="flex-1 text-left">{VIEW_LABEL[v]}</span>
                  {role === v && <span className="menu-go text-tg-accent">✓</span>}
                </button>
              ))}
              <button className="menu-row" onClick={() => setView(null)}>
                <span className="menu-ic">↺</span><span className="flex-1 text-left">Asl rolim (admin)</span>
              </button>
            </div>
            <button className="act-close" onClick={() => setViewOpen(false)}>Yopish</button>
          </div>
        </div>
      )}

      <main
        className={`w-full max-w-lg mx-auto px-3 ${
          isChat ? 'flex-1 min-h-0 pt-1 pb-[86px] flex flex-col overflow-hidden' : 'flex-1 pt-3 pb-[104px]'
        }`}
      >
        <Suspense fallback={<PageSkeleton />}>
          <Boundary resetKey={loc.pathname}>
          <Routes>
            <Route path="/" element={role === 'student' ? <StudentLessons /> : role === 'teacher' ? <TeacherPanel /> : <AdminPanel />} />
            <Route path="/live" element={<StudentLive />} />
            <Route path="/agent" element={<Agent />} />
            <Route path="/games" element={<Games />} />
            <Route path="/chat" element={<ChatPage role={role} />} />
            <Route path="/results" element={<StudentResults />} />
            <Route path="/finance" element={<StudentFinance />} />
            <Route path="/qa" element={<StudentQa />} />
            <Route path="/tests" element={<Tests />} />
            <Route path="/lessons" element={<StudentLessons />} />
            <Route path="/recitation" element={<Recitation />} />
            <Route path="/look" element={<Look />} />
            <Route path="/youtube" element={<YouTubePage />} />
            <Route path="/kitob" element={<Book />} />
            <Route path="/kitob/:n" element={<Book />} />
            {/* ustoz/admin paneli faqat shu rolga — o‘quvchi uchun umuman yo‘q */}
            <Route path="/teacher" element={role === 'teacher' || role === 'admin' ? <TeacherPanel /> : <Navigate to="/" replace />} />
            <Route path="/admin" element={role === 'admin' ? <AdminPanel /> : <Navigate to="/" replace />} />
            <Route path="*" element={<Navigate to="/" />} />
          </Routes>
          </Boundary>
        </Suspense>
      </main>

      {stale && (
        <button onClick={hardReload} className="stale-pill">
          <span>⟳</span> Yangi versiya — yangilash
        </button>
      )}

      {/* jonli ovoz xonasi + mini-pleyer (sahifa almashsa ham davom etadi) */}
      <AudioDock />

      {/* Telegram pastki tabbar — 3 ta asosiy bo'lim */}
      <nav className="tg-tabbar fixed bottom-0 left-0 right-0 z-30">
        <div className="max-w-lg mx-auto flex">
          {tabs.map((t) => (
            <NavLink key={t.to} to={t.to} end={t.to === '/'} onClick={() => haptic('light')}
              className={({ isActive }) => `tg-tab ${isActive ? 'is-active' : ''}`}>
              {({ isActive }) => (
                <>
                  <Icon d={I[t.icon]} active={isActive} />
                  <span data-active={isActive} className={isActive ? 'text-tg-accent' : ''}>{t.name}</span>
                </>
              )}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}

/* ---------------- keshdan o'qish yordamchilari ---------------- */

function readProgress(cat: any): Progress {
  const lessons: any[] = cat?.lessons ?? [];
  const finished = lessons
    .filter((l) => l?.completed || (Number(l?.progress?.watched_percent ?? 0) >= 95 && Number(l?.stars ?? 0) > 0))
    .map((l) => ({ id: String(l.id), title: String(l.title ?? 'Dars') }));
  return {
    done: Number(cat?.completed ?? finished.length) || 0,
    total: Number(cat?.total ?? lessons.length) || 0,
    ready: !!cat,
    finished,
  };
}

function readRank(res: any): Rank | null {
  const b = res?.leaderboard?.total;
  if (!b?.my_rank) return null;
  return {
    rank: Number(b.my_rank) || 0,
    score: Math.round(Number(b.my_score ?? 0)) || 0,
    total: Number(b.total_students ?? b.students ?? b.top?.length ?? 0) || 0,
  };
}

const basename = import.meta.env.BASE_URL.replace(/\/$/, '') || '/';
export default function App() {
  return (
    <BrowserRouter basename={basename}>
      <Shell />
    </BrowserRouter>
  );
}
