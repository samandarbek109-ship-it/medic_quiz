import { useEffect, useRef, useState } from 'react';
import { call, fileToBase64, supabase } from '../lib/api';
import { Spinner, Empty, ErrorBox } from '../hooks/useApi';
import { haptic, notifyHaptic, popup } from '../lib/telegram';

type Phase = 'idle' | 'incoming' | 'outgoing' | 'active';

export default function ChatPage({ role }: { role: 'student' | 'teacher' | 'admin' }) {
  const rooms = useRoomList();
  const [roomId, setRoomId] = useState<string | null>(null);
  const [msgs, setMsgs] = useState<any[]>([]);
  const [text, setText] = useState('');
  const [reply, setReply] = useState<any>(null);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [me, setMe] = useState<any>(null);
  const [showPicker, setShowPicker] = useState(false);
  const [people, setPeople] = useState<any[]>([]);
  const [recording, setRecording] = useState<null | 'voice' | 'video'>(null);
  const [sending, setSending] = useState(false);
  const [recSecs, setRecSecs] = useState(0);
  const endRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const recRef = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const timerRef = useRef<any>(null);
  const roomCh = useRef<any>(null);

  // WebRTC
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const callCh = useRef<any>(null);
  const localStream = useRef<MediaStream | null>(null);
  const localVideo = useRef<HTMLVideoElement>(null);
  const remoteVideo = useRef<HTMLVideoElement>(null);
  const pendingOffer = useRef<any>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  const [callVideo, setCallVideo] = useState(false);
  const [peerName, setPeerName] = useState('');

  useEffect(() => { call('me').then((r: any) => setMe(r.profile)).catch(() => {}); }, []);
  useEffect(() => { if (!roomId && rooms.data?.length) setRoomId(rooms.data[0].id); }, [rooms.data, roomId]);

  async function loadMessages(id: string, quiet = false) {
    if (!quiet) setLoadingMsgs(true);
    try {
      const list = await call<any[]>('chat_messages', { roomId: id });
      setMsgs(list ?? []);
      call('chat_read', { roomId: id }).then(() => rooms.reload()).catch(() => {});
    } catch (e: any) { popup(e.message); }
    finally { if (!quiet) setLoadingMsgs(false); }
  }

  useEffect(() => {
    if (!roomId) return;
    loadMessages(roomId);
    // realtime: yangi xabar signali (broadcast) + zaxira polling
    const ch = supabase.channel(`room:${roomId}`, { config: { broadcast: { self: true } } });
    ch.on('broadcast', { event: 'msg' }, () => { loadMessages(roomId, true); rooms.reload(); })
      .subscribe();
    roomCh.current = ch;
    const poll = setInterval(() => loadMessages(roomId, true), 6000);
    return () => { clearInterval(poll); supabase.removeChannel(ch); roomCh.current = null; };
  }, [roomId]);

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [msgs]);

  /* ---------- qo'ng'iroq ---------- */
  function cleanupCall() {
    pcRef.current?.close(); pcRef.current = null;
    localStream.current?.getTracks().forEach((t) => t.stop()); localStream.current = null;
    pendingOffer.current = null;
    setPhase('idle'); setCallVideo(false);
  }

  async function ensureCallChannel() {
    if (!roomId || !me) return null;
    if (callCh.current) await supabase.removeChannel(callCh.current);
    const ch = supabase.channel(`call:${roomId}`, { config: { broadcast: { self: false } } });
    ch.on('broadcast', { event: 'sig' }, ({ payload }: any) => handleSignal(payload));
    await ch.subscribe();
    callCh.current = ch;
    return ch;
  }

  const sendSig = (payload: any) => callCh.current?.send({ type: 'broadcast', event: 'sig', payload: { ...payload, from: me?.id } });

  async function handleSignal(p: any) {
    if (!p || p.from === me?.id) return;
    if (p.to && p.to !== me?.id) return;
    if (p.type === 'offer') {
      if (phase !== 'idle') { sendSig({ type: 'busy', to: p.from }); return; }
      pendingOffer.current = p;
      setPeerName(p.name ?? 'Foydalanuvchi');
      setCallVideo(!!p.video);
      setPhase('incoming');
      notifyHaptic('warning');
    } else if (p.type === 'answer') {
      if (pcRef.current) await pcRef.current.setRemoteDescription(new RTCSessionDescription(p.sdp));
      setPhase('active');
    } else if (p.type === 'ice') {
      if (pcRef.current && p.candidate) {
        try { await pcRef.current.addIceCandidate(new RTCIceCandidate(p.candidate)); } catch {}
      }
    } else if (p.type === 'hangup' || p.type === 'busy') {
      popup(p.type === 'busy' ? 'Qabul qilinmadi (band)' : "Qo'ng'iroq tugadi");
      cleanupCall();
    }
  }

  async function makePeer(video: boolean) {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video });
    localStream.current = stream;
    const pc = new RTCPeerConnection({ iceServers: [{ urls: ['stun:stun.l.google.com:19302'] }] });
    stream.getTracks().forEach((t) => pc.addTrack(t, stream));
    pc.onicecandidate = (e) => { if (e.candidate) sendSig({ type: 'ice', candidate: e.candidate }); };
    pc.ontrack = (e) => { if (remoteVideo.current) remoteVideo.current.srcObject = e.streams[0]; };
    pcRef.current = pc;
    return pc;
  }

  async function startCall(video: boolean) {
    if (!roomId || !me) return;
    try {
      await ensureCallChannel();
      const pc = await makePeer(video);
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      setCallVideo(video); setPeerName('Qo\'ng\'iroq…'); setPhase('outgoing');
      sendSig({ type: 'offer', sdp: offer, video, name: me.first_name });
      haptic('medium');
    } catch (e: any) { notifyHaptic('error'); popup('Kamera/mikrofon ruxsati kerak'); cleanupCall(); }
  }

  async function acceptCall() {
    const offer = pendingOffer.current;
    if (!offer) return;
    try {
      const pc = await makePeer(!!offer.video);
      await pc.setRemoteDescription(new RTCSessionDescription(offer.sdp));
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      sendSig({ type: 'answer', sdp: answer, to: offer.from });
      setPhase('active');
      pendingOffer.current = null;
      haptic('medium');
    } catch { notifyHaptic('error'); cleanupCall(); }
  }

  function hangup(send = true) {
    if (send && me) sendSig({ type: 'hangup' });
    cleanupCall();
  }

  useEffect(() => {
    if (localVideo.current && localStream.current) localVideo.current.srcObject = localStream.current;
  }, [phase, callVideo]);

  /* ---------- xabar yuborish ---------- */
  async function send(payload: Record<string, unknown> = {}) {
    if (!roomId || sending) return;
    const body = payload.body !== undefined ? String(payload.body) : text;
    if (!body.trim() && !payload.fileBase64) return;
    setSending(true);
    try {
      const saved: any = await call('chat_send', { roomId, body, replyTo: reply?.id ?? null, ...payload });
      if (saved?.id) setMsgs((prev) => (prev.some((m) => m.id === saved.id) ? prev : [...prev, saved]));
      setText(''); setReply(null);
      roomCh.current?.send({ type: 'broadcast', event: 'msg', payload: { id: saved?.id } });
      haptic();
      loadMessages(roomId, true);
      rooms.reload();
    } catch (e: any) { notifyHaptic('error'); popup(e.message); }
    finally { setSending(false); }
  }

  async function removeMsg(m: any) {
    try {
      await call('chat_delete', { messageId: m.id });
      setMsgs((prev) => prev.filter((x) => x.id !== m.id));
      haptic();
    } catch (e: any) { notifyHaptic('error'); popup(e.message); }
  }

  async function pickFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    if (f.size > 20 * 1024 * 1024) { popup('Fayl 20MB dan oshmasligi kerak'); return; }
    const b64 = await fileToBase64(f);
    const kind = f.type.startsWith('image/') ? 'image' : f.type.startsWith('audio/') ? 'voice' : f.type.startsWith('video/') ? 'video' : 'file';
    await send({ body: f.name, kind, fileBase64: b64, mime: f.type });
    e.target.value = '';
  }

  // iOS/Telegram WebView'da `audio/webm` qo'llab-quvvatlanmasligi mumkin —
  // qurilma qo'llaydigan birinchi formatni tanlaymiz (webm → mp4).
  function pickMime(kind: 'voice' | 'video') {
    const base = kind === 'voice' ? 'audio/' : 'video/';
    const list = kind === 'voice'
      ? ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg']
      : ['video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'];
    for (const c of list) {
      try { if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(c)) return c; } catch {}
    }
    return undefined;
  }

  async function startRecord(kind: 'voice' | 'video') {
    try {
      if (typeof MediaRecorder === 'undefined') { popup('Bu qurilma ovoz yozishni qo`llamaydi — 📎 orqali audio fayl yuboring'); return; }
      const stream = await navigator.mediaDevices.getUserMedia(kind === 'voice' ? { audio: true } : { audio: true, video: { width: 480, height: 360 } });
      chunks.current = [];
      const mime = pickMime(kind);
      const rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      const realMime = rec.mimeType || mime || (kind === 'voice' ? 'audio/webm' : 'video/webm');
      rec.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        clearInterval(timerRef.current);
        const blob = new Blob(chunks.current, { type: realMime.split(';')[0] });
        setRecording(null); setRecSecs(0);
        if (blob.size < 800) { popup('Yozuv juda qisqa'); return; }
        const b64 = await fileToBase64(blob);
        await send({ body: kind === 'voice' ? 'Ovozli xabar' : 'Video xabar', kind, fileBase64: b64, mime: blob.type });
      };
      rec.start();
      recRef.current = rec;
      setRecording(kind); setRecSecs(0);
      timerRef.current = setInterval(() => setRecSecs((s) => { if (s + 1 >= 120) recRef.current?.stop(); return s + 1; }), 1000);
      haptic('medium');
    } catch { notifyHaptic('error'); popup('Mikrofon/kamera ruxsati kerak'); }
  }

  async function openPicker() {
    setShowPicker(true);
    try {
      const list = await call<any[]>(role === 'admin' ? 'admin_users' : 'teacher_students');
      setPeople((list ?? []).filter((u: any) => u.id !== me?.id));
    } catch (e: any) { popup(e.message); }
  }

  async function openDm(user: any) {
    try {
      const room = await call('chat_dm_open', { userId: user.id });
      setShowPicker(false);
      await rooms.reload();
      setRoomId(room.id);
      haptic();
    } catch (e: any) { notifyHaptic('error'); popup(e.message); }
  }

  return (
    <div className="flex flex-col h-[calc(100vh-190px)]">
      {/* qo'ng'iroq oynasi */}
      {phase !== 'idle' && (
        <div className="fixed inset-0 z-40 bg-black/90 flex flex-col items-center justify-center gap-4 p-6">
          <p className="text-white text-lg font-semibold">
            {phase === 'incoming' ? `📞 Kiruvchi qo'ng'iroq: ${peerName}` :
             phase === 'outgoing' ? `⏳ Qo'ng'iroq qilinmoqda: ${peerName}` :
             `🔴 ${peerName} bilan aloqada`}
          </p>
          <div className="relative w-full max-w-sm aspect-video bg-slate-900 rounded-2xl overflow-hidden">
            <video ref={remoteVideo} autoPlay playsInline className="w-full h-full object-cover" />
            {callVideo && <video ref={localVideo} autoPlay muted playsInline className="absolute bottom-2 right-2 w-24 rounded-lg border border-white/30" />}
          </div>
          <div className="flex gap-3">
            {phase === 'incoming' && (
              <>
                <button onClick={acceptCall} className="px-6 py-3 rounded-full bg-emerald-500 text-white font-semibold">Qabul qilish</button>
                <button onClick={() => { sendSig({ type: 'busy', to: pendingOffer.current?.from }); hangup(false); }} className="px-6 py-3 rounded-full bg-rose-500 text-white">Rad etish</button>
              </>
            )}
            {phase === 'outgoing' && <button onClick={() => hangup()} className="px-6 py-3 rounded-full bg-rose-500 text-white">Bekor qilish</button>}
            {phase === 'active' && <button onClick={() => hangup()} className="px-6 py-3 rounded-full bg-rose-500 text-white">Tugatish</button>}
          </div>
        </div>
      )}

      {/* xonalar */}
      <div className="flex gap-2 mb-2 overflow-x-auto no-scrollbar items-center">
        {(rooms.data ?? []).map((r: any) => (
          <button key={r.id} onClick={() => { setRoomId(r.id); haptic(); }}
            className={`whitespace-nowrap px-3 py-1.5 rounded-full text-xs ${roomId === r.id ? 'bg-sky-500 text-white' : 'bg-white/10'}`}>
            {r.kind === 'dm' ? '👤' : '👥'} {r.title}
            {r.unread > 0 && <span className="ml-1 bg-rose-500 text-white rounded-full px-1.5">{r.unread}</span>}
          </button>
        ))}
        {role !== 'student' && (
          <button onClick={openPicker} className="whitespace-nowrap px-3 py-1.5 rounded-full text-xs bg-emerald-500/20 text-emerald-300">＋ Yangi chat</button>
        )}
      </div>

      {showPicker && (
        <div className="card p-3 mb-2 max-h-64 overflow-y-auto space-y-1">
          <div className="flex justify-between text-xs text-slate-400 mb-1">
            <span>Kimga yozmoqchisiz?</span><button onClick={() => setShowPicker(false)}>✕</button>
          </div>
          {people.length === 0 && <p className="text-xs text-slate-500">Foydalanuvchilar yo'q</p>}
          {people.map((u) => (
            <button key={u.id} onClick={() => openDm(u)} className="w-full flex items-center gap-2 p-2 rounded-lg bg-white/5 text-left">
              <span className="text-sm flex-1 truncate">{u.first_name} {u.last_name}</span>
              <span className="text-[10px] text-slate-400">{u.role}{u.group_name ? ` · ${u.group_name}` : ''}</span>
            </button>
          ))}
        </div>
      )}

      {rooms.loading && <Spinner />}
      {rooms.error && <ErrorBox text={rooms.error} onRetry={rooms.reload} />}

      {/* xabarlar */}
      <div className="flex-1 overflow-y-auto space-y-2 pr-1 no-scrollbar">
        {loadingMsgs && <Spinner label="" />}
        {!loadingMsgs && msgs.length === 0 && roomId && <p className="text-center text-xs text-slate-500 py-8">Xabarlar yo'q — birinchi bo'lib yozing</p>}
        {msgs.map((m) => {
          const mine = m.sender_id === me?.id;
          return (
            <div key={m.id} className={`max-w-[82%] rounded-2xl px-3 py-2 text-sm ${mine ? 'ml-auto bg-sky-500 text-white' : 'bg-white/10'}`}>
              {m.reply?.body && <div className="text-[11px] opacity-70 border-l-2 border-white/40 pl-2 mb-1">↩ {m.reply.body}</div>}
              <div className="text-[11px] opacity-70">
                {mine ? 'Siz' : `${m.profiles?.first_name ?? ''} ${m.profiles?.last_name ?? ''}`}
                {m.profiles?.role && m.profiles.role !== 'student' && <span className="ml-1">• {m.profiles.role}</span>}
              </div>
              {m.kind === 'image' && (m.file_url
                ? <a href={m.file_url} target="_blank" rel="noreferrer"><img src={m.file_url} alt="" className="rounded-lg my-1 max-h-56" /></a>
                : <span className="text-[11px] opacity-70">🖼 rasm yuklanmoqda…</span>)}
              {m.kind === 'voice' && (m.file_url
                ? <audio controls preload="metadata" src={m.file_url} className="my-1 w-52" />
                : <span className="text-[11px] opacity-70">🎙 ovoz yuklanmoqda…</span>)}
              {m.kind === 'video' && (m.file_url
                ? <video controls playsInline preload="metadata" src={m.file_url} className="rounded-lg my-1 max-h-56" />
                : <span className="text-[11px] opacity-70">🎬 video yuklanmoqda…</span>)}
              {m.kind === 'file' && (m.file_url
                ? <a href={m.file_url} target="_blank" rel="noreferrer" className="underline block my-1">📎 {m.body}</a>
                : <span className="text-[11px] opacity-70">📎 {m.body}</span>)}
              {m.kind === 'text' && <div className="whitespace-pre-wrap break-words">{m.body}</div>}
              <div className="flex items-center gap-2 mt-1">
                <button onClick={() => setReply(m)} className="text-[11px] opacity-60">↩ Javob</button>
                {(mine || role !== 'student') && (
                  <button onClick={() => removeMsg(m)} className="text-[11px] opacity-60">🗑</button>
                )}
              </div>
            </div>
          );
        })}
        <div ref={endRef} />
      </div>

      {reply && (
        <div className="text-[11px] text-slate-400 flex justify-between mt-1">
          <span className="truncate">↩ {reply.body ?? reply.kind}</span>
          <button onClick={() => setReply(null)}>✕</button>
        </div>
      )}

      {recording && (
        <div className="card p-2 mt-2 text-center text-xs text-rose-300">
          ● {recording === 'voice' ? 'Ovoz yozilmoqda' : 'Video yozilmoqda'} {Math.floor(recSecs / 60)}:{String(recSecs % 60).padStart(2, '0')}
          <button onClick={() => recRef.current?.stop()} className="ml-3 px-2 py-1 rounded bg-white/10">Yuborish</button>
        </div>
      )}

      <div className="flex gap-1.5 mt-2 items-center">
        <button onClick={() => fileRef.current?.click()} className="w-9 h-9 rounded-xl bg-white/10">📎</button>
        <input ref={fileRef} type="file" accept="image/*,video/*,audio/*,.pdf,.doc,.docx" hidden onChange={pickFile} />
        <button onClick={() => recording ? recRef.current?.stop() : startRecord('voice')} className="w-9 h-9 rounded-xl bg-white/10">🎙</button>
        <button onClick={() => recording ? recRef.current?.stop() : startRecord('video')} className="w-9 h-9 rounded-xl bg-white/10">📹</button>
        <input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && send()}
          placeholder={sending ? 'Yuborilmoqda…' : 'Xabar…'} disabled={sending}
          className="flex-1 bg-white/10 rounded-xl px-3 h-9 text-sm" />
        <button onClick={() => send()} disabled={sending} className="btn-primary px-3 h-9 disabled:opacity-50">{sending ? '⏳' : '➤'}</button>
        <button onClick={() => startCall(false)} className="w-9 h-9 rounded-xl bg-emerald-500/20 text-emerald-300">📞</button>
        <button onClick={() => startCall(true)} className="w-9 h-9 rounded-xl bg-emerald-500/20 text-emerald-300">🎥</button>
      </div>
    </div>
  );
}

function useRoomList() {
  const [data, setData] = useState<any[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const load = useRef<() => Promise<void>>();
  load.current = async () => {
    setLoading(true); setError(null);
    try { setData(await call<any[]>('chat_rooms')); }
    catch (e: any) { setError(e.message); }
    finally { setLoading(false); }
  };
  useEffect(() => { load.current?.(); }, []);
  return { data, loading, error, reload: () => load.current?.() };
}
