import { useEffect, useState } from 'react';
import { liveSessions } from '../lib/mock';
import { haptic, popup } from '../lib/telegram';
export default function StudentLive(){
  const [joined,setJoined]=useState<string|null>(null); const [elapsed,setElapsed]=useState(0);
  useEffect(()=>{ if(!joined) return; const t=setInterval(()=>setElapsed(e=>e+1),1000); return ()=>clearInterval(t); },[joined]);
  const fmt=(s:number)=>`${String(Math.floor(s/60)).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`;
  return <div className="space-y-4">
    <h1 className="text-xl font-bold">🎥 Jonli dars</h1>
    {joined ? <div className="card p-4 text-center space-y-3">
      <div className="text-5xl">📹</div><p className="font-semibold">Jonli darsda siz</p>
      <p className="text-sm text-slate-400">Davomat: <span className="text-emerald-400 font-bold">Keldi</span> • Vaqt: {fmt(elapsed)}</p>
      <div className="bg-black rounded-xl aspect-video flex items-center justify-center text-slate-400 text-sm">Zoom SDK (Web) — video oqimi shu yerda</div>
      <button onClick={()=>{setJoined(null);haptic('medium');popup(`Darsdan chiqdingiz. Jami vaqt: ${fmt(elapsed)}`);}} className="w-full py-3 rounded-xl bg-red-500 text-white font-semibold">Darsdan chiqish</button>
    </div> : liveSessions.map(s=> <div key={s.id} className="card p-4">
      <div className="flex justify-between"><div><p className="font-semibold text-sm">{s.title}</p><p className="text-xs text-slate-400">{s.teacher} • {s.date}</p></div>
      {s.status==='upcoming'?<span className="chip bg-emerald-500/20 text-emerald-300 h-fit">Kutilmoqda</span>:<span className="chip bg-white/10 h-fit">Yakunlangan</span>}</div>
      {s.status==='upcoming' ? <button onClick={()=>{setJoined(new Date().toLocaleTimeString());haptic('success');}} className="btn-primary w-full mt-3 py-3">📹 Darsga qo\'shilish (Zoom)</button>
      : <div className="mt-3 text-xs space-y-1 text-slate-300"><p>Kirgan: {s.joined} • Davomiylik: {s.duration} daq</p><p>Davomat: {s.attendance==='present'?<span className="text-emerald-400 font-bold">✓ Keldi</span>:<span className="text-amber-400 font-bold">⚠ Kechikdi (-30 ball)</span>}</p></div>}
    </div>)}
    <div className="card p-3 text-xs text-slate-400 space-y-1"><p className="font-bold text-white text-sm">Davomat qoidalari</p><p>• 0–10 daq: <b className="text-emerald-400">Keldi</b></p><p>• 10–20 daq: <b className="text-amber-400">Kechikdi</b> (jarima)</p><p>• Kirmasa / &lt;50% qatnashsa: <b className="text-red-400">Kelmadi</b> (kattaroq jarima)</p></div>
  </div>
}
