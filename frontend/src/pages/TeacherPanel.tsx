import { useState } from 'react';
import { reviewQueue, proctoringLogs } from '../lib/mock';
import { haptic, popup } from '../lib/telegram';
export default function TeacherPanel(){
  const [tab,setTab]=useState<'review'|'lessons'|'attendance'|'proctoring'>('review');
  const [queue,setQueue]=useState(reviewQueue);
  return <div className="space-y-4"><h1 className="text-xl font-bold">👩‍🏫 O\'qituvchi paneli</h1>
    <div className="flex gap-1 overflow-x-auto no-scrollbar">{(['review','lessons','attendance','proctoring'] as const).map(t=><button key={t} onClick={()=>setTab(t)} className={`px-3 py-1.5 rounded-full text-xs whitespace-nowrap ${tab===t?'bg-sky-500 text-white':'bg-white/10'}`}>{t==='review'?'Tekshiruv navbati':t==='lessons'?'Darslar':t==='attendance'?'Davomat':'Proktoring'}</button>)}</div>
    {tab==='review'&&<div className="space-y-2">{queue.map(q=><div key={q.id} className="card p-3"><div className="flex justify-between text-sm"><div><b>{q.student}</b><div className="text-xs text-slate-400">{q.lesson} • {q.video} • {q.submitted}</div></div><span className="chip bg-amber-500/20 text-amber-300 h-fit">Kutilmoqda</span></div>
      <div className="flex gap-2 mt-2"><button onClick={()=>popup('Video tekshiruv pleyeri ochiladi')} className="flex-1 py-2 bg-white/10 rounded-lg text-xs">▶ Ko\'rish</button>
      <button onClick={()=>{setQueue(p=>p.filter(x=>x.id!==q.id));haptic('success');popup('Ball qo\'yildi: 90/100, ⭐⭐⭐');}} className="flex-1 py-2 bg-emerald-500 text-white rounded-lg text-xs font-bold">✓ 90 ball + ⭐⭐⭐</button>
      <button onClick={()=>popup('Qayta topshirishga yuborildi + izoh')} className="flex-1 py-2 bg-amber-500 text-black rounded-lg text-xs font-bold">↩ Qayta</button></div></div>)}{queue.length===0&&<p className="text-center text-slate-500 text-sm py-6">Navbat bo\'sh ✓</p>}</div>}
    {tab==='lessons'&&<div className="space-y-2"><button onClick={()=>popup('Yangi dars formasi: sarlavha, video/audio, deadline, test')} className="btn-primary w-full py-3">＋ Dars qo\'shish</button>{['3-dars — Klinik ko\'rik (Deadline: 12-yanvar)','4-dars — Laboratoriya (Deadline: 15-yanvar)'].map(l=><div key={l} className="card p-3 text-sm flex justify-between"><span>{l}</span><button onClick={()=>popup('Tahrirlash')} className="text-sky-400">✎</button></div>)}</div>}
    {tab==='attendance'&&<div className="space-y-2">{[['Jasur K.','Keldi','text-emerald-400'],['Dilnoza R.','Keldi','text-emerald-400'],['Sardor A.','Kechikdi (-30)','text-amber-400'],['Madina T.','Kelmadi','text-red-400']].map(([n,s,c])=><div key={n} className="card p-3 flex justify-between text-sm"><span>{n}</span><span className={`${c} font-bold`}>{s}</span><button onClick={()=>popup('Jarima bekor qilindi (uzrli)')} className="text-xs text-sky-400">Bekor qilish</button></div>)}</div>}
    {tab==='proctoring'&&<div className="card p-3 space-y-2">{proctoringLogs.map((l,i)=><div key={i} className="flex justify-between text-xs"><span>{l.time} — {l.event}: {l.detail}</span><span className={l.severity==='critical'?'text-red-400':'text-amber-400'}>{l.severity}</span></div>)}</div>}
  </div>
}
