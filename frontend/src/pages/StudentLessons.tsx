import { useState } from 'react';
import { lessons } from '../lib/mock';
import { haptic, popup } from '../lib/telegram';
export default function StudentLessons(){
  const [active,setActive]=useState(lessons[2]);
  const [speed,setSpeed]=useState(1); const [watched,setWatched]=useState(45);
  const [tab,setTab]=useState<'video'|'notes'|'files'>('video');
  return <div className="space-y-4">
    <div className="flex items-center justify-between"><h1 className="text-xl font-bold">📚 Darslar</h1><span className="chip bg-sky-500/20 text-sky-300">Ketma-ket ochilish</span></div>
    <div className="card p-3">
      <div className="flex gap-2 mb-3">{(['video','notes','files'] as const).map(t=><button key={t} onClick={()=>{setTab(t);haptic('light')}} className={`px-3 py-1.5 rounded-full text-sm ${tab===t?'bg-sky-500 text-white':'bg-white/10'}`}>{t==='video'?'▶ Video':t==='notes'?'📝 Konspekt':'📎 Fayllar'}</button>)}</div>
      {tab==='video' && <div>
        <div className="relative rounded-xl overflow-hidden bg-black aspect-video flex items-center justify-center">
          <div className="text-center"><div className="text-5xl mb-2">▶️</div><p className="text-sm text-white/80">{active.title}</p><p className="text-xs text-white/50">Ko\'rish foizi: {watched}%</p></div>
          <div className="absolute bottom-0 left-0 right-0 h-1 bg-white/20"><div className="h-full bg-sky-400" style={{width:`${watched}%`}}/></div>
        </div>
        <div className="flex items-center gap-2 mt-3">
          <button onClick={()=>{setWatched(w=>Math.min(100,w+5));haptic('light')}} className="btn-primary px-4 py-2 text-sm">▶ Davom etish</button>
          {[1,1.25,1.5,2].map(s=><button key={s} onClick={()=>setSpeed(s)} className={`px-2 py-1 rounded text-xs ${speed===s?'bg-sky-500':'bg-white/10'}`}>{s}x</button>)}
          <span className="text-xs text-slate-400 ml-auto">Tezlik: {speed}x</span>
        </div>
      </div>}
      {tab==='notes' && <div className="text-sm space-y-2 text-slate-300"><p><b className="text-white">Konspekt:</b> Yurak 4 kamerali, 2 bo\'lmacha + 2 qorincha. Sistolik bosim 120/80 mmHg norma.</p><p>• Mitral va trikuspidal klapanlar • Aorta va o\'pka arteriyasi</p></div>}
      {tab==='files' && <div className="space-y-2">{['Dars-3-slides.pdf (2.4 MB)','Yurak-sxema.png (1.1 MB)'].map(f=><div key={f} className="flex justify-between bg-white/5 rounded-lg px-3 py-2 text-sm"><span>📄 {f}</span><button onClick={()=>popup('Yuklab olish boshlandi')} className="text-sky-400">⬇ Yuklash</button></div>)}</div>}
    </div>
    <div className="space-y-2">
      {lessons.map(l=> <button key={l.id} onClick={()=>{ if(l.status==='locked'){ popup('🔒 Bu dars yopiq. Avval oldingi darsning barcha topshiriqlarini yakunlang.'); haptic('error'); return;} setActive(l); haptic('light'); }} className={`w-full text-left card p-3 flex items-center gap-3 ${active.id===l.id?'ring-2 ring-sky-500':''} ${l.status==='locked'?'opacity-50':''}`}>
        <div className="w-10 h-10 rounded-full flex items-center justify-center text-lg shrink-0" style={{background: l.status==='done'?'#16a34a':l.status==='current'?'#0ea5e9':'#334155'}}>{l.status==='locked'?'🔒':l.status==='done'?'✓':'▶'}</div>
        <div className="flex-1 min-w-0"><p className="text-xs text-slate-400">{l.module}</p><p className="font-semibold text-sm truncate">{l.title}</p>
        <div className="flex items-center gap-2 mt-1 text-xs"><span>{'⭐'.repeat(l.stars)}{'☆'.repeat(l.maxStars-l.stars)}</span><span className="text-slate-400">{l.duration} • Deadline: {l.deadline}</span>{l.status==='late'&&<span className="text-amber-400">Kechikkan</span>}</div>
        {l.progress>0&&<div className="h-1.5 bg-white/10 rounded mt-2"><div className="h-full bg-sky-400 rounded" style={{width:`${l.progress}%`}}/></div>}</div>
        <div className="text-right text-xs">{l.score>0&&<div className="font-bold text-emerald-400">{l.score} ball</div>}<div className="text-slate-400">{l.progress}%</div></div>
      </button>)}
    </div>
    <p className="text-xs text-slate-500 text-center">Yulduzlar: maksimal = yuqori ball + o\'z vaqtida topshirish. Kechikish yulduzlarni kamaytiradi.</p>
  </div>
}
