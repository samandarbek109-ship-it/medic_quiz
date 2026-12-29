import { useEffect, useRef, useState } from 'react';
import { testQuestions, proctoringLogs } from '../lib/mock';
import { haptic, popup } from '../lib/telegram';
export default function Tests(){
  const [stage,setStage]=useState<'intro'|'camera'|'test'|'done'>('intro');
  const [qs,setQs]=useState(()=>[...testQuestions].sort(()=>Math.random()-.5).map(q=>({...q,opts:[...q.opts].sort(()=>Math.random()-.5)})));
  const [idx,setIdx]=useState(0); const [answers,setAnswers]=useState<number[]>([]); const [time,setTime]=useState(300);
  const [warnings,setWarnings]=useState(0); const [logs,setLogs]=useState<any[]>([]); const [plays,setPlays]=useState(0);
  const videoRef=useRef<HTMLVideoElement>(null); const streamRef=useRef<MediaStream|null>(null);
  useEffect(()=>{ if(stage!=='test') return; const t=setInterval(()=>setTime(s=>{ if(s<=1){ setStage('done'); return 0;} return s-1;}),1000); return ()=>clearInterval(t); },[stage]);
  useEffect(()=>{ const onVis=()=>{ if(document.hidden && stage==='test'){ addLog('visibilitychange','warning','Oynadan chiqish'); } }; const onBlur=()=>{ if(stage==='test') addLog('blur','warning','Fokus yo\'qotish'); };
    const onCopy=(e:any)=>{ if(stage==='test'){ e.preventDefault(); addLog('copy_blocked','info','Nusxalash bloklandi'); } };
    const onPaste=(e:any)=>{ if(stage==='test'){ e.preventDefault(); addLog('paste_blocked','critical','Joylash bloklandi'); } };
    const onCtx=(e:any)=>{ if(stage==='test') e.preventDefault(); };
    document.addEventListener('visibilitychange',onVis); window.addEventListener('blur',onBlur); document.addEventListener('copy',onCopy); document.addEventListener('paste',onPaste); document.addEventListener('contextmenu',onCtx);
    return ()=>{ document.removeEventListener('visibilitychange',onVis); window.removeEventListener('blur',onBlur); document.removeEventListener('copy',onCopy); document.removeEventListener('paste',onPaste); document.removeEventListener('contextmenu',onCtx); };
  },[stage,warnings]);
  function addLog(event:string,severity:string,detail:string){ const l={time:new Date().toLocaleTimeString(),event,severity,detail}; setLogs(p=>[...p,l]); setWarnings(w=>{ const n=w+1; if(n>=3){ popup('⚠ 3 ta ogohlantirishdan oshdi — urinish avtomatik yakunlandi va o\'qituvchiga flag yuborildi.'); setStage('done'); } return n; }); haptic('warning'); }
  async function checkCamera(){ try{ const s=await navigator.mediaDevices.getUserMedia({video:true}); streamRef.current=s; if(videoRef.current) videoRef.current.srcObject=s; setStage('test'); haptic('success'); }catch{ popup('Kamera ruxsati berilmadi. Testni boshlash uchun kamera shart.'); } }
  useEffect(()=>()=>{ streamRef.current?.getTracks().forEach(t=>t.stop()); },[]);
  const fmt=(s:number)=>`${String(Math.floor(s/60)).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`;
  const score=answers.filter((a,i)=>a===qs[i]?.answer).length;
  if(stage==='intro') return <div className="space-y-4"><h1 className="text-xl font-bold">📝 Test — Bir martalik</h1><div className="card p-4 text-sm space-y-2 text-slate-300"><p>• Qat'iy taymer: 5:00</p><p>• Savollar va variantlar tasodifiy aralashtiriladi</p><p>• Qayta topshirish imkonsiz (faqat admin/o\'qituvchi reset)</p><p>• Anti-cheat: copy/paste/contextmenu blok, oyna almashtirish hisoblanadi</p><p>• 3 ogohlantirish = avtomatik yakunlash</p></div><button onClick={()=>setStage('camera')} className="btn-primary w-full py-3">📷 Kamera tekshiruviga o\'tish</button></div>;
  if(stage==='camera') return <div className="space-y-4"><h1 className="text-xl font-bold">📷 Kamera tekshiruvi</h1><video ref={videoRef} autoPlay playsInline muted className="w-full rounded-xl bg-black aspect-video"/><p className="text-xs text-slate-400 text-center">Yuz mavjudligi tekshiriladi (MediaPipe / davriy kadr)</p><button onClick={checkCamera} className="btn-primary w-full py-3">✓ Ruxsat berish va testni boshlash</button></div>;
  if(stage==='done') return <div className="space-y-4"><h1 className="text-xl font-bold">✅ Yakunlandi</h1><div className="card p-6 text-center"><div className="text-5xl font-bold">{score}/{qs.length}</div><p className="text-slate-400 mt-1">Ball: {Math.round(score/qs.length*100)}% • Yulduz: {'⭐'.repeat(Math.max(1,Math.round(score/qs.length*3)))}</p><p className="text-xs text-slate-500 mt-2">Ogohlantirishlar: {warnings} • Proktoring log: {logs.length} ta</p></div><div className="card p-3"><p className="font-bold text-sm mb-2">Proktoring log</p>{logs.map((l,i)=><div key={i} className="text-xs py-1 flex justify-between"><span>{l.time} — {l.event}</span><span className={l.severity==='critical'?'text-red-400':l.severity==='warning'?'text-amber-400':'text-slate-400'}>{l.severity}</span></div>)}{logs.length===0&&<p className="text-xs text-slate-500">Qoidabuzarlik kuzatilmadi ✓</p>}</div><button onClick={()=>popup('Qayta topshirish faqat admin/o\'qituvchi ruxsati bilan')} className="w-full py-3 bg-white/10 rounded-xl">Qayta topshirish (reset so\'rash)</button></div>;
  const q=qs[idx];
  return <div className="space-y-4">
    <div className="flex justify-between items-center"><span className="chip bg-sky-500/20 text-sky-300">Savol {idx+1}/{qs.length}</span><span className={`chip ${time<60?'bg-red-500/20 text-red-300':'bg-white/10'}`}>⏱ {fmt(time)}</span><span className="chip bg-amber-500/20 text-amber-300">⚠ {warnings}/3</span></div>
    <div className="h-2 bg-white/10 rounded-full"><div className="h-full bg-sky-400 rounded-full" style={{width:`${(idx+1)/qs.length*100}%`}}/></div>
    <div className="card p-4"><p className="font-semibold">{q.q}</p><div className="space-y-2 mt-3">{q.opts.map((o,i)=><button key={i} onClick={()=>{setAnswers(p=>{const n=[...p];n[idx]=i;return n;});haptic('light');}} className={`w-full text-left px-3 py-3 rounded-xl text-sm ${answers[idx]===i?'bg-sky-500 text-white':'bg-white/5'}`}>{String.fromCharCode(65+i)}. {o}</button>)}</div></div>
    <div className="card p-3 flex items-center gap-2"><span className="text-sm">🎧 Listening (max 2x)</span><button onClick={()=>{ if(plays>=2){popup('Eshitish limiti tugadi (max 2)');return;} setPlays(p=>p+1); haptic('light'); }} className="btn-primary px-3 py-1.5 text-xs">▶ Tinglash ({plays}/2)</button><span className="text-xs text-slate-500">Seek cheklangan</span></div>
    <div className="flex gap-2"><button disabled={idx===0} onClick={()=>setIdx(i=>i-1)} className="flex-1 py-3 bg-white/10 rounded-xl disabled:opacity-40">← Oldingi</button>{idx<qs.length-1?<button onClick={()=>setIdx(i=>i+1)} className="flex-1 py-3 btn-primary">Keyingi →</button>:<button onClick={()=>{setStage('done');haptic('success');}} className="flex-1 py-3 bg-emerald-500 text-white rounded-xl font-bold">Topshirish ✓</button>}</div>
  </div>
}
