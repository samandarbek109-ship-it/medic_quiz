import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { call, fileToBase64, getSupabase } from '../lib/api';
import { Spinner, ErrorBox } from '../hooks/useApi';
import { haptic, notifyHaptic, popup } from '../lib/telegram';

type Phase = 'idle' | 'incoming' | 'outgoing' | 'active';

const pathOf = (u?: string | null) => (u ? u.split('?')[0] : '');
const timeOf = (d: string) =>
  new Date(d).toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit' });
const dayOf = (d: string) => new Date(d).toDateString();
const dayLabel = (d: string) => {
  const dt = new Date(d);
  const today = new Date();
  const yest = new Date(Date.now() - 864e5);
  if (dt.toDateString() === today.toDateString()) return 'Bugun';
  if (dt.toDateString() === yest.toDateString()) return 'Kecha';
  return dt.toLocaleDateString('uz-UZ', { day: 'numeric', month: 'long' });
};
const preview = (m: any) =>
  !m ? '' : m.kind === 'image' ? '🖼 Rasm' : m.kind === 'voice' ? '🎙 Ovozli xabar'
    : m.kind === 'video' ? '🎬 Video xabar' : m.kind === 'file' ? `📎 ${m.body ?? 'Fayl'}` : (m.body ?? '');

const fmtSecs = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')}`;
const durCache = new Map<string, number>();

/** Telegram uslubidagi ovozli xabar: davomiylik bir marta aniqlanadi va keshlanadi */
const VoiceBubble = memo(function VoiceBubble({ id, url, playing, progress, onToggle, onSeek }: {
  id: string; url: string; playing: boolean; progress: number;
  onToggle: () => void; onSeek: (pct: number) => void;
}) {
  const key = pathOf(url);
  const [dur, setDur] = useState(() => durCache.get(key) ?? 0);

  useEffect(() => {
    if (dur || !url) return;
    const a = new Audio();
    a.preload = 'metadata';
    const ok = () => {
      if (Number.isFinite(a.duration) && a.duration > 0) {
        durCache.set(key, a.duration);
        setDur(a.duration);
      }
      a.src = '';
    };
    a.addEventListener('loadedmetadata', ok, { once: true });
    a.addEventListener('error', () => { a.src = ''; }, { once: true });
    a.src = url;
    return () => { a.src = ''; };
  }, [url, dur, key]);

  const bars = useMemo(() => waveOf(id), [id]);
  return (
    <div className="voice">
      <button className="voice-play" onClick={onToggle} aria-label="ijro">
        {playing
          ? <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1" /><rect x="14" y="5" width="4" height="14" rx="1" /></svg>
          : <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M8 5.5v13l11-6.5z" /></svg>}
      </button>
      <div className="voice-wave" onClick={(e) => {
        const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
        onSeek(Math.min(100, Math.max(0, ((e.clientX - r.left) / r.width) * 100)));
      }}>
        {bars.map((h, i) => (
          <span key={i} className={playing && (i / bars.length) * 100 <= progress ? 'on' : ''} style={{ height: h }} />
        ))}
      </div>
      <span className="voice-meta tabular">{playing && progress > 0 && dur ? fmtSecs((dur * progress) / 100) : dur ? fmtSecs(dur) : '—'}</span>
    </div>
  );
});

/** eski xabarning imzolangan URL'ini saqlab qolamiz — pleer/rasm qayta yuklanmasin (qotmasin) */
function mergeMessages(prev: any[], next: any[], force = false) {
  const byId = new Map(prev.map((m) => [m.id, m]));
  return next.map((m) => {
    const old = byId.get(m.id);
    if (force || !old) return m;
    // imzolangan URL har so'rovda yangilanadi — eski obyektni qaytaramiz,
    // shunda React qayta render qilmaydi va ovoz/rasm "qotmaydi"
    if (pathOf(old.file_url) === pathOf(m.file_url) && old.body === m.body && old.kind === m.kind) return old;
    return m;
  });
}
const sameMessages = (a: any[], b: any[]) =>
  a.length === b.length &&
  a.every((m, i) =>
    m.id === b[i].id &&
    m.body === b[i].body &&
    m.kind === b[i].kind &&
    pathOf(m.file_url) === pathOf(b[i].file_url));

/* stabиль waveform (xabar id dan) */
function waveOf(id: string) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) & 0xffffffff;
  return Array.from({ length: 26 }, (_, i) => {
    h = (h * 1103515245 + 12345) & 0x7fffffff;
    return 6 + ((h >> (i % 16)) % 17);
  });
}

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
  const [recSecs, setRecSecs] = useState(0);
  const [sending, setSending] = useState(false);
  const [lightbox, setLightbox] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const recRef = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const timerRef = useRef<any>(null);
  const roomCh = useRef<any>(null);

  /* ---------- ovoz pleeri (bitta umumiy <audio> — qotmaydi, ustma-ust ochilmaydi) ---------- */
  const audio = useRef<HTMLAudioElement | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const a = new Audio();
    a.preload = 'metadata';
    const onTime = () => { if (a.duration > 0) setProgress((a.currentTime / a.duration) * 100); };
    const onEnd = () => { setPlayingId(null); setProgress(0); };
    a.addEventListener('timeupdate', onTime);
    a.addEventListener('ended', onEnd);
    a.addEventListener('error', () => { setPlayingId(null); });
    audio.current = a;
    return () => { a.pause(); a.src = ''; };
  }, []);

  const toggleVoice = useCallback((m: any) => {
    const a = audio.current;
    if (!a || !m.file_url) return;
    if (playingId === m.id) { a.pause(); setPlayingId(null); haptic('light'); return; }
    if (pathOf(a.src) !== pathOf(m.file_url)) { a.src = m.file_url; setProgress(0); }
    a.dataset.id = m.id;
    setPlayingId(m.id);
    a.play().catch(() => { setPlayingId(null); popup('Ovozni ochib bo`lmadi — qayta urinib ko`ring'); });
    haptic('light');
  }, [playingId]);

  const seek = (m: any, pct: number) => {
    const a = audio.current;
    if (!a || !m.file_url) return;
    if (pathOf(a.src) !== pathOf(m.file_url)) { a.src = m.file_url; a.dataset.id = m.id; }
    const apply = () => { if (a.duration > 0) a.currentTime = (pct / 100) * a.duration; };
    if (a.readyState > 0) apply(); else a.addEventListener('loadedmetadata', apply, { once: true });
    setProgress(pct);
  };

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

  const lastReadId = useRef<string | null>(null);
  const loadMessages = useCallback(async (id: string, opts?: { quiet?: boolean; force?: boolean }) => {
    if (!opts?.quiet) setLoadingMsgs(true);
    try {
      const list = (await call<any[]>('chat_messages', { roomId: id })) ?? [];
      setMsgs((prev) => {
        const merged = mergeMessages(prev, list, !!opts?.force);
        return sameMessages(prev, merged) ? prev : merged;
      });
      // o'qilgan deb belgilash — faqat yangi xabar kelganda (oraliq yozuvlarni kamaytiradi)
      const lastId = list[list.length - 1]?.id ?? null;
      if (lastId && lastId !== lastReadId.current) {
        lastReadId.current = lastId;
        call('chat_read', { roomId: id }).then(() => rooms.reload()).catch(() => {});
      }
    } catch (e: any) { popup(e.message); }
    finally { if (!opts?.quiet) setLoadingMsgs(false); }
  }, []);

  // chatlar ro'yxati ekranida ham yangilanib turadi (yangi xabar kelsin)
  useEffect(() => {
    if (roomId) return;
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') rooms.reload();
    }, 10000);
    return () => clearInterval(t);
  }, [roomId]);

  // realtime + zaxira polling (faqat oyna ko'rinib turganda)
  useEffect(() => {
    if (!roomId) return;
    let cancelled = false;
    let sb: any = null;
    let ch: any = null;
    loadMessages(roomId);
    getSupabase()
      .then((client) => {
        if (cancelled) return;
        sb = client;
        ch = client.channel(`room:${roomId}`, { config: { broadcast: { self: true } } });
        ch.on('broadcast', { event: 'msg' }, () => { loadMessages(roomId, { quiet: true }); rooms.reload(); }).subscribe();
        roomCh.current = ch;
      })
      .catch(() => { /* realtime bo'lmasa polling ishlaydi */ });
    const poll = setInterval(() => {
      if (document.visibilityState === 'visible') loadMessages(roomId, { quiet: true });
    }, 4000);
    const onVis = () => { if (document.visibilityState === 'visible') loadMessages(roomId, { quiet: true, force: true }); };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      cancelled = true;
      clearInterval(poll);
      document.removeEventListener('visibilitychange', onVis);
      if (sb && ch) sb.removeChannel(ch);
      roomCh.current = null;
    };
  }, [roomId]);

  // pastga scroll — faqat pastda bo'lsak yoki o'zimiz yozgan bo'lsak
  const prevCount = useRef(0);
  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 140;
    if (msgs.length > prevCount.current && (nearBottom || msgs[msgs.length - 1]?.sender_id === me?.id)) {
      requestAnimationFrame(() => endRef.current?.scrollIntoView({ block: 'end' }));
    }
    prevCount.current = msgs.length;
  }, [msgs, me?.id]);

  /* ---------- qo'ng'iroq ---------- */
  function cleanupCall() {
    pcRef.current?.close(); pcRef.current = null;
    localStream.current?.getTracks().forEach((t) => t.stop()); localStream.current = null;
    pendingOffer.current = null;
    setPhase('idle'); setCallVideo(false);
  }

  async function ensureCallChannel() {
    if (!roomId || !me) return null;
    const sb = await getSupabase();
    if (callCh.current) await sb.removeChannel(callCh.current);
    const ch = sb.channel(`call:${roomId}`, { config: { broadcast: { self: false } } });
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
        try { await pcRef.current.addIceCandidate(new RTCIceCandidate(p.candidate)); } catch { /* ignore */ }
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
      setCallVideo(video); setPeerName("Qo'ng'iroq…"); setPhase('outgoing');
      sendSig({ type: 'offer', sdp: offer, video, name: me.first_name });
      haptic('medium');
    } catch {
      notifyHaptic('error'); popup('Kamera/mikrofon ruxsati kerak'); cleanupCall();
    }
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
      loadMessages(roomId, { quiet: true });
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
    const kind = f.type.startsWith('image/') ? 'image' : f.type.startsWith('audio/') ? 'voice'
      : f.type.startsWith('video/') ? 'video' : 'file';
    await send({ body: f.name, kind, fileBase64: b64, mime: f.type });
    e.target.value = '';
  }

  function pickMime(kind: 'voice' | 'video') {
    const list = kind === 'voice'
      ? ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg']
      : ['video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'];
    for (const c of list) {
      try { if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(c)) return c; } catch { /* ignore */ }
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

  const activeRoom = useMemo(() => (rooms.data ?? []).find((r: any) => r.id === roomId) ?? null, [rooms.data, roomId]);

  /* ---------- qo'ng'iroq oynasi ---------- */
  const callOverlay = phase !== 'idle' && (
    <div className="fixed inset-0 z-50 bg-black/95 flex flex-col items-center justify-center gap-4 p-6">
      <p className="text-tg-btnText text-[17px] font-semibold text-center">
        {phase === 'incoming' ? `📞 Kiruvchi qo'ng'iroq: ${peerName}` :
         phase === 'outgoing' ? `⏳ Qo'ng'iroq qilinmoqda: ${peerName}` :
         `🔴 ${peerName} bilan aloqada`}
      </p>
      <div className="relative w-full max-w-sm aspect-video bg-black rounded-2xl overflow-hidden">
        <video ref={remoteVideo} autoPlay playsInline className="w-full h-full object-cover" />
        {callVideo && <video ref={localVideo} autoPlay muted playsInline className="absolute bottom-2 right-2 w-24 rounded-lg border border-white/30" />}
      </div>
      <div className="flex gap-3">
        {phase === 'incoming' && (
          <>
            <button onClick={acceptCall} className="px-6 py-3 rounded-full bg-ok text-tg-btnText font-semibold">Qabul qilish</button>
            <button onClick={() => { sendSig({ type: 'busy', to: pendingOffer.current?.from }); hangup(false); }} className="px-6 py-3 rounded-full bg-bad text-tg-btnText">Rad etish</button>
          </>
        )}
        {phase === 'outgoing' && <button onClick={() => hangup()} className="px-6 py-3 rounded-full bg-bad text-tg-btnText">Bekor qilish</button>}
        {phase === 'active' && <button onClick={() => hangup()} className="px-6 py-3 rounded-full bg-bad text-tg-btnText">Tugatish</button>}
      </div>
    </div>
  );

  /* ---------- 1) Chat ro'yxati (Telegram "Chats" ekrani) ---------- */
  if (!roomId) {
    return (
      <div className="pb-2 overflow-y-auto no-scrollbar">
        {callOverlay}
        <div className="flex items-center justify-between px-1 pb-2">
          <h1 className="text-[22px] font-semibold">Chatlar</h1>
          {role !== 'student' && (
            <button onClick={openPicker} className="btn-ghost px-3 text-[13px]">＋ Yangi</button>
          )}
        </div>
        {showPicker && (
          <div className="card p-2 mb-2 max-h-64 overflow-y-auto">
            <div className="flex justify-between text-[12px] text-tg-hint px-2 pb-1">
              <span>Kimga yozmoqchisiz?</span>
              <button onClick={() => setShowPicker(false)}>✕</button>
            </div>
            {people.length === 0 && <p className="text-[12px] text-tg-hint px-2 py-2">Foydalanuvchilar yo'q</p>}
            {people.map((u) => (
              <button key={u.id} onClick={() => openDm(u)} className="list-row w-full text-left !min-h-[46px]">
                <span className="w-8 h-8 rounded-full tint-accent text-tg-accent grid place-items-center text-[13px] font-semibold">
                  {(u.first_name ?? '?')[0]}
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block text-[15px] truncate">{u.first_name} {u.last_name}</span>
                  <span className="block text-[12px] text-tg-hint truncate">{u.role}{u.group_name ? ` · ${u.group_name}` : ''}</span>
                </span>
              </button>
            ))}
          </div>
        )}
        {rooms.loading && <Spinner />}
        {rooms.error && <ErrorBox text={rooms.error} onRetry={rooms.reload} />}
        {!rooms.loading && (rooms.data ?? []).length === 0 && (
          <div className="card p-6 text-center text-[13px] text-tg-hint">Chatlar yo'q</div>
        )}
        <div className="list">
          {(rooms.data ?? []).map((r: any) => (
            <button key={r.id} onClick={() => { setRoomId(r.id); haptic(); }} className="list-row w-full text-left">
              <span className="w-11 h-11 rounded-full tint-accent text-tg-accent grid place-items-center text-[17px] font-semibold flex-none">
                {r.kind === 'dm' ? '👤' : '👥'}
              </span>
              <span className="flex-1 min-w-0">
                <span className="flex items-center gap-2">
                  <span className="flex-1 text-[15px] font-medium truncate">{r.title}</span>
                  <span className="text-[12px] text-tg-hint flex-none">
                    {r.last_message?.created_at ? timeOf(r.last_message.created_at) : ''}
                  </span>
                </span>
                <span className="flex items-center gap-2">
                  <span className="flex-1 text-[13.5px] text-tg-hint truncate">{preview(r.last_message) || 'Xabar yo‘q'}</span>
                  {r.unread > 0 && (
                    <span className="flex-none min-w-[20px] h-[20px] px-1.5 rounded-full bg-tg-accent text-tg-btnText text-[11px] font-semibold grid place-items-center">
                      {r.unread}
                    </span>
                  )}
                </span>
              </span>
            </button>
          ))}
        </div>
      </div>
    );
  }

  /* ---------- 2) Chat oynasi (Telegram chat uslubi) ---------- */
  const groups: { day: string; label: string; items: any[] }[] = [];
  msgs.forEach((m) => {
    const d = dayOf(m.created_at);
    const last = groups[groups.length - 1];
    if (last && last.day === d) last.items.push(m);
    else groups.push({ day: d, label: dayLabel(m.created_at), items: [m] });
  });

  return (
    <div className="flex flex-col flex-1 min-h-0 chat-bg -mx-3 px-3">
      {callOverlay}

      {/* chat sarlavhasi */}
      <div className="flex items-center gap-2 pb-2">
        <button onClick={() => { setRoomId(null); setMsgs([]); rooms.reload(); haptic('light'); }} className="text-tg-accent text-[22px] leading-none px-1">‹</button>
        <div className="min-w-0 flex-1">
          <p className="text-[16px] font-semibold truncate leading-tight">{activeRoom?.title ?? 'Chat'}</p>
          <p className="text-[12px] text-tg-hint leading-tight">{msgs.length ? `${msgs.length} xabar` : 'xabar yo‘q'}</p>
        </div>
        <button onClick={() => startCall(false)} className="w-9 h-9 rounded-full grid place-items-center bg-tg-surface text-[15px]">📞</button>
        <button onClick={() => startCall(true)} className="w-9 h-9 rounded-full grid place-items-center bg-tg-surface text-[15px]">🎥</button>
      </div>

      {/* xabarlar */}
      <div ref={listRef} className="flex-1 overflow-y-auto no-scrollbar flex flex-col gap-1.5 px-0.5 pb-2">
        {loadingMsgs && msgs.length === 0 && (
          <div className="space-y-2 py-2">
            <div className="skeleton h-10 w-2/3" />
            <div className="skeleton h-10 w-1/2 ml-auto" />
            <div className="skeleton h-10 w-3/5" />
          </div>
        )}
        {!loadingMsgs && msgs.length === 0 && (
          <p className="text-center text-[13px] text-tg-hint py-10">Xabarlar yo'q — birinchi bo'lib yozing</p>
        )}
        {groups.map((g) => (
          <div key={g.day} className="flex flex-col gap-1.5">
            <div className="date-sep">{g.label}</div>
            {g.items.map((m, idx) => {
              const mine = m.sender_id === me?.id;
              const isLast = idx === g.items.length - 1;
              const kind = m.kind;
              return (
                <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                  <div className={`bubble ${mine ? 'bubble-out' : 'bubble-in'} ${isLast ? '' : '!rounded-b-[12px]'}`}
                    onDoubleClick={() => setReply(m)}>
                    {!mine && (m.profiles?.role !== 'student') && (
                      <p className="text-[12.5px] font-semibold text-tg-accent mb-0.5">
                        {m.profiles?.first_name} {m.profiles?.role === 'admin' ? '· admin' : m.profiles?.role === 'teacher' ? '· ustoz' : ''}
                      </p>
                    )}
                    {m.reply?.body && (
                      <div className="text-[12.5px] opacity-70 border-l-2 border-current pl-2 mb-1 rounded-sm">
                        {m.reply.kind === 'voice' ? '🎙 Ovozli xabar' : m.reply.body}
                      </div>
                    )}

                    {kind === 'text' && <p className="whitespace-pre-wrap break-words">{m.body}</p>}

                    {kind === 'image' && (m.file_url ? (
                      <img src={m.file_url} alt="" loading="lazy" decoding="async"
                        onClick={() => setLightbox(m.file_url)}
                        className="rounded-lg max-h-60 w-auto cursor-pointer" />
                    ) : <span className="text-[12.5px] opacity-60">🖼 yuklanmoqda…</span>)}

                    {kind === 'voice' && (m.file_url
                      ? <VoiceBubble
                          id={m.id}
                          url={m.file_url}
                          playing={playingId === m.id}
                          progress={playingId === m.id ? progress : 0}
                          onToggle={() => toggleVoice(m)}
                          onSeek={(pct) => seek(m, pct)}
                        />
                      : <span className="text-[12.5px] opacity-60">🎙 yuklanmoqda…</span>)}

                    {kind === 'video' && (m.file_url
                      ? <video src={m.file_url} controls playsInline preload="metadata" className="rounded-lg max-h-60 my-0.5" />
                      : <span className="text-[12.5px] opacity-60">🎬 yuklanmoqda…</span>)}

                    {kind === 'file' && (m.file_url
                      ? <a href={m.file_url} target="_blank" rel="noreferrer" className="underline">📎 {m.body}</a>
                      : <span className="text-[12.5px] opacity-60">📎 {m.body}</span>)}

                    <span className="bubble-time">
                      {timeOf(m.created_at)}
                      {mine && <span className="ml-1 text-tg-accent">✓✓</span>}
                    </span>

                    {/* amallar */}
                    <span className="clear-both" />
                    <span className="inline-flex gap-2 mt-0.5 text-[11px] opacity-55">
                      <button onClick={() => setReply(m)} className="underline decoration-dotted">javob</button>
                      {(mine || role !== 'student') && <button onClick={() => removeMsg(m)} className="underline decoration-dotted">o‘chirish</button>}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        ))}
        <div ref={endRef} />
      </div>

      {/* javob holati */}
      {reply && (
        <div className="flex items-center gap-2 text-[12.5px] text-tg-hint px-1 py-1">
          <span className="flex-1 truncate">↩ {preview(reply) || 'xabar'}</span>
          <button onClick={() => setReply(null)}>✕</button>
        </div>
      )}

      {/* yozish holati */}
      {recording && (
        <div className="flex items-center justify-between px-2 py-1.5 text-[13px] text-rose-500">
          <span className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-bad animate-pulse" />
            {recording === 'voice' ? 'Ovoz yozilmoqda' : 'Video yozilmoqda'} {Math.floor(recSecs / 60)}:{String(recSecs % 60).padStart(2, '0')}
          </span>
          <button onClick={() => recRef.current?.stop()} className="btn-primary px-3 py-1 text-[13px]">Yuborish</button>
        </div>
      )}

      {/* kiritish paneli */}
      <div className="flex items-end gap-1.5 py-1.5">
        <button onClick={() => fileRef.current?.click()} className="w-9 h-9 rounded-full grid place-items-center bg-tg-surface text-[17px]" aria-label="fayl">📎</button>
        <input ref={fileRef} type="file" accept="image/*,video/*,audio/*,.pdf,.doc,.docx" hidden onChange={pickFile} />
        <div className="flex-1 flex items-end bg-tg-surface rounded-[18px] px-1 py-0.5">
          <textarea
            rows={1}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}
            placeholder={sending ? 'Yuborilmoqda…' : 'Xabar yozing…'}
            disabled={sending}
            className="flex-1 bg-transparent resize-none max-h-24 px-2 py-2 text-[15px] leading-tight"
            style={{ height: Math.min(96, 22 + text.split('\n').length * 20) }}
          />
          <button onClick={() => (recording ? recRef.current?.stop() : startRecord('voice'))}
            className="w-8 h-8 rounded-full grid place-items-center text-[16px]" aria-label="ovoz">🎙</button>
          <button onClick={() => (recording ? recRef.current?.stop() : startRecord('video'))}
            className="w-8 h-8 rounded-full grid place-items-center text-[16px]" aria-label="video">📹</button>
        </div>
        {(text.trim() || sending) ? (
          <button onClick={() => send()} disabled={sending} className="w-10 h-10 rounded-full grid place-items-center bg-tg-btn text-tg-btnText disabled:opacity-50" aria-label="yuborish">
            {sending
              ? <span className="w-4 h-4 rounded-full border-2 border-white/60 border-t-transparent animate-spin" />
              : <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M3.4 20.4 21 12 3.4 3.6 3.4 10l12 2-12 2z" /></svg>}
          </button>
        ) : (
          <button onClick={() => (recording ? recRef.current?.stop() : startRecord('voice'))}
            className="w-10 h-10 rounded-full grid place-items-center bg-tg-surface text-[18px]" aria-label="mikrofon">🎤</button>
        )}
      </div>

      {lightbox && (
        <div className="fixed inset-0 z-50 bg-black/95 flex items-center justify-center p-3" onClick={() => setLightbox(null)}>
          <img src={lightbox} alt="" className="max-h-full max-w-full object-contain" />
        </div>
      )}
    </div>
  );
}

function useRoomList() {
  const [data, setData] = useState<any[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const load = useRef<(quiet?: boolean) => Promise<void>>();
  load.current = async (quiet = false) => {
    if (!quiet) { setLoading(true); setError(null); }
    try { setData(await call<any[]>('chat_rooms')); }
    catch (e: any) { if (!quiet) setError(e.message); }
    finally { if (!quiet) setLoading(false); }
  };
  useEffect(() => { load.current?.(); }, []);
  return { data, loading, error, reload: () => load.current?.(true) };
}
