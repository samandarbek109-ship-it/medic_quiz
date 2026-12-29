import { useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { chatMessages } from '../lib/mock';
import { haptic } from '../lib/telegram';
import { socketUrl, hasBackend } from '../lib/api';
export default function StudentChat(){
  const [room,setRoom]=useState<'group'|'dm-teacher'|'dm-admin'>('group');
  const [msgs,setMsgs]=useState<any[]>(chatMessages); const [text,setText]=useState(''); const [reply,setReply]=useState<any>(null);
  const socketRef=useRef<any>(null); const endRef=useRef<HTMLDivElement>(null);
  useEffect(()=>{ if(!hasBackend) return; try{ const s=io(socketUrl,{transports:['websocket']}); socketRef.current=s; s.on('message',(m:any)=>setMsgs(p=>[...p,m])); return ()=>{s.disconnect();}; }catch{} },[]);
  useEffect(()=>{ endRef.current?.scrollIntoView({behavior:'smooth'}); },[msgs]);
  const send=()=>{ if(!text.trim()) return; const m:any={id:Date.now(),from:'me',name:'Siz',text,time:new Date().toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'}),read:false,reply:reply?.text}; setMsgs(p=>[...p,m]); try{socketRef.current?.emit('message',{room,text});}catch{} setText(''); setReply(null); haptic('light'); };
  const rooms=[{id:'group',label:'👥 Guruh chati'},{id:'dm-teacher',label:'👩‍🏫 O\'qituvchi'},{id:'dm-admin',label:'🛡 Admin'}] as const;
  return <div className="flex flex-col h-[calc(100vh-140px)]">
    <div className="flex gap-2 mb-3">{rooms.map(r=><button key={r.id} onClick={()=>setRoom(r.id as any)} className={`px-3 py-1.5 rounded-full text-xs ${room===r.id?'bg-sky-500 text-white':'bg-white/10'}`}>{r.label}</button>)}</div>
    <div className="flex-1 overflow-y-auto space-y-2 pr-1">
      {msgs.map(m=> <div key={m.id} className={`max-w-[80%] rounded-2xl px-3 py-2 text-sm ${m.from==='me'?'ml-auto bg-sky-500 text-white':'bg-white/10'}`}>
        {m.reply&&<div className="text-xs opacity-70 border-l-2 border-white/40 pl-2 mb-1">↩ {m.reply}</div>}
        <div className="text-[11px] opacity-70">{m.name} • {m.time}</div><div>{m.text}</div>
        <div className="text-right text-[11px] opacity-70">{m.read?'✓✓ o\'qildi':'✓ yuborildi'}</div>
        <button onClick={()=>setReply(m)} className="text-[11px] opacity-70">↩ Javob berish</button>
      </div>)}
      <div ref={endRef}/>
    </div>
    {reply&&<div className="bg-white/10 rounded-lg px-3 py-2 text-xs flex justify-between mt-2"><span>↩ {reply.text}</span><button onClick={()=>setReply(null)}>✕</button></div>}
    <div className="flex gap-2 mt-2">
      <button onClick={()=>haptic('light')} className="px-3 py-2 bg-white/10 rounded-xl">📎</button>
      <button onClick={()=>haptic('light')} className="px-3 py-2 bg-white/10 rounded-xl">🎤</button>
      <input value={text} onChange={e=>setText(e.target.value)} onKeyDown={e=>e.key==='Enter'&&send()} placeholder="Xabar yozing..." className="flex-1 bg-white/10 rounded-xl px-3 py-2 text-sm"/>
      <button onClick={send} className="btn-primary px-4">➤</button>
    </div>
    <p className="text-[11px] text-slate-500 mt-1 text-center">Socket.io real-time • Push: Telegram bot orqali</p>
  </div>
}
