import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { BrowserRouter, Routes, Route, NavLink, useLocation, useNavigate, Navigate } from 'react-router-dom';
import { initTelegram, getTgUser, haptic, showBackButton, isInTelegram } from './lib/telegram';
import { call, hasBackend, avatarUrl } from './lib/api';
import { AudioDock } from './components/AudioRoom';
import { peek } from './lib/cache';

// Sahifalar lazy — birinchi ochilish tez bo'lishi uchun (code splitting)
const StudentLessons = lazy(() => import('./pages/StudentLessons'));
const StudentLive = lazy(() => import('./pages/StudentLive'));
const Agent = lazy(() => import('./pages/Agent'));
const Games = lazy(() => import('./pages/Games'));
const ChatPage = lazy(() => import('./pages/StudentChat'));
const StudentResults = lazy(() => import('./pages/StudentResults'));
const StudentFinance = lazy(() => import('./pages/StudentFinance'));
const Tests = lazy(() => import('./pages/Tests'));
const Recitation = lazy(() => import('./pages/Recitation'));
const TeacherPanel = lazy(() => import('./pages/TeacherPanel'));
const AdminPanel = lazy(() => import('./pages/AdminPanel'));

type Profile = {
  id: string;
  role: 'student' | 'teacher' | 'admin';
  first_name: string;
  last_name?: string;
  username?: string;
  photo_url?: string;
  is_blocked?: boolean;
};

/* ---------------- Telegram uslubidagi ikonkalar ---------------- */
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
};

function Icon({ d, active }: { d: string; active?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={active ? 2.1 : 1.8}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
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
const APP_V = 43;

const VIEW_KEY = 'aura_view_as';
const VIEW_LABEL: Record<string, string> = { admin: 'Admin', teacher: 'O‘qituvchi', student: 'O‘quvchi' };

function Shell() {
  const [profile, setProfile] = useState<Profile | null>(null);
  // «Ko‘rinish» — admin ilovani har bir rol uchun sinab ko‘rishi uchun
  const [viewAs, setViewAs] = useState<'admin' | 'teacher' | 'student' | null>(() => {
    try { const v = localStorage.getItem(VIEW_KEY); return v === 'admin' || v === 'teacher' || v === 'student' ? v : null; }
    catch { return null; }
  });
  const [viewOpen, setViewOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [meOpen, setMeOpen] = useState(false);
  const setView = (v: 'admin' | 'teacher' | 'student' | null) => {
    setViewAs(v);
    try { if (v) localStorage.setItem(VIEW_KEY, v); else localStorage.removeItem(VIEW_KEY); } catch { /* ignore */ }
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

  useEffect(() => {
    showBackButton(loc.pathname !== '/', () => window.history.back());
  }, [loc.pathname]);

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
    // ilovaga qaytib kelganda ham tekshiramiz (uzoq ochiq qolgan bo'lsa)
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
  const isChat = loc.pathname === '/chat';


  // pastki panel — faqat eng muhim 4 ta yo'nalish (qolganlari shu bo'limlar ichida)
  const tabs: Tab[] = blocked
    ? [{ to: '/chat', icon: 'chat', name: 'Chat' }, { to: '/finance', icon: 'wallet', name: 'Moliya' }]
    : role === 'student'
      ? [
          { to: '/', icon: 'book', name: 'Darslar' },
          { to: '/chat', icon: 'chat', name: 'Chat' },
          { to: '/agent', icon: 'spark', name: 'AI' },
          { to: '/results', icon: 'chart', name: 'Natija' },
        ]
      : role === 'teacher'
        ? [
            { to: '/', icon: 'person', name: 'Panel' },
            { to: '/games', icon: 'grid', name: 'O‘yinlar' },
            { to: '/chat', icon: 'chat', name: 'Chat' },
            { to: '/agent', icon: 'spark', name: 'AI' },
            { to: '/finance', icon: 'wallet', name: 'Moliya' },
          ]
        : [
            { to: '/', icon: 'grid', name: 'Admin' },
            { to: '/games', icon: 'star' as keyof typeof I, name: 'O‘yinlar' },
            { to: '/chat', icon: 'chat', name: 'Chat' },
            { to: '/agent', icon: 'spark', name: 'AI' },
            { to: '/teacher', icon: 'person', name: 'Ustoz' },
          ];

  /* ☰ menyu — barcha qo'shimcha funksiyalar shu yerda (pastda faqat 4 ta asosiy bo'lim qoladi) */
  const menuItems = [
    { to: '/', icon: '📖', name: 'Darslar' },
    { to: '/tests', icon: '📝', name: 'Testlar' },
    { to: '/live', icon: '🎥', name: 'Jonli darslar' },
    { to: '/results', icon: '🏆', name: 'Natijalar' },
    { to: '/chat', icon: '💬', name: 'Guruh chati' },
    { to: '/agent', icon: '🧠', name: 'AI ustoz' },
    { to: '/games', icon: '🎮', name: 'O‘yinlar' },
    { to: '/finance', icon: '💳', name: 'To‘lov' },
    ...(role === 'teacher' || role === 'admin' ? [{ to: '/teacher', icon: '👨‍🏫', name: 'Ustoz paneli' }] : []),
    ...(role === 'admin' ? [{ to: '/admin', icon: '🛡', name: 'Admin panel' }] : []),
  ];

  return (
    <div className={`aura-app flex flex-col ${isChat ? 'h-full overflow-hidden' : 'min-h-full'}`}>
      {/* sarlavha: chapda ☰ (qo'shimcha funksiyalar), o'ngda profil rasmi + sozlamalar */}
      <header className="tg-header sticky top-0 z-30 flex items-center gap-2 px-3 h-[54px]">
        <button className="hamb" onClick={() => { setMenuOpen(true); haptic('light'); }} aria-label="bo‘limlar">
          <span /><span /><span />
        </button>
        <div className="flex-1 min-w-0 text-center">
          <p className="text-[14.5px] font-semibold leading-tight truncate">Arab tili · o‘quv platformasi</p>
          <p className="text-[11px] text-tg-hint leading-tight truncate">
            {blocked ? 'obuna tugagan' : role === 'admin' ? 'admin' : role === 'teacher' ? 'o‘qituvchi' : 'o‘quvchi'}
            {viewAs ? ' · sinov ko‘rinishi' : ''}
          </p>
        </div>
        <button className="profile-btn" onClick={() => { setMeOpen(true); haptic('light'); }} aria-label="profil va sozlamalar">
          <img
            src={avatarUrl(profile?.first_name, profile?.photo_url || st?.photo_url)}
            className="avatar w-8 h-8" alt="" loading="lazy" decoding="async"
          />
          <span className={`profile-dot ${blocked ? 'bad' : 'ok'}`} />
        </button>
      </header>

      {/* ☰ qo'shimcha funksiyalar oynasi */}
      {menuOpen && (
        <div className="fixed inset-0 z-50 bg-black/40" onClick={() => setMenuOpen(false)}>
          <div className="msg-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="act-handle" />
            <p className="seen-title">Barcha bo‘limlar</p>
            <div className="msg-acts">
              {menuItems.map((it) => (
                <button key={it.to + it.name} className={`msg-act ${loc.pathname === it.to ? 'on' : ''}`}
                  onClick={() => { setMenuOpen(false); haptic('light'); nav(it.to); }}>
                  <span className="msg-act-ic">{it.icon}</span>
                  <span className="flex-1 text-left">{it.name}</span>
                  <span className="text-tg-hint">›</span>
                </button>
              ))}
            </div>
            <button className="act-close" onClick={() => setMenuOpen(false)}>Yopish</button>
          </div>
        </div>
      )}

      {/* profil rasmi → sozlamalar */}
      {meOpen && (
        <div className="fixed inset-0 z-50 bg-black/40" onClick={() => setMeOpen(false)}>
          <div className="msg-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="act-handle" />
            <div className="flex items-center gap-3 mb-3">
              <img src={avatarUrl(profile?.first_name, profile?.photo_url || st?.photo_url)}
                className="avatar w-12 h-12" alt="" />
              <div className="min-w-0">
                <p className="text-[15px] font-semibold truncate">{profile?.first_name} {profile?.last_name}</p>
                <p className="text-[12px] text-tg-hint truncate">
                  {profile?.username ? `@${profile.username} · ` : ''}
                  {role === 'admin' ? 'admin' : role === 'teacher' ? 'o‘qituvchi' : 'o‘quvchi'}
                </p>
              </div>
            </div>
            <div className="msg-acts">
              {realRole === 'admin' && (
                <button className="msg-act" onClick={() => { setMeOpen(false); setViewOpen(true); haptic('light'); }}>
                  <span className="msg-act-ic">👁</span>
                  <span className="flex-1 text-left">Ko‘rinishni sinash</span>
                  <span className="text-[11.5px] text-tg-hint">{viewAs ? VIEW_LABEL[viewAs] : 'admin'}</span>
                </button>
              )}
              <button className="msg-act" onClick={() => { setMeOpen(false); haptic('light'); nav('/finance'); }}>
                <span className="msg-act-ic">💳</span><span className="flex-1 text-left">To‘lov va obuna</span>
              </button>
              <button className="msg-act" onClick={() => { setMeOpen(false); haptic('light'); nav('/results'); }}>
                <span className="msg-act-ic">📊</span><span className="flex-1 text-left">Natijalarim</span>
              </button>
              <div className="msg-act" style={{ opacity: .75 }}>
                <span className="msg-act-ic">ℹ️</span>
                <span className="flex-1 text-left">Ilova versiyasi</span>
                <span className="text-[11.5px] text-tg-hint">v{APP_V}</span>
              </div>
            </div>
            <button className="act-close" onClick={() => setMeOpen(false)}>Yopish</button>
          </div>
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
        <div className="fixed inset-0 z-50 bg-black/40" onClick={() => setViewOpen(false)}>
          <div className="msg-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="act-handle" />
            <p className="seen-title">👁 Qaysi ko‘rinishda sinab ko‘rasiz?</p>
            <p className="seen-sub">Ilova tanlangan rol uchun qanday ishlashini ko‘rasiz. Ma’lumotlaringiz o‘zgarmaydi.</p>
            <div className="msg-acts">
              {(['admin', 'teacher', 'student'] as const).map((v) => (
                <button key={v} className={`msg-act ${role === v ? 'on' : ''}`} onClick={() => setView(v)}>
                  <span className="msg-act-ic">{v === 'admin' ? '🛡' : v === 'teacher' ? '👨‍🏫' : '🎓'}</span>
                  <span>{VIEW_LABEL[v]}</span>
                  {role === v && <span className="ml-auto text-[12px] text-tg-accent">✓</span>}
                </button>
              ))}
              <button className="msg-act" onClick={() => setView(null)}>
                <span className="msg-act-ic">↺</span><span>Asl rolim (admin)</span>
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
            <Route path="/tests" element={<Tests />} />
            <Route path="/lessons" element={<StudentLessons />} />
            <Route path="/recitation" element={<Recitation />} />
            {/* ustoz/admin paneli faqat shu rolga — o‘quvchi uchun umuman yo‘q */}
            <Route path="/teacher" element={role === 'teacher' || role === 'admin' ? <TeacherPanel /> : <Navigate to="/" replace />} />
            <Route path="/admin" element={role === 'admin' ? <AdminPanel /> : <Navigate to="/" replace />} />
            <Route path="*" element={<Navigate to="/" />} />
          </Routes>
          </Boundary>
        </Suspense>
      </main>

      {stale && (
        <button onClick={hardReload}
          className="fixed left-1/2 -translate-x-1/2 top-2 z-40 flex items-center gap-2 px-3 py-2 rounded-full text-[12px] font-semibold"
          style={{ background: 'var(--tg-btn)', color: 'var(--tg-btn-text)', boxShadow: '0 6px 20px rgba(0,0,0,.28)' }}>
          <span>⟳</span> Yangi versiya — yangilash
        </button>
      )}

      {/* jonli ovoz xonasi + mini-pleyer (sahifa almashsa ham davom etadi) */}
      <AudioDock />

      {/* Telegram pastki tabbar */}
      <nav className="tg-tabbar fixed bottom-0 left-0 right-0 z-30">
        <div className="max-w-lg mx-auto flex">
          {tabs.map((t) => (
            <NavLink key={t.to} to={t.to} end={t.to === '/'} onClick={() => haptic('light')}
              className={({ isActive }) => `tg-tab ${t.to === '/agent' ? 'tg-tab-ai' : ''} ${isActive ? 'is-active' : ''}`}>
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

const basename = import.meta.env.BASE_URL.replace(/\/$/, '') || '/';
export default function App() {
  return (
    <BrowserRouter basename={basename}>
      <Shell />
    </BrowserRouter>
  );
}
