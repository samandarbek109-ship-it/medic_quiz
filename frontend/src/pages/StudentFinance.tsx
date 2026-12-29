import { useEffect, useState } from 'react';
import { payments } from '../lib/mock';
import { haptic, popup } from '../lib/telegram';
function useCountdown(target:Date){ const [now,setNow]=useState(Date.now()); useEffect(()=>{const t=setInterval(()=>setNow(Date.now()),1000);return ()=>clearInterval(t);},[]); const diff=Math.max(0,target.getTime()-now); const d=Math.floor(diff/86400000),h=Math.floor(diff/3600000)%24,m=Math.floor(diff/60000)%60,s=Math.floor(diff/1000)%60; return {d,h,m,s,diff}; }
export default function StudentFinance(){
  const target=new Date('2026-01-15T23:59:59'); const {d,h,m,s,diff}=useCountdown(target);
  const status = diff<=0?{label:'Bloklangan',cls:'bg-red-500/20 text-red-300',note:'Muddat o\'tdi — darslar cheklangan, faqat Moliya va Admin chat ochiq'}: d<=3?{label:'Kritik',cls:'bg-red-500/20 text-red-300',note:'1–3 kun qoldi — shoshilinch to\'lov!'}: d<=7?{label:'Ogohlantirish',cls:'bg-amber-500/20 text-amber-300',note:'3–7 kun qoldi — Telegram botdan eslatma yuboriladi'}:{label:'Faol',cls:'bg-emerald-500/20 text-emerald-300',note:'7+ kun qoldi'};
  return <div className="space-y-4">
    <h1 className="text-xl font-bold">💳 Moliya</h1>
    <div className="card p-4 text-center">
      <span className={`chip ${status.cls}`}>{status.label}</span>
      <div className="grid grid-cols-4 gap-2 mt-4">{[[d,'Kun'],[h,'Soat'],[m,'Daq'],[s,'Son']].map(([v,l])=><div key={l as string} className="bg-white/5 rounded-xl p-3"><div className="text-2xl font-bold">{String(v).padStart(2,'0')}</div><div className="text-xs text-slate-400">{l}</div></div>)}</div>
      <p className="text-sm mt-3 text-slate-300">{status.note}</p>
      <p className="text-xs text-slate-500 mt-1">Keyingi to\'lov: 15-yanvar 2026 • Oxirgi to\'lov: 15-dekabr 2025</p>
    </div>
    <div className="card p-4 space-y-2">
      <p className="font-bold">To\'lov qilish</p>
      <div className="grid grid-cols-3 gap-2">{['Click','Payme','Uzum'].map(p=><button key={p} onClick={()=>{haptic('success');popup(`${p} orqali to\'lov sahifasi ochiladi (webhook tayyor)`);}} className="py-3 rounded-xl bg-white/10 font-semibold text-sm">{p}</button>)}</div>
      <button onClick={()=>popup('Chek yuklash: PDF/JPG, max 5MB')} className="w-full py-3 rounded-xl border border-dashed border-white/20 text-sm">📎 To\'lov chekini yuklash (admin tasdiqlaydi)</button>
    </div>
    <div className="card p-4"><p className="font-bold mb-2">To\'lovlar tarixi</p>{payments.map((p,i)=><div key={i} className="flex justify-between text-sm py-2 border-b border-white/5"><span>{p.date} • {p.method}</span><span><b>{p.amount}</b> <span className="text-emerald-400 text-xs">{p.status}</span></span></div>)}</div>
  </div>
}
