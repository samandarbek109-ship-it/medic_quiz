import { useEffect, useState } from 'react';
import { BrowserRouter, Routes, Route, NavLink, useLocation, Navigate } from 'react-router-dom';
import { initTelegram, getTgUser, haptic, showBackButton, isInTelegram } from './lib/telegram';
import { call, hasBackend } from './lib/api';
import { Spinner } from './hooks/useApi';
import StudentLessons from './pages/StudentLessons';
import StudentLive from './pages/StudentLive';
import ChatPage from './pages/StudentChat';
import StudentResults from './pages/StudentResults';
import StudentFinance from './pages/StudentFinance';
import Tests from './pages/Tests';
import Recitation from './pages/Recitation';
import TeacherPanel from './pages/TeacherPanel';
import AdminPanel from './pages/AdminPanel';

type Profile = { id: string; role: 'student' | 'teacher' | 'admin'; first_name: string; last_name?: string; username?: string; photo_url?: string; is_blocked?: boolean };

function GuestScreen() {
  return (
    <div className="min-h-full flex flex-col items-center justify-center gap-4 px-6 text-center">
      <div className="text-5xl">🩺</div>
      <h1 className="text-xl font-bold">Medic Quiz — Ta'lim platformasi</h1>
      <p className="text-sm text-slate-400">
        Platforma Telegram Mini App sifatida ishlaydi. Iltimos, uni Telegram botingiz orqali oching — barcha ma'lumotlar
        haqiqiy bazadan (Supabase) yuklanadi.
      </p>
      <div className="card p-4 text-left text-xs text-slate-400 space-y-1">
        <p>1. @BotFather → bot yarating</p>
        <p>2. /setmenubutton → shu sayt manzilini kiriting</p>
        <p>3. Botni oching — profil avtomatik yaratiladi</p>
      </div>
    </div>
  );
}

function Shell() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(hasBackend && isInTelegram());
  const [error, setError] = useState<string | null>(null);
  const loc = useLocation();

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

  if (loading) return <Spinner label="Profil yuklanmoqda…" />;
  if (!hasBackend) return <div className="p-6 text-center text-sm text-rose-300">Supabase sozlanmagan (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY)</div>;
  if (!isInTelegram()) return <GuestScreen />;
  if (error) return <div className="p-6 text-center text-sm text-rose-300">{error}</div>;

  const st = getTgUser();
  const role = profile?.role ?? 'student';
  const blocked = !!profile?.is_blocked;

  const tabs = blocked
    ? [{ to: '/finance', label: '💳', name: 'Moliya' }, { to: '/chat', label: '💬', name: 'Chat' }]
    : role === 'student'
      ? [
          { to: '/', label: '📚', name: 'Darslar' }, { to: '/live', label: '🎥', name: 'Jonli' },
          { to: '/chat', label: '💬', name: 'Chat' }, { to: '/results', label: '📊', name: 'Natija' },
          { to: '/finance', label: '💳', name: 'Moliya' },
        ]
      : role === 'teacher'
        ? [
            { to: '/', label: '🧑‍🏫', name: 'Panel' },
            { to: '/chat', label: '💬', name: 'Chat' },
            { to: '/finance', label: '💳', name: 'Moliya' },
          ]
        : [
            { to: '/', label: '🛠', name: 'Admin' },
            { to: '/teacher', label: '🧑‍🏫', name: 'Ustoz' },
            { to: '/chat', label: '💬', name: 'Chat' },
            { to: '/finance', label: '💳', name: 'Moliya' },
          ];

  return (
    <div className="min-h-full flex flex-col">
      <header className="sticky top-0 z-20 backdrop-blur bg-[var(--tg-theme-bg-color)]/95 border-b border-white/10 px-4 py-3 flex items-center gap-3">
        <img src={profile?.photo_url || st?.photo_url || `https://ui-avatars.com/api/?name=${encodeURIComponent(profile?.first_name ?? 'U')}`}
          className="w-10 h-10 rounded-full" alt="" />
        <div className="flex-1 min-w-0">
          <p className="font-bold text-sm truncate">{profile?.first_name} {profile?.last_name}</p>
          <p className="text-xs text-slate-400 truncate">
            @{profile?.username ?? '—'} · {role}{blocked ? ' · bloklangan' : ''}
          </p>
        </div>
      </header>

      <main className="flex-1 px-4 py-4 max-w-lg w-full mx-auto pb-24">
        <Routes>
          <Route path="/" element={role === 'student' ? <StudentLessons /> : role === 'teacher' ? <TeacherPanel /> : <AdminPanel />} />
          <Route path="/live" element={<StudentLive />} />
          <Route path="/chat" element={<ChatPage role={role} />} />
          <Route path="/results" element={<StudentResults />} />
          <Route path="/finance" element={<StudentFinance />} />
          <Route path="/tests" element={<Tests />} />
          <Route path="/recitation" element={<Recitation />} />
          <Route path="/teacher" element={<TeacherPanel />} />
          <Route path="/admin" element={<AdminPanel />} />
          <Route path="*" element={<Navigate to="/" />} />
        </Routes>
        {role === 'student' && !blocked && (
          <div className="flex gap-2 mt-4">
            <NavLink to="/tests" onClick={() => haptic()} className="flex-1 card p-3 text-center text-xs">
              📝 Testlar
            </NavLink>
            <NavLink to="/recitation" onClick={() => haptic()} className="flex-1 card p-3 text-center text-xs">
              🎬 Yodlash
            </NavLink>
          </div>
        )}
      </main>

      <nav className="fixed bottom-0 left-0 right-0 bg-[var(--tg-theme-secondary-bg-color)] border-t border-white/10">
        <div className="max-w-lg mx-auto flex justify-around py-2">
          {tabs.map((t) => (
            <NavLink key={t.to} to={t.to} end={t.to === '/'} onClick={() => haptic('light')}
              className={({ isActive }) => `flex flex-col items-center text-[11px] px-3 py-1 rounded-lg ${isActive ? 'text-sky-400' : 'text-slate-400'}`}>
              <span className="text-xl">{t.label}</span>{t.name}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}

const basename = import.meta.env.BASE_URL.replace(/\/$/, '') || '/';
export default function App() {
  return <BrowserRouter basename={basename}><Shell /></BrowserRouter>;
}
