import { useEffect, useState } from 'react';
import { BrowserRouter, Routes, Route, NavLink, useLocation } from 'react-router-dom';
import { initTelegram, getTgUser, haptic, showBackButton } from './lib/telegram';
import { loginWithTelegram } from './lib/api';
import StudentLessons from './pages/StudentLessons';
import StudentLive from './pages/StudentLive';
import StudentChat from './pages/StudentChat';
import StudentResults from './pages/StudentResults';
import StudentFinance from './pages/StudentFinance';
import Tests from './pages/Tests';
import Recitation from './pages/Recitation';
import TeacherPanel from './pages/TeacherPanel';
import AdminPanel from './pages/AdminPanel';

function Shell(){
  const [user,setUser]=useState<any>(null); const [role,setRole]=useState<'student'|'teacher'|'admin'>('student');
  const loc=useLocation();
  useEffect(()=>{ initTelegram(); loginWithTelegram().then(u=>{ setUser(u); if(u?.role) setRole(u.role); }); },[]);
  useEffect(()=>{ showBackButton(loc.pathname!=='/', ()=>window.history.back()); },[loc.pathname]);
  const tabs=[
    {to:'/',label:'📚',name:'Darslar'},{to:'/live',label:'🎥',name:'Jonli'},{to:'/chat',label:'💬',name:'Chat'},{to:'/results',label:'📊',name:'Natija'},{to:'/finance',label:'💳',name:'Moliya'},
  ];
  const extra=[{to:'/tests',label:'📝',name:'Test'},{to:'/recitation',label:'🎬',name:'Yodlash'}];
  return <div className="min-h-full flex flex-col">
    <header className="sticky top-0 z-10 backdrop-blur bg-[var(--tg-theme-bg-color)]/90 border-b border-white/10 px-4 py-3 flex items-center gap-3">
      <img src={user?.photo_url||'https://i.pravatar.cc/60?img=12'} className="w-10 h-10 rounded-full" alt=""/>
      <div className="flex-1 min-w-0"><p className="font-bold text-sm truncate">{user?.first_name||'Jasur'} {user?.last_name||'Karimov'}</p><p className="text-xs text-slate-400">@{user?.username||'jasur_k'} • {role}</p></div>
      <select value={role} onChange={e=>{setRole(e.target.value as any);haptic('light');}} className="bg-white/10 rounded-lg px-2 py-1.5 text-xs">
        <option value="student">O'quvchi</option><option value="teacher">O'qituvchi</option><option value="admin">Admin</option>
      </select>
    </header>
    <main className="flex-1 px-4 py-4 max-w-lg w-full mx-auto pb-24">
      <Routes>
        <Route path="/" element={role==='student'?<StudentLessons/>:role==='teacher'?<TeacherPanel/>:<AdminPanel/>}/>
        <Route path="/live" element={<StudentLive/>}/>
        <Route path="/chat" element={<StudentChat/>}/>
        <Route path="/results" element={<StudentResults/>}/>
        <Route path="/finance" element={<StudentFinance/>}/>
        <Route path="/tests" element={<Tests/>}/>
        <Route path="/recitation" element={<Recitation/>}/>
        <Route path="/teacher" element={<TeacherPanel/>}/>
        <Route path="/admin" element={<AdminPanel/>}/>
      </Routes>
    </main>
    <nav className="fixed bottom-0 left-0 right-0 bg-[var(--tg-theme-secondary-bg-color)] border-t border-white/10">
      <div className="max-w-lg mx-auto flex justify-around py-2">
        {[...tabs,...extra].map(t=><NavLink key={t.to} to={t.to} onClick={()=>haptic('light')} className={({isActive})=>`flex flex-col items-center text-[11px] px-2 py-1 rounded-lg ${isActive?'text-sky-400':'text-slate-400'}`}><span className="text-xl">{t.label}</span>{t.name}</NavLink>)}
      </div>
    </nav>
  </div>
}
const basename = import.meta.env.BASE_URL.replace(/\/$/, '') || '/';
export default function App(){ return <BrowserRouter basename={basename}><Shell/></BrowserRouter> }
