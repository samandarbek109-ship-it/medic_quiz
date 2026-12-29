import { useState } from 'react';
import { leaderboard, penalties } from '../lib/mock';
import { haptic } from '../lib/telegram';
export default function StudentResults(){
  const [cat,setCat]=useState<'total'|'tests'|'recitation'|'attendance'>('total');
  const sorted=[...leaderboard].sort((a,b)=> (b[cat==='total'?'score':cat] as number)-(a[cat==='total'?'score':cat] as number));
  const cats=[{id:'total',label:'Umumiy'},{id:'tests',label:'Testlar'},{id:'recitation',label:'Yodlash'},{id:'attendance',label:'Davomat'}] as const;
  return <div className="space-y-4">
    <h1 className="text-xl font-bold">📊 Natijalar</h1>
    <div className="card p-4">
      <div className="flex justify-between text-sm"><span>Progress</span><b>18/24 bajarildi</b></div>
      <div className="h-3 bg-white/10 rounded-full mt-2"><div className="h-full bg-gradient-to-r from-sky-400 to-emerald-400 rounded-full" style={{width:'75%'}}/></div>
      <div className="grid grid-cols-4 gap-2 mt-3 text-center text-xs">{[['Darslar','12/14'],['Testlar','8/10'],['Vazifalar','6/8'],['Yodlash','5/7']].map(([l,v])=><div key={l} className="bg-white/5 rounded-lg p-2"><div className="font-bold text-sm">{v}</div><div className="text-slate-400">{l}</div></div>)}</div>
    </div>
    <div className="card p-4">
      <p className="font-bold mb-2">🏆 Leaderboard Top-10</p>
      <div className="flex gap-1 mb-3">{cats.map(c=><button key={c.id} onClick={()=>{setCat(c.id as any);haptic('light')}} className={`px-2 py-1 rounded-full text-xs ${cat===c.id?'bg-amber-500 text-black font-bold':'bg-white/10'}`}>{c.label}</button>)}</div>
      <div className="space-y-1">{sorted.map((p,i)=> <div key={p.rank} className={`flex items-center gap-2 px-2 py-1.5 rounded-lg text-sm ${p.name.includes('Siz')?'bg-sky-500/20 ring-1 ring-sky-500':''}`}>
        <span className="w-6 text-center font-bold">{i<3?['🥇','🥈','🥉'][i]:i+1}</span><img src={p.avatar} className="w-7 h-7 rounded-full" alt=""/><span className="flex-1 truncate">{p.name}</span><b>{cat==='total'?p.score:cat==='tests'?p.tests:cat==='recitation'?p.recitation:p.attendance}</b></div>)}</div>
      <p className="text-xs text-slate-400 mt-2">Top-10 dan tashqarida ham o\'z o\'rningizni ko\'rasiz (pastda alohida).</p>
    </div>
    <div className="card p-4">
      <p className="font-bold mb-2">⚠ Jarimalar tarixi</p>
      <div className="space-y-2">{penalties.map((p,i)=><div key={i} className="flex justify-between text-sm bg-white/5 rounded-lg px-3 py-2"><div><div>{p.reason}</div><div className="text-xs text-slate-400">{p.date} • {p.status}</div></div><b className="text-red-400">{p.points}</b></div>)}</div>
      <p className="text-xs text-slate-500 mt-2">Jarima ballari umumiy reytingdan avtomatik ayiriladi. Limit oshganda ota-ona/adminga bildirishnoma.</p>
    </div>
  </div>
}
