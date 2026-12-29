import { useEffect, useRef, useState } from 'react';
import { call, fileToBase64 } from '../lib/api';
import { useApi, Spinner, Empty, ErrorBox } from '../hooks/useApi';
import { isInTelegram, haptic, notifyHaptic, popup } from '../lib/telegram';

export default function StudentChat() {
  const guest = !isInTelegram();
  const rooms = useApi<any[]>(guest ? null : 'chat_rooms');
  const [roomId, setRoomId] = useState<string | null>(null);
  const [msgs, setMsgs] = useState<any[]>([]);
  const [text, setText] = useState('');
  const [reply, setReply] = useState<any>(null);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [me, setMe] = useState<any>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!guest && !roomId && rooms.data?.length) setRoomId(rooms.data[0].id);
  }, [rooms.data, guest, roomId]);

  useEffect(() => {
    if (guest) return;
    call('me').then((r: any) => setMe(r.profile)).catch(() => {});
  }, [guest]);

  async function loadMessages(id: string) {
    setLoadingMsgs(true);
    try {
      setMsgs(await call('chat_messages', { roomId: id }));
      call('chat_read', { roomId: id }).then(() => rooms.reload()).catch(() => {});
    } catch (e: any) { popup(e.message); }
    finally { setLoadingMsgs(false); }
  }

  useEffect(() => { if (roomId) loadMessages(roomId); }, [roomId]);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [msgs]);
  useEffect(() => {
    if (!roomId) return;
    const t = setInterval(() => loadMessages(roomId), 15000);
    return () => clearInterval(t);
  }, [roomId]);

  async function send(payload: Record<string, unknown> = {}) {
    if (!roomId) return;
    const body = payload.body !== undefined ? String(payload.body) : text;
    if (!body.trim() && !payload.fileBase64) return;
    try {
      await call('chat_send', { roomId, body, replyTo: reply?.id ?? null, ...payload });
      setText(''); setReply(null);
      haptic();
      loadMessages(roomId);
    } catch (e: any) { notifyHaptic('error'); popup(e.message); }
  }

  async function pickFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    if (f.size > 20 * 1024 * 1024) return popup('Fayl 20MB dan oshmasligi kerak');
    const b64 = await fileToBase64(f);
    const kind = f.type.startsWith('image/') ? 'image' : f.type.startsWith('audio/') ? 'voice' : 'file';
    await send({ body: f.name, kind, fileBase64: b64, mime: f.type });
    e.target.value = '';
  }

  if (guest) return <Empty text="Chat Telegram orqali ochiladi" />;

  return (
    <div className="flex flex-col h-[calc(100vh-190px)]">
      <div className="flex gap-2 mb-3 overflow-x-auto no-scrollbar">
        {(rooms.data ?? []).map((r: any) => (
          <button key={r.id} onClick={() => { setRoomId(r.id); haptic(); }}
            className={`whitespace-nowrap px-3 py-1.5 rounded-full text-xs ${roomId === r.id ? 'bg-sky-500 text-white' : 'bg-white/10'}`}>
            {r.kind === 'dm' ? '👤' : '👥'} {r.title}
            {r.unread > 0 && <span className="ml-1 bg-rose-500 text-white rounded-full px-1.5">{r.unread}</span>}
          </button>
        ))}
      </div>

      {rooms.loading && <Spinner />}
      {rooms.error && <ErrorBox text={rooms.error} onRetry={rooms.reload} />}
      {!rooms.loading && !(rooms.data ?? []).length && <Empty text="Chat xonalari yo'q" />}

      <div className="flex-1 overflow-y-auto space-y-2 pr-1 no-scrollbar">
        {loadingMsgs && <Spinner label="" />}
        {msgs.map((m) => {
          const mine = m.sender_id === me?.id;
          return (
            <div key={m.id} className={`max-w-[82%] rounded-2xl px-3 py-2 text-sm ${mine ? 'ml-auto bg-sky-500 text-white' : 'bg-white/10'}`}>
              {m.reply?.body && <div className="text-[11px] opacity-70 border-l-2 border-white/40 pl-2 mb-1">↩ {m.reply.body}</div>}
              <div className="text-[11px] opacity-70">
                {mine ? 'Siz' : `${m.profiles?.first_name ?? ''} ${m.profiles?.last_name ?? ''}`}
                {m.profiles?.role !== 'student' && <span className="ml-1">• {m.profiles?.role}</span>}
              </div>
              {m.kind === 'image' && m.file_url && <img src={m.file_url} alt="" className="rounded-lg my-1 max-h-56" />}
              {m.kind === 'voice' && m.file_url && <audio controls src={m.file_url} className="my-1 w-52" />}
              {m.kind === 'file' && m.file_url && <a href={m.file_url} target="_blank" rel="noreferrer" className="underline block my-1">📎 {m.body}</a>}
              {m.kind === 'text' && <div>{m.body}</div>}
              <button onClick={() => setReply(m)} className="text-[11px] opacity-60 mt-1">↩ Javob</button>
            </div>
          );
        })}
        <div ref={endRef} />
      </div>

      {reply && (
        <div className="text-[11px] text-slate-400 flex justify-between items-center mt-2">
          <span className="truncate">↩ {reply.body ?? reply.kind}</span>
          <button onClick={() => setReply(null)}>✕</button>
        </div>
      )}

      <div className="flex gap-2 mt-2">
        <button onClick={() => fileRef.current?.click()} className="w-10 h-10 rounded-xl bg-white/10">📎</button>
        <input ref={fileRef} type="file" accept="image/*,audio/*,.pdf,.doc,.docx" hidden onChange={pickFile} />
        <input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && send()}
          placeholder="Xabar yozing…" className="flex-1 bg-white/10 rounded-xl px-3 text-sm" />
        <button onClick={() => send()} className="btn-primary px-4">➤</button>
      </div>
    </div>
  );
}
