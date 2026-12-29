import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { call, fileToBase64, getSupabase } from '../lib/api';
import { Spinner, ErrorBox } from '../hooks/useApi';
import { haptic, notifyHaptic, popup } from '../lib/telegram';

/* ============================ yordamchilar ============================ */
const pathOf = (u?: string | null) => (u ? u.split('?')[0] : '');
const timeOf = (d: string) => new Date(d).toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit' });
const dayOf = (d: string) => new Date(d).toDateString();
const dayLabel = (d: string) => {
  const dt = new Date(d);
  if (dt.toDateString() === new Date().toDateString()) return 'Bugun';
  if (dt.toDateString() === new Date(Date.now() - 864e5).toDateString()) return 'Kecha';
  return dt.toLocaleDateString('uz-UZ', { day: 'numeric', month: 'long' });
};
const preview = (m: any) =>
  !m ? '' : m.kind === 'image' ? '🖼 Rasm' : m.kind === 'voice' ? '🎙 Ovozli xabar'
    : m.kind === 'video' ? '🎬 Video xabar' : m.kind === 'file' ? `📎 ${m.body ?? 'Fayl'}` : (m.body ?? '');
const fmtSecs = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')}`;

/** eski xabarning imzolangan URL'ini va obyektini saqlab qolamiz — ovoz/rasm qayta yuklanmaydi */
function mergeMessages(prev: any[], next: any[], force = false) {
  const byId = new Map(prev.map((m) => [m.id, m]));
  return next.map((m) => {
    const old = byId.get(m.id);
    if (force || !old) return m;
    if (pathOf(old.file_url) === pathOf(m.file_url) && old.body === m.body && old.kind === m.kind) return old;
    return m;
  });
}
const sameMessages = (a: any[], b: any[]) =>
  a.length === b.length &&
  a.every((m, i) =>
    m.id === b[i].id && m.body === b[i].body && m.kind === b[i].kind &&
    pathOf(m.file_url) === pathOf(b[i].file_url));

/** barqaror "waveform" (xabar id dan) */
function waveOf(id: string) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) & 0xffffffff;
  return Array.from({ length: 26 }, (_, i) => {
    h = (h * 1103515245 + 12345) & 0x7fffffff;
    return 6 + ((h >> (i % 16)) % 17);
  });
}

const ICONS = {
  mic: 'M12 15a3 3 0 0 0 3-3V6a3 3 0 1 0-6 0v6a3 3 0 0 0 3 3zM5 11a7 7 0 0 0 14 0M12 18v3',
  camera: 'M15 10.5 21 7v10l-6-3.5M3 7.5A1.5 1.5 0 0 1 4.5 6h9A1.5 1.5 0 0 1 15 7.5v9A1.5 1.5 0 0 1 13.5 18h-9A1.5 1.5 0 0 1 3 16.5z',
  image: 'M4 5h16v14H4zM4 15l4.5-4.5 3.5 3.5 3-3L20 15',
  doc: 'M7 3h7l4 4v14H7zM14 3v5h4',
  attach: 'M21 11.5 12.5 20a4.5 4.5 0 0 1-6.4-6.4l8-8a3 3 0 0 1 4.3 4.3l-8 8a1.5 1.5 0 0 1-2.1-2.1l7-7',
  send: 'M3.4 20.4 21 12 3.4 3.6 3.4 10l12 2-12 2z',
};

function Svg({ d, size = 22 }: { d: string; size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor"
      strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

/* ============================ ovozli xabar ============================ */
const durCache = new Map<string, number>();

const VoiceBubble = memo(function VoiceBubble({ id, url, playing, progress, onPlay, onSeek }: {
  id: string; url: string; playing: boolean; progress: number;
  onPlay: (m: any) => void; onSeek: (m: any, pct: number) => void;
}) {
  const key = pathOf(url);
  const [dur, setDur] = useState(() => durCache.get(key) ?? 0);

  useEffect(() => {
    if (dur || !url) return;
    const a = new Audio();
    a.preload = 'metadata';
    const ok = () => {
      if (Number.isFinite(a.duration) && a.duration > 0) { durCache.set(key, a.duration); setDur(a.duration); }
      a.src = '';
    };
    a.addEventListener('loadedmetadata', ok, { once: true });
    a.addEventListener('error', () => { a.src = ''; }, { once: true });
    a.src = url;
    return () => { a.src = ''; };
  }, [url, dur, key]);

  const bars = useMemo(() => waveOf(id), [id]);
  const item = { id, file_url: url };

  return (
    <div className="voice">
      <button className="voice-play" onClick={() => onPlay(item)} aria-label="ijro">
        {playing
          ? <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1" /><rect x="14" y="5" width="4" height="14" rx="1" /></svg>
          : <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor"><path d="M8 5.5v13l11-6.5z" /></svg>}
      </button>
      <div className="voice-wave" onClick={(e) => {
        const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
        onSeek(item, Math.min(100, Math.max(0, ((e.clientX - r.left) / r.width) * 100)));
      }}>
        {bars.map((h, i) => (
          <span key={i} className={playing && (i / bars.length) * 100 <= progress ? 'on' : ''} style={{ height: h }} />
        ))}
      </div>
      <span className="voice-meta tabular">
        {playing && progress > 0 && dur ? fmtSecs((dur * progress) / 100) : dur ? fmtSecs(dur) : '—'}
      </span>
    </div>
  );
});

/* ============================ dumaloq video (video note) ============================ */
const RoundVideo = memo(function RoundVideo({ url }: { url: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  return (
    <div className="relative">
      <video
        ref={ref}
        src={url}
        playsInline
        loop
        preload="metadata"
        className="round-video"
        onClick={() => {
          const v = ref.current;
          if (!v) return;
          if (v.paused) { v.play().catch(() => {}); setPlaying(true); } else { v.pause(); setPlaying(false); }
        }}
      />
      {!playing && (
        <span className="absolute inset-0 grid place-items-center pointer-events-none">
          <span className="w-11 h-11 rounded-full bg-black/45 grid place-items-center">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="#fff"><path d="M8 5.5v13l11-6.5z" /></svg>
          </span>
        </span>
      )}
    </div>
  );
});

/* ============================ xabar qatori ============================ */
type RowProps = {
  m: any;
  mine: boolean;
  playing: boolean;
  progress: number;
  canDelete: boolean;
  onReply: (m: any) => void;
  onDelete: (m: any) => void;
  onPlay: (m: any) => void;
  onSeek: (m: any, pct: number) => void;
  onZoom: (url: string) => void;
};

const MessageRow = memo(function MessageRow({
  m, mine, playing, progress, canDelete, onReply, onDelete, onPlay, onSeek, onZoom,
}: RowProps) {
  const kind = m.kind;
  const isNote = kind === 'video' && (m.body ?? '').toLowerCase().includes('video xabar');
  return (
    <div className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
      <div className={`bubble ${mine ? 'bubble-out' : 'bubble-in'}`} onDoubleClick={() => onReply(m)}>
        {!mine && m.profiles?.role && m.profiles.role !== 'student' && (
          <p className="text-[12.5px] font-semibold text-tg-accent mb-0.5">
            {m.profiles?.first_name}{m.profiles.role === 'admin' ? ' · admin' : ' · ustoz'}
          </p>
        )}
        {m.reply?.body && (
          <div className="text-[12.5px] opacity-70 border-l-2 border-current pl-2 mb-1">
            {m.reply.kind === 'voice' ? '🎙 Ovozli xabar' : m.reply.body}
          </div>
        )}

        {kind === 'text' && <p className="whitespace-pre-wrap break-words">{m.body}</p>}

        {kind === 'image' && (m.file_url
          ? <img src={m.file_url} alt="" loading="lazy" decoding="async" onClick={() => onZoom(m.file_url)}
              className="rounded-lg max-h-64 w-auto cursor-pointer" />
          : <span className="text-[12.5px] opacity-60">🖼 yuklanmoqda…</span>)}

        {kind === 'voice' && (m.file_url
          ? <VoiceBubble id={m.id} url={m.file_url} playing={playing} progress={progress} onPlay={onPlay} onSeek={onSeek} />
          : <span className="text-[12.5px] opacity-60">🎙 yuklanmoqda…</span>)}

        {kind === 'video' && (m.file_url
          ? (isNote
              ? <RoundVideo url={m.file_url} />
              : <video src={m.file_url} controls playsInline preload="metadata" className="rounded-lg max-h-60" />)
          : <span className="text-[12.5px] opacity-60">🎬 yuklanmoqda…</span>)}

        {kind === 'file' && (m.file_url
          ? <a href={m.file_url} target="_blank" rel="noreferrer" className="underline">📎 {m.body}</a>
          : <span className="text-[12.5px] opacity-60">📎 {m.body}</span>)}

        <span className="bubble-time">
          {timeOf(m.created_at)}{mine && <span className="ml-1 text-tg-accent">✓✓</span>}
        </span>
        <span className="clear-both" />
        <span className="inline-flex gap-2 mt-0.5 text-[11px] opacity-55">
          <button onClick={() => onReply(m)} className="underline decoration-dotted">javob</button>
          {canDelete && <button onClick={() => onDelete(m)} className="underline decoration-dotted">o‘chirish</button>}
        </span>
      </div>
    </div>
  );
});

/* ============================ guruh qo'ng'irog'i (mesh) ============================ */
type CallPeer = { id: string; name: string; stream: MediaStream };

function useGroupCall(roomId: string | null, me: any, onJoinSeen: (p: any) => void) {
  const [status, setStatus] = useState<'idle' | 'live'>('idle');
  const [video, setVideo] = useState(false);
  const [muted, setMuted] = useState(false);
  const [peers, setPeers] = useState<CallPeer[]>([]);
  const localStream = useRef<MediaStream | null>(null);
  const pcs = useRef(new Map<string, RTCPeerConnection>());
  const info = useRef(new Map<string, CallPeer>());
  const ch = useRef<any>(null);
  const sbRef = useRef<any>(null);
  const live = useRef(false);
  const videoOn = useRef(false);
  const meRef = useRef<any>(null);
  const joinSeen = useRef(onJoinSeen);
  joinSeen.current = onJoinSeen;
  meRef.current = me;

  const publish = useCallback(() => setPeers([...info.current.values()]), []);
  const send = useCallback((payload: any) => {
    ch.current?.send({ type: 'broadcast', event: 'sig', payload: { ...payload, from: meRef.current?.id } });
  }, []);

  const closePeer = useCallback((peerId: string) => {
    const pc = pcs.current.get(peerId);
    if (pc) { try { pc.close(); } catch { /* ignore */ } pcs.current.delete(peerId); }
    if (info.current.delete(peerId)) publish();
  }, [publish]);

  const pcFor = useCallback((peerId: string, name?: string) => {
    const existing = pcs.current.get(peerId);
    if (existing) return existing;
    const pc = new RTCPeerConnection({
      iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }],
    });
    localStream.current?.getTracks().forEach((t) => pc.addTrack(t, localStream.current!));
    pc.onicecandidate = (e) => { if (e.candidate) send({ type: 'ice', to: peerId, candidate: e.candidate }); };
    pc.ontrack = (e) => {
      const stream = e.streams[0] ?? new MediaStream([e.track]);
      const known = info.current.get(peerId);
      info.current.set(peerId, { id: peerId, name: known?.name ?? name ?? 'Ishtirokchi', stream });
      publish();
    };
    pc.onconnectionstatechange = () => {
      if (['failed', 'closed'].includes(pc.connectionState)) closePeer(peerId);
    };
    pcs.current.set(peerId, pc);
    return pc;
  }, [send, publish, closePeer]);

  const handle = useCallback(async (p: any) => {
    if (!p || p.from === meRef.current?.id) return;
    if (p.to && p.to !== meRef.current?.id) return;
    try {
      if (p.type === 'join' || p.type === 'here') {
        if (!live.current) { if (p.type === 'join') joinSeen.current(p); return; }
        // "glare" bo'lmasin: id'si katta tomon offer yuboradi, kichigi javob beradi
        if (!info.current.has(p.from)) {
          info.current.set(p.from, { id: p.from, name: p.name ?? 'Ishtirokchi', stream: new MediaStream() });
          publish();
        }
        if ((meRef.current?.id ?? '') > p.from) {
          const pc = pcFor(p.from, p.name);
          if (pc.signalingState === 'stable') {
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            send({ type: 'offer', to: p.from, sdp: offer, name: meRef.current?.first_name, video: videoOn.current });
          }
        } else if (p.type === 'join') {
          // kichik id — o'zimni tanishtiramiz, offer katta tomondan keladi
          send({ type: 'here', to: p.from, name: meRef.current?.first_name });
        }
      } else if (p.type === 'offer') {
        if (!live.current) return;
        const pc = pcFor(p.from, p.name);
        await pc.setRemoteDescription(new RTCSessionDescription(p.sdp));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        info.current.set(p.from, {
          id: p.from, name: p.name ?? 'Ishtirokchi',
          stream: info.current.get(p.from)?.stream ?? new MediaStream(),
        });
        publish();
        send({ type: 'answer', to: p.from, sdp: answer, name: meRef.current?.first_name });
      } else if (p.type === 'answer') {
        const pc = pcs.current.get(p.from);
        if (pc) await pc.setRemoteDescription(new RTCSessionDescription(p.sdp));
      } else if (p.type === 'ice') {
        const pc = pcs.current.get(p.from);
        if (pc && p.candidate) { try { await pc.addIceCandidate(new RTCIceCandidate(p.candidate)); } catch { /* ignore */ } }
      } else if (p.type === 'leave' || p.type === 'end') {
        closePeer(p.from);
      }
    } catch { /* signaling xatosi — qolgan ishtirokchilarga ta'sir qilmaydi */ }
  }, [pcFor, publish, send, closePeer]);

  const ensureChannel = useCallback(async () => {
    if (!roomId) return null;
    if (ch.current) return ch.current;
    const sb = sbRef.current ?? (sbRef.current = await getSupabase());
    const c = sb.channel(`call:${roomId}`, { config: { broadcast: { self: false } } });
    c.on('broadcast', { event: 'sig' }, ({ payload }: any) => handle(payload));
    await c.subscribe();
    ch.current = c;
    return c;
  }, [roomId, handle]);

  const leave = useCallback(() => {
    send({ type: 'leave' });
    pcs.current.forEach((pc) => { try { pc.close(); } catch { /* ignore */ } });
    pcs.current.clear(); info.current.clear();
    localStream.current?.getTracks().forEach((t) => t.stop());
    localStream.current = null;
    live.current = false; videoOn.current = false;
    setStatus('idle'); setPeers([]); setVideo(false); setMuted(false);
  }, [send]);

  const join = useCallback(async (withVideo: boolean) => {
    if (live.current) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
        video: withVideo ? { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } } : false,
      });
      localStream.current = stream;
      live.current = true; videoOn.current = withVideo;
      setStatus('live'); setVideo(withVideo); setMuted(false); setPeers([]);
      try { await ensureChannel(); } catch { /* realtime bo'lmasa ham imkon bor */ }
      send({ type: 'join', name: meRef.current?.first_name, video: withVideo });
      haptic('medium');
    } catch {
      notifyHaptic('error');
      popup('Mikrofon/kamera ruxsati kerak — Telegram sozlamalaridan ruxsat bering');
    }
  }, [ensureChannel, send]);

  const toggleMute = useCallback(() => {
    const tracks = localStream.current?.getAudioTracks() ?? [];
    const next = !(tracks[0]?.enabled ?? true);
    tracks.forEach((t) => { t.enabled = next; });
    setMuted(!next);
    haptic('light');
  }, []);

  const toggleCam = useCallback(() => {
    const tracks = localStream.current?.getVideoTracks() ?? [];
    if (!tracks.length) return;
    const next = !(tracks[0]?.enabled ?? true);
    tracks.forEach((t) => { t.enabled = next; });
    setVideo(next);
    haptic('light');
  }, []);

  // kanalga doim obuna — guruhda kim qo'ng'iroqqa kirganini bilish uchun
  useEffect(() => {
    if (!roomId) return;
    ensureChannel().catch(() => {});
    return () => {
      if (ch.current) { try { sbRef.current?.removeChannel(ch.current); } catch { /* ignore */ } ch.current = null; }
      pcs.current.forEach((pc) => { try { pc.close(); } catch { /* ignore */ } });
      pcs.current.clear(); info.current.clear();
      localStream.current?.getTracks().forEach((t) => t.stop());
      localStream.current = null;
      live.current = false;
      setStatus('idle'); setPeers([]);
    };
  }, [roomId, ensureChannel]);

  return { status, video, muted, peers, localStream, join, leave, toggleMute, toggleCam };
}

/* qo'ng'iroqdagi ishtirokchi plitasi */
function CallTile({ peer, local, video }: { peer: { name: string; stream?: MediaStream }; local?: boolean; video?: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (ref.current && peer.stream) ref.current.srcObject = peer.stream;
  }, [peer.stream]);
  return (
    <div className="call-tile">
      <video ref={ref} autoPlay playsInline muted={local} />
      {!video && (
        <div className="absolute inset-0 grid place-items-center bg-[#101820]">
          <span className="w-14 h-14 rounded-full bg-white/15 text-white grid place-items-center text-[20px] font-semibold">
            {(peer.name ?? '?')[0]}
          </span>
        </div>
      )}
      <span className="name">{peer.name}{local ? ' (siz)' : ''}</span>
    </div>
  );
}

/* ============================ asosiy sahifa ============================ */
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
  const [sending, setSending] = useState(false);
  const [lightbox, setLightbox] = useState<string | null>(null);
  const [sheet, setSheet] = useState(false);
  const [incoming, setIncoming] = useState<any>(null);

  const [recording, setRecording] = useState<null | 'voice' | 'round'>(null);
  const [recSecs, setRecSecs] = useState(0);
  const [levels, setLevels] = useState<number[]>(Array(22).fill(4));
  const previewRef = useRef<HTMLVideoElement>(null);

  const endRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const recRef = useRef<MediaRecorder | null>(null);
  const recStream = useRef<MediaStream | null>(null);
  const chunks = useRef<Blob[]>([]);
  const timerRef = useRef<any>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const roomCh = useRef<any>(null);
  const lastReadId = useRef<string | null>(null);

  const onJoinSeen = useCallback((p: any) => { setIncoming(p); }, []);
  const roomCall = useGroupCall(roomId, me, onJoinSeen);

  /* ---------- ovoz pleeri (bitta umumiy element) ---------- */
  const audio = useRef<HTMLAudioElement | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const a = new Audio();
    a.preload = 'metadata';
    a.addEventListener('timeupdate', () => { if (a.duration > 0) setProgress((a.currentTime / a.duration) * 100); });
    a.addEventListener('ended', () => { setPlayingId(null); setProgress(0); });
    a.addEventListener('error', () => setPlayingId(null));
    audio.current = a;
    return () => { a.pause(); a.src = ''; };
  }, []);

  const toggleVoice = useCallback((m: any) => {
    const a = audio.current;
    if (!a || !m.file_url) return;
    if (playingId === m.id) { a.pause(); setPlayingId(null); return; }
    if (pathOf(a.src) !== pathOf(m.file_url)) { a.src = m.file_url; setProgress(0); }
    setPlayingId(m.id);
    a.play().catch(() => { setPlayingId(null); popup('Ovozni ochib bo`lmadi'); });
    haptic('light');
  }, [playingId]);

  const seekVoice = useCallback((m: any, pct: number) => {
    const a = audio.current;
    if (!a || !m.file_url) return;
    if (pathOf(a.src) !== pathOf(m.file_url)) a.src = m.file_url;
    const apply = () => { if (a.duration > 0) a.currentTime = (pct / 100) * a.duration; };
    if (a.readyState > 0) apply(); else a.addEventListener('loadedmetadata', apply, { once: true });
    setProgress(pct);
  }, []);

  useEffect(() => { call('me').then((r: any) => setMe(r.profile)).catch(() => {}); }, []);

  // dumaloq video yozuvida o'z aksimizni ko'rsatish
  useEffect(() => {
    if (recording === 'round' && previewRef.current && recStream.current) {
      previewRef.current.srcObject = recStream.current;
    }
  }, [recording]);

  /* ---------- xabarlarni yuklash ---------- */
  const loadMessages = useCallback(async (id: string, opts?: { quiet?: boolean; force?: boolean }) => {
    if (!opts?.quiet) setLoadingMsgs(true);
    try {
      const list = (await call<any[]>('chat_messages', { roomId: id })) ?? [];
      setMsgs((prev) => {
        const merged = mergeMessages(prev, list, !!opts?.force);
        return sameMessages(prev, merged) ? prev : merged;
      });
      const lastId = list[list.length - 1]?.id ?? null;
      if (lastId && lastId !== lastReadId.current) {
        lastReadId.current = lastId;
        call('chat_read', { roomId: id }).then(() => rooms.reload()).catch(() => {});
      }
    } catch (e: any) { popup(e.message); }
    finally { if (!opts?.quiet) setLoadingMsgs(false); }
  }, []);

  useEffect(() => {
    if (roomId) return;
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') rooms.reload();
    }, 10000);
    return () => clearInterval(t);
  }, [roomId]);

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
      .catch(() => { /* polling zaxira */ });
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

  /* ---------- scroll ---------- */
  const prevCount = useRef(0);
  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 160;
    if (msgs.length > prevCount.current && (nearBottom || msgs[msgs.length - 1]?.sender_id === me?.id)) {
      requestAnimationFrame(() => endRef.current?.scrollIntoView({ block: 'end' }));
    }
    prevCount.current = msgs.length;
  }, [msgs, me?.id]);

  /* ---------- xabar yuborish ---------- */
  const send = useCallback(async (payload: Record<string, unknown> = {}, plain?: string) => {
    if (!roomId || sending) return;
    const body = plain !== undefined ? plain : (payload.body !== undefined ? String(payload.body) : text);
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
  }, [roomId, sending, text, reply, loadMessages]);

  const removeMsg = useCallback(async (m: any) => {
    try {
      await call('chat_delete', { messageId: m.id });
      setMsgs((prev) => prev.filter((x) => x.id !== m.id));
      haptic();
    } catch (e: any) { notifyHaptic('error'); popup(e.message); }
  }, []);

  const doReply = useCallback((m: any) => { setReply(m); haptic('light'); }, []);
  const zoom = useCallback((url: string) => setLightbox(url), []);

  const pickFile = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    if (f.size > 20 * 1024 * 1024) { popup('Fayl 20MB dan oshmasligi kerak'); return; }
    setSheet(false);
    const b64 = await fileToBase64(f);
    const kind = f.type.startsWith('image/') ? 'image' : f.type.startsWith('audio/') ? 'voice'
      : f.type.startsWith('video/') ? 'video' : 'file';
    await send({ body: f.name, kind, fileBase64: b64, mime: f.type });
    e.target.value = '';
  }, [send]);

  /* ---------- ovoz / dumaloq video yozish ---------- */
  function pickMime(kind: 'voice' | 'video') {
    const list = kind === 'voice'
      ? ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg']
      : ['video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'];
    for (const c of list) {
      try { if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(c)) return c; } catch { /* ignore */ }
    }
    return undefined;
  }

  async function startRec(kind: 'voice' | 'round') {
    if (typeof MediaRecorder === 'undefined') {
      popup('Bu qurilma yozishni qo`llamaydi — 📎 orqali fayl yuboring');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia(
        kind === 'voice'
          ? { audio: { echoCancellation: true, noiseSuppression: true } }
          : { audio: true, video: { facingMode: 'user', width: 480, height: 480 } },
      );
      recStream.current = stream;
      if (kind === 'round' && previewRef.current) previewRef.current.srcObject = stream;
      chunks.current = [];
      const mime = pickMime(kind === 'voice' ? 'voice' : 'video');
      const rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      const realMime = rec.mimeType || mime || (kind === 'voice' ? 'audio/webm' : 'video/webm');
      rec.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        recStream.current = null;
        clearInterval(timerRef.current);
        try { audioCtxRef.current?.close(); } catch { /* ignore */ }
        audioCtxRef.current = null;
        const blob = new Blob(chunks.current, { type: realMime.split(';')[0] });
        setRecording(null); setRecSecs(0); setLevels(Array(22).fill(4));
        if (blob.size < 800) { popup('Yozuv juda qisqa'); return; }
        const b64 = await fileToBase64(blob);
        await send({
          body: kind === 'voice' ? 'Ovozli xabar' : 'Video xabar',
          kind: kind === 'voice' ? 'voice' : 'video',
          fileBase64: b64, mime: blob.type,
        }, kind === 'voice' ? 'Ovozli xabar' : 'Video xabar');
      };
      rec.start();
      recRef.current = rec;
      setRecording(kind); setRecSecs(0); setSheet(false);

      // jonli to'lqin (faqat ovozda) — 10 fps, yengil
      if (kind === 'voice') {
        try {
          const ctx = new AudioContext();
          audioCtxRef.current = ctx;
          const src = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 128;
          src.connect(analyser);
          const buf = new Uint8Array(analyser.frequencyBinCount);
          const waveTimer = setInterval(() => {
            analyser.getByteFrequencyData(buf);
            const step = Math.floor(buf.length / 22) || 1;
            const next: number[] = [];
            for (let i = 0; i < 22; i++) next.push(4 + Math.round((buf[i * step] / 255) * 20));
            setLevels(next);
          }, 100);
          const stop = () => clearInterval(waveTimer);
          rec.addEventListener('stop', stop, { once: true });
        } catch { /* vizualizatsiya bo'lmasa ham yozuv ishlaydi */ }
      }

      timerRef.current = setInterval(() => setRecSecs((s) => { if (s + 1 >= 120) recRef.current?.stop(); return s + 1; }), 1000);
      haptic('medium');
    } catch {
      notifyHaptic('error');
      popup('Mikrofon/kamera ruxsati kerak. Telegram sozlamalarida ruxsatni yoqing yoki 📎 orqali audio/video fayl yuboring');
      setRecording(null);
    }
  }

  function cancelRec() {
    if (recRef.current && recRef.current.state !== 'inactive') {
      recRef.current.onstop = null as any;
      recRef.current.stop();
    }
    recStream.current?.getTracks().forEach((t) => t.stop());
    recStream.current = null;
    clearInterval(timerRef.current);
    try { audioCtxRef.current?.close(); } catch { /* ignore */ }
    audioCtxRef.current = null;
    chunks.current = [];
    setRecording(null); setRecSecs(0); setLevels(Array(22).fill(4));
    haptic('light');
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
  const peerVideo = roomCall.video || roomCall.peers.some((p) => p.stream?.getVideoTracks().length);

  /* ================= 1) chatlar ro'yxati ================= */
  if (!roomId) {
    return (
      <div className="pb-2 overflow-y-auto no-scrollbar">
        <div className="flex items-center justify-between px-1 pb-2">
          <h1 className="text-[22px] font-semibold">Chatlar</h1>
          {role !== 'student' && <button onClick={openPicker} className="btn-ghost px-3 text-[13px]">＋ Yangi</button>}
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
                    <span className="flex-none min-w-[20px] h-[20px] px-1.5 rounded-full bg-tg-btn text-tg-btnText text-[11px] font-semibold grid place-items-center">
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

  /* ================= 2) chat oynasi ================= */
  const groups: { day: string; label: string; items: any[] }[] = [];
  msgs.forEach((m) => {
    const d = dayOf(m.created_at);
    const last = groups[groups.length - 1];
    if (last && last.day === d) last.items.push(m);
    else groups.push({ day: d, label: dayLabel(m.created_at), items: [m] });
  });

  const inCall = roomCall.status === 'live';

  return (
    <div className="flex flex-col flex-1 min-h-0 chat-bg -mx-3 px-3">
      {/* --- guruh qo'ng'irog'i --- */}
      {inCall && (
        <div className="fixed inset-0 z-50 bg-[#0b1219] flex flex-col items-center justify-between p-4 pt-8 pb-8">
          <div className="text-center">
            <p className="text-white/90 text-[17px] font-semibold">{activeRoom?.title}</p>
            <p className="text-white/50 text-[12.5px] mt-0.5">
              {roomCall.peers.length + 1} ishtirokchi · {roomCall.video ? 'video' : 'ovozli'} qo'ng'iroq
            </p>
          </div>

          <div className="call-grid">
            <CallTile peer={{ name: me?.first_name ?? 'Siz', stream: roomCall.localStream.current ?? undefined }} local video={roomCall.video} />
            {roomCall.peers.map((p) => (
              <CallTile key={p.id} peer={p} video={!!p.stream?.getVideoTracks().length} />
            ))}
          </div>

          {roomCall.peers.length === 0 && (
            <p className="text-white/50 text-[12.5px] text-center">
              Guruhdoshlar kirishini kutmoqda… ular chatdagi 📞 tugma orqali qo'shiladi
            </p>
          )}

          <div className="flex items-center gap-4">
            <button onClick={roomCall.toggleMute} className={`call-btn ${roomCall.muted ? 'off' : ''}`} aria-label="mikrofon">
              {roomCall.muted ? '🔇' : '🎙'}
            </button>
            <button onClick={roomCall.toggleCam} className={`call-btn ${roomCall.video ? '' : 'off'}`} aria-label="kamera">🎥</button>
            <button onClick={roomCall.leave} className="call-btn end" aria-label="tugatish">📴</button>
          </div>
        </div>
      )}

      {/* --- sarlavha --- */}
      <div className="flex items-center gap-2 pb-1">
        <button onClick={() => { setRoomId(null); setMsgs([]); rooms.reload(); haptic('light'); }} className="text-tg-accent text-[22px] leading-none px-1">‹</button>
        <div className="min-w-0 flex-1">
          <p className="text-[16px] font-semibold truncate leading-tight">{activeRoom?.title ?? 'Chat'}</p>
          <p className="text-[12px] text-tg-hint leading-tight">
            {inCall ? `qo'ng'iroqda · ${roomCall.peers.length + 1}` : `${msgs.length} xabar`}
          </p>
        </div>
        <button onClick={() => (inCall ? roomCall.leave() : roomCall.join(false))}
          className={`w-9 h-9 rounded-full grid place-items-center ${inCall ? 'bg-ok text-tg-btnText' : 'bg-tg-surface'}`} aria-label="ovozli qo'ng'iroq">
          <Svg d={ICONS.mic} size={18} />
        </button>
        <button onClick={() => (inCall ? roomCall.toggleCam() : roomCall.join(true))}
          className={`w-9 h-9 rounded-full grid place-items-center ${inCall && roomCall.video ? 'bg-ok text-tg-btnText' : 'bg-tg-surface'}`} aria-label="video qo'ng'iroq">
          <Svg d={ICONS.camera} size={18} />
        </button>
      </div>

      {/* --- kimdir qo'ng'iroqqa kirdi --- */}
      {!inCall && incoming && (
        <button onClick={() => { roomCall.join(false); setIncoming(null); }}
          className="flex items-center gap-2 bg-tg-sec rounded-xl px-3 py-2 mb-1 text-left">
          <span className="w-8 h-8 rounded-full bg-ok/20 text-ok grid place-items-center">📞</span>
          <span className="flex-1 text-[13px]">
            <b>{incoming.name}</b> qo'ng'iroqqa kirdi — qo'shilasizmi?
          </span>
          <span className="text-[12px] text-tg-accent">Qo'shilish</span>
        </button>
      )}

      {/* --- xabarlar --- */}
      <div ref={listRef} className="flex-1 min-h-0 overflow-y-auto no-scrollbar flex flex-col gap-1.5 px-0.5 pb-2">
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
            {g.items.map((m) => (
              <MessageRow
                key={m.id}
                m={m}
                mine={m.sender_id === me?.id}
                playing={playingId === m.id}
                progress={playingId === m.id ? progress : 0}
                canDelete={m.sender_id === me?.id || role !== 'student'}
                onReply={doReply}
                onDelete={removeMsg}
                onPlay={toggleVoice}
                onSeek={seekVoice}
                onZoom={zoom}
              />
            ))}
          </div>
        ))}
        <div ref={endRef} />
      </div>

      {/* --- javob --- */}
      {reply && (
        <div className="flex items-center gap-2 text-[12.5px] text-tg-hint px-1 py-1">
          <span className="flex-1 truncate">↩ {preview(reply) || 'xabar'}</span>
          <button onClick={() => setReply(null)}>✕</button>
        </div>
      )}

      {/* --- yozish paneli --- */}
      {recording ? (
        <div className="rec-bar mb-1.5">
          <span className="rec-dot" />
          <span className="text-[13px] tabular">{fmtSecs(recSecs)}</span>
          {recording === 'round' ? (
            <video ref={previewRef} muted autoPlay playsInline className="w-10 h-10 rounded-full object-cover" />
          ) : (
            <div className="rec-wave">
              {levels.map((h, i) => <span key={i} style={{ height: h }} />)}
            </div>
          )}
          <button onClick={cancelRec} className="text-bad text-[18px] px-1" aria-label="bekor">✕</button>
          <button onClick={() => recRef.current?.stop()} className="w-9 h-9 rounded-full grid place-items-center bg-tg-btn text-tg-btnText" aria-label="yuborish">
            <Svg d={ICONS.send} size={17} />
          </button>
        </div>
      ) : (
        <div className="flex items-end gap-1.5 py-1.5">
          <button onClick={() => { setSheet(true); haptic('light'); }}
            className="w-9 h-9 rounded-full grid place-items-center bg-tg-surface" aria-label="biriktirish">
            <Svg d={ICONS.attach} size={19} />
          </button>
          <div className="flex-1 flex items-end bg-tg-surface rounded-[18px] px-1 py-0.5">
            <textarea
              rows={1}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}
              placeholder={sending ? 'Yuborilmoqda…' : 'Xabar yozing…'}
              disabled={sending}
              className="flex-1 bg-transparent resize-none max-h-24 px-2 py-2 text-[15px] leading-tight"
              style={{ height: Math.min(96, 24 + text.split('\n').length * 20) }}
            />
          </div>
          {text.trim() || sending ? (
            <button onClick={() => send()} disabled={sending}
              className="w-10 h-10 rounded-full grid place-items-center bg-tg-btn text-tg-btnText disabled:opacity-50" aria-label="yuborish">
              {sending
                ? <span className="w-4 h-4 rounded-full border-2 border-white/60 border-t-transparent animate-spin" />
                : <Svg d={ICONS.send} size={19} />}
            </button>
          ) : (
            <button onClick={() => startRec('voice')} className="w-10 h-10 rounded-full grid place-items-center bg-tg-surface" aria-label="ovoz yozish">
              <Svg d={ICONS.mic} size={20} />
            </button>
          )}
        </div>
      )}

      {/* --- biriktirish paneli (Telegram uslubi) --- */}
      {sheet && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setSheet(false)} />
          <div className="sheet z-40">
            <div className="grid grid-cols-4 gap-2">
              <button className="sheet-item" onClick={() => fileRef.current?.click()}>
                <Svg d={ICONS.image} /><span>Rasm</span>
              </button>
              <button className="sheet-item" onClick={() => { setSheet(false); startRec('round'); }}>
                <Svg d={ICONS.camera} /><span>Video xabar</span>
              </button>
              <button className="sheet-item" onClick={() => { setSheet(false); startRec('voice'); }}>
                <Svg d={ICONS.mic} /><span>Ovozli</span>
              </button>
              <button className="sheet-item" onClick={() => fileRef.current?.click()}>
                <Svg d={ICONS.doc} /><span>Fayl</span>
              </button>
            </div>
            <p className="text-center text-[11px] text-tg-hint mt-2">
              Ovoz/video xabar yozib yuboriladi — Telegram'dagi kabi
            </p>
          </div>
        </>
      )}
      <input ref={fileRef} type="file" accept="image/*,video/*,audio/*,.pdf,.doc,.docx" hidden onChange={pickFile} />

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
