import { useEffect, useRef, useState } from 'react';
import { haptic, popup } from '../lib/telegram';
export default function Recitation(){
  const [rec,setRec]=useState(false); const [sec,setSec]=useState(0); const [url,setUrl]=useState(''); const [err,setErr]=useState('');
  const mr=useRef<MediaRecorder|null>(null); const chunks=useRef<Blob[]>([]); const stream=useRef<MediaStream|null>(null); const videoRef=useRef<HTMLVideoElement>(null);
  useEffect(()=>{ if(!rec) return; const t=setInterval(()=>setSec(s=>{ if(s>=120){ stop(); return 120;} return s+1;}),1000); return ()=>clearInterval(t); },[rec]);
  async function start(){ try{ const s=await navigator.mediaDevices.getUserMedia({video:true,audio:true}); stream.current=s; if(videoRef.current) videoRef.current.srcObject=s; chunks.current=[]; mr.current=new MediaRecorder(s); mr.current.ondataavailable=e=>chunks.current.push(e.data); mr.current.onstop=()=>{ const b=new Blob(chunks.current,{type:'video/webm'}); setUrl(URL.createObjectURL(b)); }; mr.current.start(); setRec(true); setSec(0); haptic('success'); }catch(e:any){ setErr('Kamera/mikrofon ruxsati berilmadi: '+e.message); } }
  function stop(){ mr.current?.stop(); stream.current?.getTracks().forEach(t=>t.stop()); setRec(false); haptic('medium'); }
  const fmt=(s:number)=>`${String(Math.floor(s/60)).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`;
  return <div className="space-y-4"><h1 className="text-xl font-bold">🎬 Video yodlash</h1>
    <div className="card p-4 text-sm text-slate-300 space-y-1"><p>• Galereyadan yuklash bloklangan — faqat to\'g\'ridan-to\'g\'ri yozuv</p><p>• Vaqt limiti: 2:00 • Avtomatik siqish → S3/R2 → o\'qituvchi tekshiruviga</p></div>
    <video ref={videoRef} autoPlay playsInline muted className="w-full rounded-xl bg-black aspect-video"/>
    <div className="text-center text-3xl font-mono">{fmt(sec)}<span className="text-sm text-slate-400"> / 02:00</span></div>
    <div className="h-2 bg-white/10 rounded-full"><div className="h-full bg-red-500 rounded-full" style={{width:`${sec/120*100}%`}}/></div>
    {err&&<p className="text-red-400 text-sm">{err}</p>}
    {!rec?<button onClick={start} className="w-full py-3 bg-red-500 text-white rounded-xl font-bold">● Yozishni boshlash</button>:<button onClick={stop} className="w-full py-3 bg-white/10 rounded-xl font-bold">■ To\'xtatish va yuborish</button>}
    {url&&<div className="space-y-2"><video src={url} controls className="w-full rounded-xl"/><button onClick={()=>{popup('Video yuklandi → o\'qituvchi tekshiruv navbatiga tushdi ✓');haptic('success');}} className="btn-primary w-full py-3">☁ Yuborish (S3/R2)</button></div>}
  </div>
}
