import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
/** go'zal reaksiyalar */
const REACTIONS = ['👍', '❤️', '🔥', '👏', '😍', '🤲', '✅', '😂'];

import { call, timeAgo, fileToBase64, getSupabase , avatarUrl } from '../lib/api';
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

const dedupe = (arr: any[]) => arr.filter((m, i) => arr.findIndex((x) => x.id === m.id) === i);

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
  back: 'M15 19 8 12l7-7',
  plus: 'M12 5v14M5 12h14',
  phone: 'M6.5 3.5 9 8l-1.5 2c.9 1.9 2.6 3.6 4.5 4.5L14 13l4.5 2.5-1 3.2c-5-0.3-11-6.3-11.3-11.3z',
  close: 'M6 6l12 12M18 6 6 18',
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
  seen?: boolean;
  transcript?: string;
  trBusy?: boolean;
  onReply: (m: any) => void;
  onDelete: (m: any) => void;
  onPlay: (m: any) => void;
  onSeek: (m: any, pct: number) => void;
  onZoom: (url: string) => void;
  onTranscribe?: (m: any) => void;
  reacts?: { emoji: string; count: number; mine: boolean }[];
  onLong?: (m: any) => void;
  onReact?: (m: any, emoji: string) => void;
};

const MessageRow = memo(function MessageRow({
  m, mine, playing, progress, seen, transcript, trBusy,
  onReply, onDelete, onPlay, onSeek, onZoom, onTranscribe, reacts, onLong, onReact,
}: RowProps) {
  const kind = m.kind;
  const isNote = kind === 'video' && (m.body ?? '').toLowerCase().includes('video xabar');
  const holdRef = useRef<any>(null);
  const startHold = () => {
    clearTimeout(holdRef.current);
    holdRef.current = setTimeout(() => { onLong?.(m); }, 420);
  };
  const endHold = () => clearTimeout(holdRef.current);
  return (
    <div className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
      <div
        className={`bubble ${mine ? 'bubble-out' : 'bubble-in'}`}
        onClick={() => { endHold(); onLong?.(m); }}
        onDoubleClick={() => onReply(m)}
        onTouchStart={startHold}
        onTouchEnd={endHold}
        onTouchMove={endHold}
        onContextMenu={(e) => { e.preventDefault(); onLong?.(m); }}
      >
        {!mine && (
          <p className="bubble-author">
            <span className="bubble-author-n">
              {[m.profiles?.first_name, m.profiles?.last_name].filter(Boolean).join(' ')
                || m.profiles?.username || 'A’zo'}
            </span>
            {m.profiles?.role === 'admin' && <span className="author-tag">admin</span>}
            {m.profiles?.role === 'teacher' && <span className="author-tag">ustoz</span>}
            {String(m.profiles?.username ?? '') === 'ai_ustoz' && <span className="author-tag ai">🤖 agent</span>}
          </p>
        )}
        {m.reply?.body && (
          <div className="text-[12.5px] opacity-70 border-l-2 border-current pl-2 mb-1">
            {m.reply.kind === 'voice' ? '🎙 Ovozli xabar' : m.reply.body}
          </div>
        )}

        {kind === 'text' && <p className="whitespace-pre-wrap break-words">{m.body}</p>}

        {kind === 'image' && (m.file_url
          ? <img src={m.file_url} alt="" loading="lazy" decoding="async" onClick={(e) => { e.stopPropagation(); onZoom(m.file_url); }}
              className="rounded-lg max-h-64 w-auto cursor-pointer" />
          : <span className="text-[12.5px] opacity-60">🖼 yuklanmoqda…</span>)}

        {kind === 'voice' && (m.file_url
          ? <span onClick={(e) => e.stopPropagation()}><VoiceBubble id={m.id} url={m.file_url} playing={playing} progress={progress} onPlay={onPlay} onSeek={onSeek} /></span>
          : <span className="text-[12.5px] opacity-60">🎙 yuklanmoqda…</span>)}

        {kind === 'video' && (m.file_url
          ? (isNote
              ? <RoundVideo url={m.file_url} />
              : <video onClick={(e) => e.stopPropagation()} src={m.file_url} controls playsInline preload="metadata" className="rounded-lg max-h-60" />)
          : <span className="text-[12.5px] opacity-60">🎬 yuklanmoqda…</span>)}

        {kind === 'file' && (m.file_url
          ? <a href={m.file_url} target="_blank" rel="noreferrer" className="underline">📎 {m.body}</a>
          : <span className="text-[12.5px] opacity-60">📎 {m.body}</span>)}

        {!!reacts?.length && (
          <div className={`flex flex-wrap gap-1 mt-1 ${mine ? 'justify-end' : ''}`}>
            {reacts.map((r) => (
              <button key={r.emoji} onClick={() => onReact?.(m, r.emoji)}
                className={`react-chip ${r.mine ? 'on' : ''}`}>
                {r.emoji}<span className="react-n">{r.count}</span>
              </button>
            ))}
          </div>
        )}

        {kind === 'voice' && m.file_url && (
          transcript ? (
            <p className="voice-text">{transcript}</p>
          ) : (
            <button onClick={() => onTranscribe?.(m)} disabled={trBusy} className="voice-tr">
              {trBusy ? 'Matnga o‘girilmoqda…' : '📝 Matnga o‘girish'}
            </button>
          )
        )}

        <span className="bubble-time">
          {m.edited_at ? <span className="edited">tahrirlangan · </span> : null}
          {timeOf(m.created_at)}
          {mine && <span className={`tick ${seen ? 'on' : ''}`}>{seen ? '✓✓' : '✓'}</span>}
        </span>
        <span className="clear-both" />
      </div>
    </div>
  );
});

/* ==================== guruh ovozli/video chati (Telegram uslubi) ==================== */
/* Mesh WebRTC: har bir ishtirokchi qolganlariga to'g'ridan-to'g'ri ulanadi.
   Audio uchun ~10 kishigacha qulay. TURN serverlari mobil operator NAT'ini
   (CGNAT) chetlab o'tish uchun qo'shilgan. */
type CallPeer = { id: string; name: string; stream?: MediaStream; speaking?: boolean; muted?: boolean };

const ICE_SERVERS: RTCIceServer[] = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
  { urls: ['stun:stun.cloudflare.com:3478'] },
  {
    urls: [
      'turn:openrelay.metered.ca:80',
      'turn:openrelay.metered.ca:443',
      'turn:openrelay.metered.ca:443?transport=tcp',
    ],
    username: 'openrelayproject',
    credential: 'openrelayproject',
  },
];
const MAX_PEERS = 10;

const hueOf = (s: string) => {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) & 0xffff;
  return h % 360;
};
const initials = (n?: string) => (n || '?').trim()[0]?.toUpperCase() ?? '?';

/**
 * Ishtirokchi plitasi. Masofadagi ovoz alohida ko'rinmas <video> "sink" orqali
 * ijro etiladi (useGroupCall ichida), shu sabab plita ichidagi video mute.
 */
function MediaTile({ peer, local, video }: { peer: CallPeer; local?: boolean; video?: boolean }) {
  const vRef = useRef<HTMLVideoElement>(null);
  const vt = peer.stream?.getVideoTracks?.() ?? [];
  const hasVideo = !!video && vt.length > 0 && vt[0].enabled !== false;

  useEffect(() => {
    const v = vRef.current;
    if (!v || !peer.stream) return;
    if (v.srcObject !== peer.stream) v.srcObject = peer.stream;
    v.play?.().catch(() => {});
  }, [peer.stream, hasVideo]);

  return (
    <div className={`vc-tile ${hasVideo ? 'vid' : ''} ${peer.speaking ? 'speaking' : ''}`}>
      {hasVideo ? (
        // ovoz WebAudio orqali ijro etiladi — elementni mute qilamiz (aks sado bo'lmasin)
        <video ref={vRef} autoPlay playsInline muted className="vc-video" />
      ) : (
        <>
          <span className="vc-av-lg" style={{ background: `hsl(${hueOf(peer.name)} 42% 38%)` }}>
            {initials(peer.name)}
            {peer.muted && <span className="vc-mute">🔇</span>}
          </span>
        </>
      )}
      <span className="vc-name">{peer.name}{local ? ' (siz)' : ''}</span>
    </div>
  );
}

/** o'ng chetdagi ustun — barcha a'zolar avatar bilan (Telegram'dagidek) */
function MiniAvatar({ peer, local }: { peer: CallPeer; local?: boolean }) {
  return (
    <div className={`vc-mini ${peer.speaking ? 'speaking' : ''}`}>
      <span className="vc-mini-av" style={{ background: `hsl(${hueOf(peer.name)} 42% 38%)` }}>
        {initials(peer.name)}
        {peer.muted && <span className="vc-mini-mute">🔇</span>}
      </span>
      <span className="vc-mini-nm">{local ? 'Siz' : peer.name.split(' ')[0]}</span>
    </div>
  );
}

function CallScreen(props: {
  title: string;
  me: any;
  local: MediaStream | null;
  video: boolean;
  muted: boolean;
  screen: boolean;
  peers: CallPeer[];
  seconds: number;
  recording: boolean;
  recSecs: number;
  onMute: () => void;
  onCam: () => void;
  onScreen: () => void;
  onRec: () => void;
  onLeave: () => void;
  audioOk: boolean;
  needTap: boolean;
  onSpeaker: () => void;
  conn?: { live: number; pending: number; failed: number };
  onRejoin?: () => void;
}) {
  const { title, me, local, video, muted, screen, peers, seconds, recording, recSecs, audioOk, needTap } = props;
  const self: CallPeer = { id: 'me', name: me?.first_name ?? 'Siz', stream: local ?? undefined, muted };
  const all = [self, ...peers];
  const videoPeers = peers.filter((p) => (p.stream?.getVideoTracks?.() ?? []).length > 0 && p.stream!.getVideoTracks()[0].enabled !== false);
  const speaker = peers.find((p) => p.speaking) ?? peers[0] ?? null;
  const hero = speaker ?? self;

  return (
    <div className="vc-screen">
      <div className="vc-top">
        <p className="vc-title">{title}</p>
        <p className="vc-sub">
          {all.length} ishtirokchi · {fmtSecs(seconds)} · {screen ? 'ekran' : video ? 'video' : 'ovozli'}
        </p>
        {recording && <p className="vc-rec"><span className="vc-rec-dot" /> Yozib olinmoqda · {fmtSecs(recSecs)}</p>}
      </div>

      <div className="vc-body">
        <div className="vc-main">
          {videoPeers.length === 0 && !video ? (
            <div className="vc-hero">
              <span className="vc-av-hero" style={{ background: `hsl(${hueOf(hero.name)} 42% 38%)` }}>
                {initials(hero.name)}
              </span>
              <span className="vc-hero-nm">{hero.id === 'me' ? 'Siz' : hero.name}</span>
              <span className="vc-hero-sub">{recording ? 'yozib olinmoqda' : 'ovozli chat'}</span>
            </div>
          ) : (
            <div className="vc-tiles">
              {video && <MediaTile peer={self} local video />}
              {videoPeers.map((p) => <MediaTile key={p.id} peer={p} video />)}
            </div>
          )}
        </div>

        <div className="vc-rail">
          {all.map((p) => <MiniAvatar key={p.id} peer={p} local={p.id === 'me'} />)}
        </div>
      </div>

      {peers.length === 0 && (
        <p className="vc-hint">Guruhdoshlar chatdagi 📞 tugma orqali qo'shiladi</p>
      )}

      {(needTap || !audioOk) && peers.length > 0 && (
        <button onClick={props.onSpeaker} className="vc-sound">🔊 Ovozni yoqish (sinov "tut")</button>
      )}

      {peers.length > 0 && (
        <div className="vc-diag">
          <span className={props.conn?.live ? 'vc-ok' : 'vc-warn'}>● {props.conn?.live ?? 0} ulangan</span>
          {!!props.conn?.pending && <span className="vc-warn">· {props.conn.pending} kutilmoqda</span>}
          {!!props.conn?.failed && <span className="vc-bad">· {props.conn.failed} uzildi</span>}
          {!props.conn?.live && <button onClick={props.onRejoin} className="vc-rejoin">Qayta ulanish</button>}
        </div>
      )}

      <div className="vc-bar">
        <button onClick={props.onMute} className={`vc-btn ${muted ? 'off' : ''}`} aria-label="mikrofon">{muted ? '🔇' : '🎙'}</button>
        <button onClick={props.onCam} className={`vc-btn ${video ? '' : 'off'}`} aria-label="kamera">🎥</button>
        <button onClick={props.onScreen} className={`vc-btn ${screen ? 'on' : ''}`} aria-label="ekran">🖥</button>
        <button onClick={props.onRec} className={`vc-btn ${recording ? 'rec' : ''}`} aria-label="yozish">⏺</button>
        <button onClick={props.onLeave} className="vc-btn end" aria-label="chiqish">📴</button>
      </div>
    </div>
  );
}

/** guruh qo'ng'irog'i: kanal `call:<roomId>`, event `sig` */
function useGroupCall(roomId: string | null, me: any, onJoinSeen: (p: any) => void) {
  const [status, setStatus] = useState<'idle' | 'live'>('idle');
  const [video, setVideo] = useState(false);
  const [muted, setMuted] = useState(false);
  const [screen, setScreen] = useState(false);
  const [conn, setConn] = useState({ live: 0, pending: 0, failed: 0 });
  const [local, setLocal] = useState<MediaStream | null>(null);
  const [peers, setPeers] = useState<CallPeer[]>([]);
  const [seconds, setSeconds] = useState(0);
  const [others, setOthers] = useState<Record<string, { name: string; video: boolean; at: number }>>({});
  const [recording, setRecording] = useState(false);
  const [recSecs, setRecSecs] = useState(0);
  const [audioOk, setAudioOk] = useState(false);

  const pcs = useRef(new Map<string, RTCPeerConnection>());
  const info = useRef(new Map<string, CallPeer>());
  const localStream = useRef<MediaStream | null>(null);
  const screenStream = useRef<MediaStream | null>(null);
  const live = useRef(false);
  const videoOn = useRef(false);
  const meRef = useRef<any>(null);
  meRef.current = me;
  const joinSeen = useRef(onJoinSeen);
  joinSeen.current = onJoinSeen;

  /* yozib olish uchun */
  const recRef = useRef<MediaRecorder | null>(null);
  const recChunks = useRef<Blob[]>([]);
  const recId = useRef<string | null>(null);   // bo'lakma-bo'lak yuklash uchun
  const recIdx = useRef(0);
  const recFailed = useRef(false);
  const recUploads = useRef<Promise<unknown>[]>([]);
  const recMix = useRef<MediaStreamAudioDestinationNode | null>(null);
  const recTimer = useRef<any>(null);

  const api = useRef<{
    join: (v: boolean) => void; leave: () => void; mute: () => void; cam: () => void;
    share: () => void; recStart: () => void;
    recStop: () => Promise<{ path: string | null; blob: Blob | null }>;
  }>({
    join: () => {}, leave: () => {}, mute: () => {}, cam: () => {}, share: () => {},
    recStart: () => {}, recStop: async () => ({ path: null, blob: null }),
  });

  /* ---- ovoz faolligi (kim gapiryapti) ---- */
  const speakingRef = useRef<Set<string>>(new Set());
  const analysers = useRef(new Map<string, AnalyserNode>());
  const songs = useRef(new Map<string, MediaStreamAudioSourceNode>()); // masofadagi ovoz manbalari (zaxira)
  const sinks = useRef(new Map<string, HTMLVideoElement>()); // ko'rinmas <video> ijro elementlari (asosiy yo'l)
  const audioCtx = useRef<AudioContext | null>(null);
  const [needTap, setNeedTap] = useState(false);
  const watchRef = useRef<any>(null);

  const publish = () => {
    const sp = speakingRef.current;
    setPeers([...info.current.values()].map((p) => ({ ...p, speaking: sp.has(p.id) })));
  };

  const getCtx = (): AudioContext | null => {
    try {
      const Ctx: any = (window as any).AudioContext || (window as any).webkitAudioContext;
      if (!Ctx) return null;
      if (!audioCtx.current) audioCtx.current = new Ctx();
      if (audioCtx.current!.state === 'suspended') audioCtx.current!.resume().catch(() => {});
      return audioCtx.current;
    } catch { return null; }
  };

  const dropSink = (id: string) => {
    const el = sinks.current.get(id);
    if (!el) return;
    try { el.pause(); } catch { /* ignore */ }
    el.srcObject = null;
    el.remove();
    sinks.current.delete(id);
  };

  /** zaxira yo'l: WebAudio orqali ijro (media element bloklansa) */
  const weakAudio = (id: string, stream: MediaStream) => {
    const ctx = getCtx();
    if (!ctx || songs.current.has(id) || !stream.getAudioTracks().length) return;
    try {
      const src = ctx.createMediaStreamSource(stream);
      src.connect(ctx.destination);
      songs.current.set(id, src);
      ctx.resume().catch(() => {});
    } catch { /* ignore */ }
  };

  /** asosiy yo'l: ko'rinmas <video playsInline> — Telegram WebView'da ishlaydi */
  const wireSink = (id: string, stream: MediaStream) => {
    if (!stream.getAudioTracks().length) return;
    let el = sinks.current.get(id);
    if (!el) {
      el = document.createElement('video');
      el.playsInline = true;
      el.setAttribute('playsinline', '');
      el.setAttribute('webkit-playsinline', '');
      el.autoplay = true;
      el.setAttribute('data-call-sink', id);
      el.style.cssText = 'position:fixed;left:0;bottom:0;width:2px;height:2px;opacity:0.01;pointer-events:none;z-index:-1';
      document.body.appendChild(el);
      sinks.current.set(id, el);
    }
    if (el.srcObject !== stream) el.srcObject = stream;
    el.muted = false;
    el.volume = 1;
    const tryPlay = (attempt: number) => {
      const p = el!.play();
      if (p && typeof p.then === 'function') {
        p.then(() => { setAudioOk(true); setNeedTap(false); })
          .catch(() => {
            weakAudio(id, stream);
            setNeedTap(true);
            // Telegram/iOS: birinchi bosishgacha bloklanadi — bir necha marta qayta urinamiz
            if (attempt < 6) setTimeout(() => tryPlay(attempt + 1), 700);
          });
      }
    };
    tryPlay(0);
  };

  /** WebView'da ovozni ochish: birinchi tegishda avtomatik yoqiladi */
  useEffect(() => {
    let used = false;
    const unlock = () => {
      if (used) return;
      used = true;
      try { getCtx()?.resume?.(); } catch { /* ignore */ }
      sinks.current.forEach((el) => {
        el.muted = false;
        el.volume = 1;
        el.play().then(() => { setAudioOk(true); setNeedTap(false); }).catch(() => { /* jim */ });
      });
      info.current.forEach((peer) => { if (peer.stream) weakAudio(peer.id, peer.stream); });
    };
    document.addEventListener('pointerdown', unlock, { once: true, capture: true });
    document.addEventListener('touchend', unlock, { once: true, capture: true });
    document.addEventListener('keydown', unlock, { once: true });
    return () => {
      document.removeEventListener('pointerdown', unlock, true);
      document.removeEventListener('touchend', unlock, true);
      document.removeEventListener('keydown', unlock);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Ovozni majburan yoqish — foydalanuvchi bosganda (Telegram WebView talabi) */
  const resumeAudio = () => {
    const ctx = getCtx();
    ctx?.resume().then(() => setAudioOk(true)).catch(() => {});
    sinks.current.forEach((el, id) => {
      el.muted = false;
      el.volume = 1;
      const p = el.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => { const peer = info.current.get(id); if (peer?.stream) weakAudio(id, peer.stream); });
      }
    });
    for (const peer of info.current.values()) if (peer.stream) weakAudio(peer.id, peer.stream);
    // qisqa "tut" — ovoz yo'li ochilganini tekshirish uchun (eshitilsa audio ishlaydi)
    try {
      if (ctx) {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.frequency.value = 740;
        g.gain.value = 0.12;
        o.connect(g);
        g.connect(ctx.destination);
        o.start();
        o.stop(ctx.currentTime + 0.18);
      }
    } catch { /* ignore */ }
    setAudioOk(true);
    setNeedTap(false);
    haptic('light');
  };

  /* masofadagi ovozni ijro etish: har bir ishtirokchi uchun ko'rinmas sink */
  useEffect(() => {
    for (const id of [...sinks.current.keys()]) {
      if (!peers.some((p) => p.id === id)) dropSink(id);
    }
    for (const p of peers) {
      if (p.stream && p.id !== 'me' && p.stream.getAudioTracks().length) wireSink(p.id, p.stream);
    }
  }, [peers]);

  const attachLevel = (id: string, stream: MediaStream) => {
    try {
      const ctx = getCtx();
      if (!ctx || !stream.getAudioTracks().length) return;
      const an = ctx.createAnalyser();
      an.fftSize = 256;
      ctx.createMediaStreamSource(stream).connect(an);
      analysers.current.set(id, an);
    } catch { /* faollik ko'rsatkichi ixtiyoriy */ }
  };

  const startWatch = () => {
    if (watchRef.current) return;
    watchRef.current = setInterval(() => {
      const now = new Set<string>();
      analysers.current.forEach((an, id) => {
        const buf = new Uint8Array(an.frequencyBinCount);
        an.getByteTimeDomainData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i++) { const v = (buf[i] - 128) / 128; sum += v * v; }
        if (Math.sqrt(sum / buf.length) > 0.018) now.add(id);
      });
      const prev = speakingRef.current;
      if (now.size !== prev.size || [...now].some((x) => !prev.has(x))) {
        speakingRef.current = now;
        publish();
      }
    }, 400);
  };

  useEffect(() => {
    if (!roomId) return;
    let disposed = false;
    let channel: any = null;
    let tick: any = null;
    let stateTimer: any = null;
    let pruned: any = null;
    let sbRef: any = null;

    const post = (payload: any) => {
      try {
        channel?.send({
          type: 'broadcast', event: 'sig',
          payload: { ...payload, from: meRef.current?.id, name: meRef.current?.first_name },
        });
      } catch { /* kanal hali tayyor emas */ }
    };

    const tune = (pc: RTCPeerConnection) => {
      pc.getSenders().forEach(async (s) => {
        if (!s.track) return;
        try {
          const p = s.getParameters();
          if (!p.encodings?.length) p.encodings = [{}];
          p.encodings[0].maxBitrate = s.track.kind === 'audio' ? 32000 : 200000;
          await s.setParameters(p);
        } catch { /* ba'zi brauzerlarda yo'q */ }
      });
    };

    const videoSenderOf = (pc: RTCPeerConnection) =>
      pc.getSenders().find((s) => s.track?.kind === 'video') ??
      pc.getTransceivers().find((t) => (t as any).receiver?.track?.kind === 'video' || (t.sender?.track?.kind === 'video'))?.sender ??
      null;

    const closePeer = (id: string) => {
      const pc = pcs.current.get(id);
      if (pc) { try { pc.close(); } catch { /* ignore */ } pcs.current.delete(id); }
      analysers.current.delete(id);
      speakingRef.current.delete(id);
      dropSink(id);
      if (info.current.delete(id)) publish();
    };

    const pcFor = (id: string, name?: string) => {
      const old = pcs.current.get(id);
      if (old) return old;
      const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS, iceCandidatePoolSize: 2 });
      const ls = localStream.current;
      if (ls) {
        ls.getAudioTracks().forEach((t) => pc.addTrack(t, ls));
        const vt = ls.getVideoTracks()[0];
        if (vt) pc.addTrack(vt, ls);
        else pc.addTransceiver('video', { direction: 'sendrecv' }); // kamera keyin yoqiladi
      }
      pc.onicecandidate = (e) => { if (e.candidate) post({ type: 'ice', to: id, candidate: e.candidate }); };
      pc.ontrack = (e) => {
        const known = info.current.get(id);
        const stream = known?.stream ?? e.streams[0] ?? new MediaStream();
        if (!stream.getTracks().includes(e.track)) stream.addTrack(e.track);
        info.current.set(id, { id, name: known?.name ?? name ?? 'Ishtirokchi', stream });
        attachLevel(id, stream);
        startWatch();
        publish();
      };
      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed') { closePeer(id); return; }
        if (pc.connectionState === 'connected') {
          const peer = info.current.get(id);
          if (peer?.stream) wireSink(id, peer.stream);
        }
        let live = 0, pending = 0, failed = 0;
        pcs.current.forEach((p) => {
          if (p.connectionState === 'connected') live += 1;
          else if (p.connectionState === 'failed' || p.connectionState === 'disconnected') failed += 1;
          else pending += 1;
        });
        setConn({ live, pending, failed });
      };
      // kamera/ekran keyin qo'shilsa — qayta kelishuv (renegotiation)
      pc.onnegotiationneeded = async () => {
        if (!pc.currentRemoteDescription || pc.signalingState !== 'stable') return;
        try {
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          tune(pc);
          post({ type: 'offer', to: id, sdp: offer, video: videoOn.current });
        } catch { /* ignore */ }
      };
      pcs.current.set(id, pc);
      if (!info.current.has(id)) {
        info.current.set(id, { id, name: name ?? 'Ishtirokchi', stream: new MediaStream() });
        publish();
      }
      return pc;
    };

    const offerTo = async (id: string) => {
      const pc = pcFor(id);
      if (pc.signalingState !== 'stable') return;
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      tune(pc);
      post({ type: 'offer', to: id, sdp: offer, video: videoOn.current });
    };

    const handle = async (p: any) => {
      if (!p || !p.from || p.from === meRef.current?.id) return;
      if (p.to && p.to !== meRef.current?.id) return;
      try {
        if (p.type === 'state') {
          setOthers((prev) => ({ ...prev, [p.from]: { name: p.name ?? 'Ishtirokchi', video: !!p.video, at: Date.now() } }));
          return;
        }
        if (p.type === 'join' || p.type === 'here') {
          if (!live.current) { joinSeen.current(p); return; }
          if (!info.current.has(p.from)) {
            info.current.set(p.from, { id: p.from, name: p.name ?? 'Ishtirokchi', stream: new MediaStream() });
            publish();
          }
          if (p.type === 'join') post({ type: 'here', to: p.from, video: videoOn.current });
          if (!pcs.current.has(p.from) && (meRef.current?.id ?? '') > p.from && pcs.current.size < MAX_PEERS) await offerTo(p.from);
          return;
        }
        if (p.type === 'offer') {
          if (!live.current || pcs.current.size >= MAX_PEERS) return;
          const pc = pcFor(p.from, p.name);
          if (pc.signalingState !== 'stable') return; // band — keyingi urinish
          await pc.setRemoteDescription(new RTCSessionDescription(p.sdp));
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          tune(pc);
          post({ type: 'answer', to: p.from, sdp: answer });
          return;
        }
        if (p.type === 'answer') {
          const pc = pcs.current.get(p.from);
          if (pc && pc.signalingState === 'have-local-offer') await pc.setRemoteDescription(new RTCSessionDescription(p.sdp));
          return;
        }
        if (p.type === 'ice') {
          const pc = pcs.current.get(p.from);
          if (pc && p.candidate) { try { await pc.addIceCandidate(new RTCIceCandidate(p.candidate)); } catch { /* ignore */ } }
          return;
        }
        if (p.type === 'leave' || p.type === 'end') closePeer(p.from);
      } catch { /* signalizatsiya xatosi boshqalarga ta'sir qilmaydi */ }
    };

    const refreshLocal = () => {
      const ls = localStream.current;
      if (ls) setLocal(new MediaStream(ls.getTracks()));
    };

    /* videoni almashtirish (kamera <-> ekran) */
    const setVideoTrack = async (track: MediaStreamTrack | null) => {
      for (const [, pc] of pcs.current) {
        const sender = videoSenderOf(pc);
        try {
          if (sender) await sender.replaceTrack(track);
          else if (track && localStream.current) pc.addTrack(track, localStream.current);
        } catch { /* ignore */ }
      }
    };

    const stopScreen = async (revertCam = true) => {
      const ss = screenStream.current;
      screenStream.current = null;
      setScreen(false);
      ss?.getTracks().forEach((t) => t.stop());
      const cam = localStream.current?.getVideoTracks()[0];
      await setVideoTrack(revertCam && cam && cam.enabled ? cam : null);
      refreshLocal();
    };

    api.current = {
      join: (withVideo: boolean) => {
        if (live.current) return;
        navigator.mediaDevices
          .getUserMedia({
            audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
            video: withVideo ? { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } } : false,
          })
          .then((stream) => {
            if (disposed) { stream.getTracks().forEach((t) => t.stop()); return; }
            localStream.current = stream;
            live.current = true;
            videoOn.current = withVideo;
            setLocal(stream);
            setStatus('live');
            setVideo(withVideo);
            setMuted(false);
            setSeconds(0);
            attachLevel('me', stream);
            resumeAudio();
            startWatch();
            post({ type: 'join', video: withVideo });
            haptic('medium');
            tick = setInterval(() => setSeconds((s) => s + 1), 1000);
            stateTimer = setInterval(() => post({ type: 'state', video: videoOn.current }), 9000);
            pruned = setInterval(() => {
              const now = Date.now();
              setOthers((prev) => {
                const next: any = {};
                let changed = false;
                for (const [k, v] of Object.entries(prev)) {
                  if (now - (v as any).at < 24000) next[k] = v; else changed = true;
                }
                return changed ? next : prev;
              });
            }, 8000);
          })
          .catch(() => {
            notifyHaptic('error');
            popup('Mikrofon/kamera ruxsati kerak — Telegram sozlamalaridan ruxsat bering');
          });
      },

      leave: () => {
        post({ type: 'leave' });
        pcs.current.forEach((pc) => { try { pc.close(); } catch { /* ignore */ } });
        pcs.current.clear();
        info.current.clear();
        analysers.current.clear();
        speakingRef.current.clear();
        songs.current.forEach((n) => { try { n.disconnect(); } catch { /* ignore */ } });
        songs.current.clear();
        [...sinks.current.keys()].forEach(dropSink);
        localStream.current?.getTracks().forEach((t) => t.stop());
        localStream.current = null;
        screenStream.current?.getTracks().forEach((t) => t.stop());
        screenStream.current = null;
        live.current = false;
        setAudioOk(false);
        videoOn.current = false;
        clearInterval(tick); clearInterval(stateTimer); clearInterval(pruned);
        setLocal(null); setStatus('idle'); setPeers([]); setVideo(false); setMuted(false); setScreen(false); setSeconds(0);
      },

      mute: () => {
        const tracks = localStream.current?.getAudioTracks() ?? [];
        if (!tracks.length) return;
        const nextOn = !tracks[0].enabled;
        tracks.forEach((t) => { t.enabled = nextOn; });
        setMuted(!nextOn);
        post({ type: 'state', video: videoOn.current, muted: !nextOn });
        refreshLocal();
        haptic('light');
      },

      cam: () => {
        const ls = localStream.current;
        if (!ls) return;
        const existing = ls.getVideoTracks()[0];
        if (existing) {
          // yoqish/o'chirish
          existing.enabled = !existing.enabled;
          videoOn.current = existing.enabled;
          setVideo(existing.enabled);
          post({ type: 'state', video: existing.enabled });
          refreshLocal();
          haptic('light');
          return;
        }
        // kamera hali olinmagan — hoziroq yoqamiz (qo'ng'iroq davomida)
        navigator.mediaDevices
          .getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } } })
          .then(async (cam) => {
            const track = cam.getVideoTracks()[0];
            if (!track || !localStream.current) return;
            localStream.current.addTrack(track);
            videoOn.current = true;
            setVideo(true);
            await setVideoTrack(track);
            post({ type: 'state', video: true });
            refreshLocal();
            haptic('medium');
          })
          .catch(() => { notifyHaptic('error'); popup('Kameraga ruxsat bering (Telegram → sozlamalar)'); });
      },

      share: () => {
        const md: any = navigator.mediaDevices;
        if (!md?.getDisplayMedia) {
          popup('Ekran ulashish Telegram ichida ishlamaydi. Ilovani brauzerda oching.');
          return;
        }
        if (screenStream.current) { stopScreen(); haptic('light'); return; }
        md.getDisplayMedia({ video: { frameRate: 15 }, audio: false })
          .then(async (ds: MediaStream) => {
            const track = ds.getVideoTracks()[0];
            if (!track) return;
            screenStream.current = ds;
            setScreen(true);
            track.onended = () => { stopScreen(); };
            await setVideoTrack(track);
            setLocal(new MediaStream([...(localStream.current?.getAudioTracks() ?? []), track]));
            post({ type: 'state', video: true });
            haptic('medium');
          })
          .catch((err: any) => {
            const name = String(err?.name ?? '');
            if (name === 'NotAllowedError') popup('Ekran ulashishga ruxsat berilmadi — qayta urinib ko‘ring');
            else if (name === 'NotSupportedError') popup('Bu qurilma ekran ulashishni qo‘llamaydi');
            else popup('Ekran ulashish bekor qilindi');
          });
      },

      recStart: () => {
        if (recRef.current) return;
        const ctx = getCtx();
        if (!ctx) { popup('Yozib olish bu qurilmada ishlamaydi'); return; }
        try {
          const dest = ctx.createMediaStreamDestination();
          recMix.current = dest;
          const streams: MediaStream[] = [];
          if (localStream.current) streams.push(localStream.current);
          info.current.forEach((p) => { if (p.stream) streams.push(p.stream); });
          streams.forEach((s) => {
            if (!s.getAudioTracks().length) return;
            try { ctx.createMediaStreamSource(s).connect(dest); } catch { /* ignore */ }
          });
          const tracks: MediaStreamTrack[] = [];
          const vid = screenStream.current?.getVideoTracks()[0] ?? localStream.current?.getVideoTracks()[0];
          if (vid && vid.enabled) tracks.push(vid);
          tracks.push(dest.stream.getAudioTracks()[0]);
          const out = new MediaStream(tracks);
          const mime = ['video/webm;codecs=vp8,opus', 'video/webm', 'audio/webm;codecs=opus', 'audio/webm', 'audio/mp4']
            .find((m) => { try { return MediaRecorder.isTypeSupported(m); } catch { return false; } });
          const rec = mime ? new MediaRecorder(out, { mimeType: mime, videoBitsPerSecond: 400000, audioBitsPerSecond: 32000 })
            : new MediaRecorder(out);
          recChunks.current = [];
          recId.current = (crypto as any).randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`;
          recIdx.current = 0;
          recFailed.current = false;
          recUploads.current = [];
          rec.ondataavailable = (e) => {
            if (!e.data.size) return;
            recChunks.current.push(e.data); // zaxira (yuklash ishlamasa)
            const idx = recIdx.current++;
            const blob = e.data;
            const task = (async () => {
              try {
                const b64 = await fileToBase64(blob);
                await call('rec_chunk', { recId: recId.current, index: idx, fileBase64: b64 }, { retry: false });
              } catch { recFailed.current = true; }
            })();
            recUploads.current.push(task);
          };
          rec.onstop = () => { recRef.current = null; };
          rec.start(5000); // har 5 s da bo'lak yuboriladi — vaqt cheklovi yo'q
          recRef.current = rec;
          setRecording(true);
          setRecSecs(0);
          recTimer.current = setInterval(() => {
            setRecSecs((s) => s + 1); // vaqt cheklovi yo'q — xohlagancha yoziladi
          }, 1000);
          haptic('medium');
        } catch {
          notifyHaptic('error');
          popup('Yozib olishni boshlab bo`lmadi');
        }
      },

      recStop: async () => {
        clearInterval(recTimer.current);
        setRecording(false);
        setRecSecs(0);
        const rec = recRef.current;
        if (!rec) return { path: null, blob: null };
        const mime = rec.mimeType || 'video/webm';
        await new Promise<void>((res) => {
          rec.addEventListener('stop', () => res(), { once: true });
          try { rec.stop(); } catch { res(); }
        });
        recRef.current = null;
        // bo'laklar yuklanishini kutamiz, keyin serverda birlashtiramiz
        try { await Promise.all(recUploads.current); } catch { /* ignore */ }
        if (!recFailed.current && recId.current) {
          try {
            const r = await call<any>('rec_finish', {
              recId: recId.current, mime: mime.startsWith('audio') ? 'audio/webm' : 'video/webm',
            });
            recChunks.current = [];
            return { path: r.path as string, blob: null };
          } catch { /* pastdagi zaxira yo'l ishlatiladi */ }
        }
        const blob = new Blob(recChunks.current, { type: mime.split(';')[0] });
        recChunks.current = [];
        return { path: null, blob };
      },
    };

    /* kanalga obuna */
    (async () => {
      try {
        const sb = await getSupabase();
        if (disposed) return;
        sbRef = sb;
        channel = sb.channel(`call:${roomId}`, { config: { broadcast: { self: false } } });
        channel.on('broadcast', { event: 'sig' }, ({ payload }: any) => { handle(payload); });
        await new Promise<void>((res) => {
          const t = setTimeout(res, 5000);
          channel.subscribe((st: string) => {
            if (['SUBSCRIBED', 'CHANNEL_ERROR', 'TIMED_OUT', 'CLOSED'].includes(st)) { clearTimeout(t); res(); }
          });
        });
        post({ type: 'state', video: false });
        if (live.current) post({ type: 'join', video: videoOn.current });
      } catch { /* realtime yo'q — polling chatni olib yuradi */ }
    })();

    return () => {
      disposed = true;
      post({ type: 'leave' });
      clearInterval(tick); clearInterval(stateTimer); clearInterval(pruned);
      clearInterval(watchRef.current); watchRef.current = null;
      clearInterval(recTimer.current);
      try { recRef.current?.stop(); } catch { /* ignore */ }
      pcs.current.forEach((pc) => { try { pc.close(); } catch { /* ignore */ } });
      pcs.current.clear();
      info.current.clear();
      analysers.current.clear();
      speakingRef.current.clear();
      songs.current.forEach((n) => { try { n.disconnect(); } catch { /* ignore */ } });
      songs.current.clear();
      [...sinks.current.keys()].forEach(dropSink);
      localStream.current?.getTracks().forEach((t) => t.stop());
      localStream.current = null;
      screenStream.current?.getTracks().forEach((t) => t.stop());
      screenStream.current = null;
      live.current = false;
      try { audioCtx.current?.close(); } catch { /* ignore */ }
      audioCtx.current = null;
      if (channel && sbRef) { try { sbRef.removeChannel(channel); } catch { /* ignore */ } }
      channel = null;
      setLocal(null);
      setPeers([]);
      setStatus('idle');
      setRecording(false);
    };
  }, [roomId]);

  return {
    status, video, muted, screen, local, peers, seconds, others, recording, recSecs, audioOk, needTap, conn,
    resumeAudio,
    join: (v = false) => api.current.join(v),
    leave: () => api.current.leave(),
    toggleMute: () => api.current.mute(),
    toggleCam: () => api.current.cam(),
    toggleScreen: () => api.current.share(),
    startRec: () => api.current.recStart(),
    stopRec: () => api.current.recStop(),
  };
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
  const nav = useNavigate();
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

  /* ---- a'zolar, onlayn holat, reaksiyalar, so'rovnomalar ---- */
  const [memberSheet, setMemberSheet] = useState(false);
  const [roomInfo, setRoomInfo] = useState<{ members: any[]; online: number; total: number }>({ members: [], online: 0, total: 0 });
  const [reacts, setReacts] = useState<Record<string, { emoji: string; count: number; mine: boolean }[]>>({});
  const [reactFor, setReactFor] = useState<any | null>(null);
  const [editing, setEditing] = useState<any | null>(null);
  const [transcripts, setTranscripts] = useState<Record<string, string>>({});
  const [trBusy, setTrBusy] = useState<string | null>(null);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [seenInfo, setSeenInfo] = useState<{ readers: any[]; total: number } | null>(null);
  const [polls, setPolls] = useState<any[]>([]);

  const applyReaction = useCallback(async (m: any, emoji: string) => {
    haptic('light');
    setReacts((prev) => {
      const list = [...(prev[m.id] ?? [])];
      const hit = list.find((r) => r.emoji === emoji);
      if (hit) {
        hit.count += hit.mine ? -1 : 1;
        hit.mine = !hit.mine;
        return { ...prev, [m.id]: list.filter((r) => r.count > 0) };
      }
      list.push({ emoji, count: 1, mine: true });
      return { ...prev, [m.id]: list };
    });
    try { await call('chat_react', { messageId: m.id, emoji }); }
    catch (e: any) { notifyHaptic('error'); popup(e.message); }
  }, []);

  const vote = useCallback(async (poll: any, choice: number) => {
    haptic('medium');
    try {
      await call('poll_vote', { pollId: poll.id, choice });
      const r = await call<any>('poll_list', { groupId: poll.group_id });
      setPolls(r.polls ?? []);
    } catch (e: any) { notifyHaptic('error'); popup(e.message); }
  }, []);

  useEffect(() => {
    if (!roomId) return;
    let dead = false;
    const gid = () => ((rooms.data as any[]) ?? []).find((r: any) => r.id === roomId)?.group_id;
    const hidden = () => document.visibilityState === 'hidden';
    const loadMembers = async () => {
      if (hidden()) return; // fon rejimida so'rov yo'q (qotmaydi, batareya tejaladi)
      try { const r = await call<any>('chat_members', { roomId }); if (!dead) setRoomInfo(r); } catch { /* ignore */ }
    };
    const loadReacts = async () => {
      if (hidden()) return;
      try { const r = await call<any>('chat_reactions', { roomId }); if (!dead) setReacts(r.reactions ?? {}); } catch { /* ignore */ }
    };
    const loadPolls = async () => {
      if (hidden()) return;
      const g = gid();
      if (!g) return;
      try { const r = await call<any>('poll_list', { groupId: g }); if (!dead) setPolls(r.polls ?? []); } catch { /* ignore */ }
    };
    const beat = () => { if (hidden()) return; call('chat_touch', {}).catch(() => { /* jim */ }); };
    beat(); loadMembers(); loadReacts(); loadPolls();
    const t1 = setInterval(loadMembers, 45000);
    const t2 = setInterval(loadReacts, 12000);
    const t3 = setInterval(loadPolls, 60000);
    const t4 = setInterval(beat, 60000);
    return () => { dead = true; clearInterval(t1); clearInterval(t2); clearInterval(t3); clearInterval(t4); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomId]);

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

  /* ---------- xabarlarni yuklash ----------
     `since` bilan faqat yangi xabarlar olinadi: har 3.5 s da butun tarixni
     (rasm/ovoz uchun imzolangan URL'lar bilan) qayta yuklash chatni qotirardi. */
  const sinceRef = useRef<string | null>(null);

  const loadMessages = useCallback(async (id: string, opts?: { quiet?: boolean; force?: boolean; since?: boolean }) => {
    if (!opts?.quiet) setLoadingMsgs(true);
    try {
      const payload: Record<string, unknown> = { roomId: id };
      if (opts?.since && sinceRef.current) payload.since = sinceRef.current;
      const list = (await call<any[]>('chat_messages', payload, { retry: false })) ?? [];
      if (list.length) sinceRef.current = list[list.length - 1].created_at ?? sinceRef.current;
      setMsgs((prev) => {
        // `since` rejimida faqat yangilari keladi — eskilariga tegmaymiz
        const base = opts?.since ? mergeMessages(prev, list, false) : mergeMessages(prev, list, !!opts?.force);
        const merged = opts?.since ? dedupe([...prev, ...base.filter((m) => !prev.some((p) => p.id === m.id))]) : base;
        return sameMessages(prev, merged) ? prev : merged;
      });
      const lastId = list[list.length - 1]?.id ?? null;
      if (lastId && lastId !== lastReadId.current) {
        lastReadId.current = lastId;
        call('chat_read', { roomId: id }, { retry: false }).then(() => rooms.reload()).catch(() => {});
      }
    } catch (e: any) {
      // tarmoq xatosi — bir marta ogohlantiramiz, keyingi urinishlar jimgina
      if (!opts?.quiet) popup(e.message);
    } finally { if (!opts?.quiet) setLoadingMsgs(false); }
  }, []);

  useEffect(() => {
    if (roomId) return;
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') rooms.reload();
    }, 10000);
    return () => clearInterval(t);
  }, [roomId]);

  /* jonli dars: guruh chati ochilganda, faol jonli session bo'lsa CallScreen ishga tushadi
     (telegramdagi kabi — mikrofon/kamera/yozib olish/chatdan chiqish) */
  const [liveSession, setLiveSession] = useState<any>(null);
  useEffect(() => {
    if (!roomId) { setLiveSession(null); return; }
    let dead = false;
    const check = () => {
      call<any[]>('live_list').then((rows) => {
        if (dead) return;
        const live = (rows ?? []).find((s: any) => s.is_live && s.group_id);
        setLiveSession(live ?? null);
      }).catch(() => {});
    };
    check();
    const iv = setInterval(check, 15000);
    return () => { dead = true; clearInterval(iv); };
  }, [roomId]);

  /* jonli dars faol bo'lsa — CallScreen ishga tushadi (guruh chati ichida) */
  useEffect(() => {
    if (liveSession && roomCall.status !== 'live') {
      const t = setTimeout(() => roomCall.join(false), 400);
      return () => clearTimeout(t);
    }
  }, [liveSession, roomCall.status]);

  useEffect(() => {
    if (!roomId) return;
    let cancelled = false;
    let sb: any = null;
    let ch: any = null;
    sinceRef.current = null;
    loadMessages(roomId); // to'liq ro'yxat (birinchi ochilish)
    getSupabase()
      .then((client) => {
        if (cancelled) return;
        sb = client;
        ch = client.channel(`room:${roomId}`, { config: { broadcast: { self: true } } });
        // realtime kelsa darhol, kelmasa 3.5 s polling — ikkalasi ham arzon
        ch.on('broadcast', { event: 'msg' }, () => { loadMessages(roomId, { quiet: true, since: true }); rooms.reload(); }).subscribe();
        roomCh.current = ch;
      })
      .catch(() => { /* polling zaxira */ });

    const poll = setInterval(() => {
      if (document.visibilityState === 'visible') loadMessages(roomId, { quiet: true, since: true });
    }, 5000);
    // o'chirilgan xabarlar ham ko'rinishi uchun kamdan-kam to'liq yangilash
    const full = setInterval(() => {
      if (document.visibilityState === 'visible') loadMessages(roomId, { quiet: true, force: true });
    }, 45000);
    const onVis = () => { if (document.visibilityState === 'visible') loadMessages(roomId, { quiet: true, force: true }); };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      cancelled = true;
      clearInterval(poll); clearInterval(full);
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
      // tahrirlash rejimi — yangi xabar yubormaymiz
      if (editing && !payload.fileBase64) {
        const upd: any = await call('chat_edit', { messageId: editing.id, body: body.trim() });
        setMsgs((prev) => prev.map((x) => (x.id === editing.id
          ? { ...x, body: upd?.body ?? body.trim(), edited_at: upd?.edited_at ?? new Date().toISOString() }
          : x)));
        setEditing(null); setText(''); haptic();
        return;
      }
      const saved: any = await call('chat_send', { roomId, body, replyTo: reply?.id ?? null, ...payload });
      if (saved?.id) {
        setMsgs((prev) => (prev.some((m) => m.id === saved.id) ? prev : [...prev, saved]));
        if (saved.created_at) sinceRef.current = sinceRef.current && sinceRef.current > saved.created_at ? sinceRef.current : saved.created_at;
      }
      setText(''); setReply(null);
      roomCh.current?.send({ type: 'broadcast', event: 'msg', payload: { id: saved?.id } });
      haptic();
      // guruh agenti: «/ai savol» yoki «@ai savol»
      const askAgent = /^(\/ai|@ai)\b/i.test(body.trim());
      if (askAgent) {
        call('group_agent', { roomId, text: body.replace(/^(\/ai|@ai)\s*/i, '') }, { timeoutMs: 40000 })
          .then(() => loadMessages(roomId, { quiet: true, force: true }))
          .catch(() => { /* jim */ });
      }
      loadMessages(roomId, { quiet: true });
      rooms.reload();
    } catch (e: any) { notifyHaptic('error'); popup(e.message); }
    finally { setSending(false); }
  }, [roomId, sending, text, reply, editing, loadMessages]);

  const removeMsg = useCallback(async (m: any) => {
    try {
      await call('chat_delete', { messageId: m.id });
      setMsgs((prev) => prev.filter((x) => x.id !== m.id));
      haptic();
    } catch (e: any) { notifyHaptic('error'); popup(e.message); }
  }, []);

  const doReply = useCallback((m: any) => { setReply(m); haptic('light'); }, []);

  /** xabarni tahrirlash rejimi */
  const startEdit = useCallback((m: any) => {
    setEditing(m);
    setText(m.body ?? '');
    setReply(null);
    haptic('light');
  }, []);

  /** ovozli xabarni matnga o'girish (STT) */
  const transcribe = useCallback(async (m: any) => {
    if (!m?.file_url) return;
    if (transcripts[m.id]) return;
    setTrBusy(m.id);
    try {
      const audio = await fetch(m.file_url).then((r) => r.blob());
      const b64 = await new Promise<string>((res, rej) => {
        const fr = new FileReader();
        fr.onload = () => res(String(fr.result ?? '').replace(/^data:[^,]+,/, ''));
        fr.onerror = () => rej(new Error('Ovozni o‘qib bo‘lmadi'));
        fr.readAsDataURL(audio);
      });
      const r: any = await call('stt', { audioBase64: b64, mime: audio.type || 'audio/webm' }, { timeoutMs: 45000 });
      const text = String(r?.text ?? '').trim();
      setTranscripts((prev) => ({ ...prev, [m.id]: text || 'Ovoz tushunarsiz chiqdi' }));
    } catch (e: any) { notifyHaptic('error'); popup(e.message); }
    finally { setTrBusy(null); }
  }, [transcripts]);

  /** matnni ovozda o'qib berish (TTS) */
  const speak = useCallback((m: any) => {
    const synth = window.speechSynthesis;
    if (!synth) { popup('Bu qurilmada ovoz yo‘q'); return; }
    if (speakingId === m.id) { synth.cancel(); setSpeakingId(null); return; }
    const text = String(m.body ?? '').trim();
    if (!text) return;
    synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    const voices = synth.getVoices?.() ?? [];
    const uz = voices.find((v) => /uz|uzbek/i.test(v.lang)) ?? voices.find((v) => /ru/i.test(v.lang));
    if (uz) u.lang = uz.lang;
    u.rate = 0.98;
    u.onend = () => setSpeakingId(null);
    u.onerror = () => setSpeakingId(null);
    setSpeakingId(m.id);
    synth.speak(u);
    haptic('light');
  }, [speakingId]);

  const copyMsg = useCallback(async (m: any) => {
    const text = String(m.body ?? '').trim();
    if (!text) { setReactFor(null); return; }
    try { await navigator.clipboard.writeText(text); notifyHaptic('success'); }
    catch { popup('Nusxalab bo‘lmadi'); }
    setReactFor(null);
  }, []);

  const loadSeenBy = useCallback(async (m: any) => {
    try { const r: any = await call('chat_seen_by', { messageId: m.id }); setSeenInfo({ readers: r?.readers ?? [], total: r?.total ?? 0 }); }
    catch (e: any) { popup(e.message); }
  }, []);
  const zoom = useCallback((url: string) => setLightbox(url), []);

  const openFile = useCallback((accept: string) => {
    const el = fileRef.current;
    if (!el) return;
    el.setAttribute('accept', accept);
    el.value = '';
    el.click();
  }, []);

  /* Bir vaqtda bir nechta rasm/fayl tanlash mumkin — har biri ketma-ket yuboriladi.
     Cheklov yo'q: xohlagancha rasm tanlab, bir bosishda jo'natish mumkin. */
  const pickFile = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (!files.length) return;
    setSheet(false);
    e.target.value = '';
    const tooBig = files.filter((f) => f.size > 20 * 1024 * 1024);
    const okFiles = files.filter((f) => f.size <= 20 * 1024 * 1024);
    if (tooBig.length) popup(`${tooBig.length} ta fayl 20MB dan katta — o'tkazib yuborildi`);
    if (!okFiles.length) return;
    if (okFiles.length > 1) popup(`${okFiles.length} ta fayl yuborilmoqda…`);
    for (const f of okFiles) {
      try {
        const b64 = await fileToBase64(f);
        const kind = f.type.startsWith('image/') ? 'image' : f.type.startsWith('audio/') ? 'voice'
          : f.type.startsWith('video/') ? 'video' : 'file';
        await send({ body: f.name, kind, fileBase64: b64, mime: f.type });
      } catch (err: any) {
        popup(err?.message ?? `«${f.name}» yuborilmadi`);
      }
    }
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

  /* ---------- darsni yozib olish (ekran/kamera + aralashgan ovoz) ---------- */
  const toggleLessonRec = useCallback(async () => {
    if (!roomCall.recording) { roomCall.startRec(); return; }
    haptic('light');
    const res = await roomCall.stopRec();
    try {
      if (res.path) {
        // serverda birlashtirilgan fayl (cheklovsiz yozuv)
        const isVideo = res.path.endsWith('.webm') || res.path.endsWith('.mp4');
        await send(
          { body: 'Dars yozuvi', kind: isVideo ? 'video' : 'voice', fileUrl: res.path },
          'Dars yozuvi',
        );
        popup('Dars yozuvi chatga yuborildi ✅');
        return;
      }
      const blob = res.blob;
      if (!blob || blob.size < 2000) { popup('Yozuv bo`sh — qayta urinib ko`ring'); return; }
      if (blob.size > 24 * 1024 * 1024) { popup('Yozuv juda katta yuklandi — qayta urinib ko`ring'); return; }
      const b64 = await fileToBase64(blob);
      const isVideo = blob.type.startsWith('video');
      await send(
        { body: isVideo ? 'Dars yozuvi (video)' : 'Dars yozuvi (ovoz)', kind: isVideo ? 'video' : 'voice', fileBase64: b64, mime: blob.type },
        isVideo ? 'Dars yozuvi (video)' : 'Dars yozuvi (ovoz)',
      );
      popup('Dars yozuvi chatga yuborildi');
    } catch (e: any) { notifyHaptic('error'); popup(e.message ?? 'Yozuvni yuborib bo`lmadi'); }
  }, [roomCall.recording, send]);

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
          <div className="card p-6 text-center text-[13px] text-tg-hint">
            {role === 'student'
              ? "Chat hali yo'q — siz hech qanday guruhga qo'shilmagansiz. Ustoz yoki admin guruhga qo'shsa, chat avtomatik paydo bo'ladi."
              : "Chatlar yo'q — guruh yarating, chati avtomatik ochiladi."}
          </div>
        )}
        <div className="list">
          {(rooms.data ?? []).map((r: any) => (
            <div key={r.id} className="chat-list-row-wrap">
              <button onClick={() => { setRoomId(r.id); haptic(); }} className="chat-list-row">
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
              <button
                onClick={async (e) => {
                  e.stopPropagation();
                  haptic('light');
                  try {
                    await call('group_leave', { groupId: r.group_id });
                    popup('Guruhdan chiqdingiz');
                    setRoomId(null);
                    setMsgs([]);
                    rooms.reload();
                  } catch (err: any) { notifyHaptic('error'); popup(err.message); }
                }}
                className="chat-del-btn"
                aria-label="guruhdan chiqish"
                title="Guruhdan chiqish"
              >✕</button>
            </div>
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

  const inCall = roomCall.status === 'live' || !!liveSession;
  const liveOthers = Object.keys(roomCall.others).length;

  // o'qilganlik: a'zolarning eng oxirgi "o'qildi" vaqti
  const maxOtherRead = (roomInfo.members ?? [])
    .filter((mm: any) => mm.id !== me?.id && mm.lastReadAt)
    .reduce((acc: number, mm: any) => Math.max(acc, new Date(mm.lastReadAt).getTime()), 0);

  return (
    <div className="flex flex-col flex-1 min-h-0 chat-bg -mx-3 px-3">
      {/* --- guruh ovozli/video chati (Telegram uslubi) --- */}
      {inCall && (
        <CallScreen
          title={activeRoom?.title ?? 'Guruh chati'}
          me={me}
          local={roomCall.local}
          video={roomCall.video}
          muted={roomCall.muted}
          screen={roomCall.screen}
          peers={roomCall.peers}
          seconds={roomCall.seconds}
          recording={roomCall.recording}
          recSecs={roomCall.recSecs}
          onMute={roomCall.toggleMute}
          onCam={roomCall.toggleCam}
          onScreen={roomCall.toggleScreen}
          onRec={toggleLessonRec}
          onLeave={roomCall.leave}
          audioOk={roomCall.audioOk}
          needTap={roomCall.needTap}
          conn={roomCall.conn}
          onRejoin={() => { roomCall.leave(); setTimeout(() => roomCall.join(false), 500); }}
          onSpeaker={roomCall.resumeAudio}
        />
      )}

      {/* --- sarlavha --- */}
      <div className="chat-head flex items-center gap-2 pb-1">
        <button onClick={() => { setRoomId(null); setMsgs([]); rooms.reload(); haptic('light'); }}
          className="hdr-btn" aria-label="orqaga"><Svg d={ICONS.back} size={20} /></button>
        <button onClick={() => { setMemberSheet(true); haptic('light'); }} className="min-w-0 flex-1 text-left">
          <p className="text-[16px] font-semibold truncate leading-tight">{activeRoom?.title ?? 'Chat'}</p>
          <p className="text-[12px] text-tg-hint leading-tight flex items-center gap-1.5">
            {inCall ? (
              <span>qo'ng'iroqda · {roomCall.peers.length + 1}</span>
            ) : (
              <>
                {roomInfo.total > 0 && (
                  <span className="inline-flex items-center gap-1">
                    <span className="online-dot" />{roomInfo.online} onlayn
                    <span className="opacity-50">·</span>{roomInfo.total} a'zo
                  </span>
                )}
                {roomInfo.total === 0 && <span>{msgs.length} xabar</span>}
              </>
            )}
          </p>
        </button>
        <button onClick={() => { setMemberSheet(true); haptic('light'); }} className="icon-btn" aria-label="a'zolar">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M16 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM2 20c0-3 2.7-5 6-5s6 2 6 5M14.5 20c0-2.2 2-3.8 4.3-3.8 2 0 3.7 1.2 3.7 3.2" />
          </svg>
        </button>
      </div>

      {/* --- kimdir qo'ng'iroqqa kirdi --- */}
      {!inCall && !incoming && liveOthers > 0 && (
        <button onClick={() => roomCall.join(false)}
          className="live-bar mb-1">
          <span className="live-dot" />
          <span className="flex-1 text-left text-[13px]">
            <b>Ovozli chat</b> · {liveOthers + 1} kishi
            <span className="block text-[11.5px] text-tg-hint">Qo'shilish uchun bosing</span>
          </span>
          <span className="text-[12px] font-medium text-tg-accent">Qo'shilish</span>
        </button>
      )}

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
                reacts={reacts[m.id]}
                seen={!!maxOtherRead && new Date(m.created_at).getTime() <= maxOtherRead}
                transcript={transcripts[m.id]}
                trBusy={trBusy === m.id}
                onTranscribe={transcribe}
                onLong={(msg: any) => { setReactFor(msg); haptic('light'); }}
                onReact={applyReaction}
              />
            ))}
          </div>
        ))}
        <div ref={endRef} />
      </div>

      {/* --- faol so'rovnoma --- */}
      {polls.filter((p: any) => !p.is_closed).slice(0, 1).map((poll: any) => (
        <div key={poll.id} className="poll-card mb-1">
          <p className="text-[11.5px] font-semibold text-tg-accent">📊 SO‘ROVNOMA</p>
          <p className="text-[14px] font-semibold mt-0.5">{poll.question}</p>
          <div className="mt-2 space-y-1.5">
            {(poll.options ?? []).map((opt: string, i: number) => {
              const pct = poll.total ? Math.round(((poll.counts?.[i] ?? 0) / poll.total) * 100) : 0;
              const mine = poll.myChoice === i;
              return (
                <button key={i} onClick={() => vote(poll, i)} className={`poll-opt ${mine ? 'on' : ''}`}>
                  <span className="poll-bar" style={{ width: `${pct}%` }} />
                  <span className="relative flex-1 text-left text-[13px]">{mine ? '✓ ' : ''}{opt}</span>
                  <span className="relative text-[12px] text-tg-hint">{poll.counts?.[i] ?? 0} · {pct}%</span>
                </button>
              );
            })}
          </div>
          <p className="text-[11px] text-tg-hint mt-1.5">Jami {poll.total} ovoz</p>
        </div>
      ))}

      {/* --- xabar amallari (reaksiya, javob, tahrir, matn, o'chirish) --- */}
      {reactFor && (
        <div className="fixed inset-0 z-40 bg-black/35" onClick={() => setReactFor(null)}>
          <div className="msg-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="act-handle" />
            <div className="react-row">
              {REACTIONS.map((e) => (
                <button key={e} onClick={() => { applyReaction(reactFor, e); setReactFor(null); }} className="react-pick">
                  {e}
                </button>
              ))}
            </div>

            <p className="msg-sheet-preview">{preview(reactFor)}</p>

            <div className="msg-acts">
              <button className="msg-act" onClick={() => { setReactFor(null); doReply(reactFor); }}>
                <span className="msg-act-ic">↩️</span><span>Javob berish</span>
              </button>
              {reactFor.sender_id === me?.id && reactFor.kind === 'text' && (
                <button className="msg-act" onClick={() => { setReactFor(null); startEdit(reactFor); }}>
                  <span className="msg-act-ic">✏️</span><span>Tahrirlash</span>
                </button>
              )}
              {reactFor.kind === 'text' && (
                <button className="msg-act" onClick={() => speak(reactFor)}>
                  <span className="msg-act-ic">{speakingId === reactFor.id ? '⏹' : '🔊'}</span>
                  <span>{speakingId === reactFor.id ? 'To‘xtatish' : 'Ovozda eshitish'}</span>
                </button>
              )}
              {reactFor.kind === 'voice' && (
                <button className="msg-act" onClick={() => { const m = reactFor; setReactFor(null); transcribe(m); }}>
                  <span className="msg-act-ic">📝</span><span>Matnga o‘girish</span>
                </button>
              )}
              <button className="msg-act" onClick={() => copyMsg(reactFor)}>
                <span className="msg-act-ic">📋</span><span>Nusxalash</span>
              </button>
              {reactFor.sender_id === me?.id && (
                <button className="msg-act" onClick={() => { const m = reactFor; setReactFor(null); loadSeenBy(m); }}>
                  <span className="msg-act-ic">👁</span><span>Kimlar ko‘rgan</span>
                </button>
              )}
              {(reactFor.sender_id === me?.id || role !== 'student') && (
                <button className="msg-act danger" onClick={() => { const m = reactFor; setReactFor(null); removeMsg(m); }}>
                  <span className="msg-act-ic">🗑</span><span>O‘chirish</span>
                </button>
              )}
            </div>
            <button className="act-close" onClick={() => setReactFor(null)}>Yopish</button>
          </div>
        </div>
      )}

      {/* --- kimlar ko'rgan --- */}
      {seenInfo && (
        <div className="fixed inset-0 z-50 bg-black/40" onClick={() => setSeenInfo(null)}>
          <div className="msg-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="act-handle" />
            <p className="seen-title">👁 Kimlar ko‘rgan</p>
            <p className="seen-sub">{(seenInfo.readers ?? []).length} / {seenInfo.total} a’zo ko‘rgan</p>
            <div className="seen-list">
              {(seenInfo.readers ?? []).map((r: any) => (
                <div key={r.id} className="seen-row">
                  {r.photo ? <img src={r.photo} alt="" className="seen-avatar" loading="lazy" />
                    : <span className="seen-avatar ph">{(r.name ?? 'A')[0]}</span>}
                  <span className="flex-1 truncate text-[13.5px]">{r.name}</span>
                  <span className="text-[11.5px] text-tg-hint">{timeOf(r.at)}</span>
                </div>
              ))}
              {(seenInfo.readers ?? []).length === 0 && (
                <p className="text-center text-[12.5px] text-tg-hint py-4">Hali hech kim ko‘rmagan</p>
              )}
            </div>
            <button className="act-close" onClick={() => setSeenInfo(null)}>Yopish</button>
          </div>
        </div>
      )}

      {/* --- a'zolar paneli --- */}
      {memberSheet && (
        <div className="fixed inset-0 z-50 flex items-end" onClick={() => setMemberSheet(false)}>
          <div className="w-full max-h-[75vh] overflow-y-auto no-scrollbar bg-tg-sec rounded-t-3xl p-3 sheet-in"
            onClick={(e) => e.stopPropagation()}>
            <div className="sheet-grip" />
            <p className="text-[15px] font-semibold">A’zolar</p>
            <p className="text-[12px] text-tg-hint mb-2">
              <span className="online-dot" /> {roomInfo.online} onlayn · {roomInfo.total} a’zo
            </p>
            {roomInfo.members.map((p: any) => (
              <div key={p.id} className="flex items-center gap-2.5 py-1.5">
                <span className="relative">
                  <img src={avatarUrl(p.name, p.photo)}
                    className="w-10 h-10 rounded-full object-cover" alt="" />
                  {p.online && <span className="online-pin" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[13.5px] font-medium truncate">{p.name}</span>
                  <span className="block text-[11.5px] text-tg-hint truncate">
                    {p.username ? `@${p.username} · ` : ''}
                    {p.role === 'admin' ? 'admin' : p.role === 'teacher' ? 'ustoz' : 'o‘quvchi'}
                    {p.online ? ' · hozir onlayn' : p.lastSeen ? ` · oxirgi faollik: ${timeAgo(p.lastSeen)}` : ' · hech qachon kirmagan'}
                  </span>
                </span>
              </div>
            ))}
            {roomInfo.members.length === 0 && <p className="text-[12.5px] text-tg-hint py-4 text-center">A’zolar yuklanmoqda…</p>}
          </div>
        </div>
      )}

      {/* --- javob --- */}
      {editing && (
        <div className="edit-bar">
          <span className="edit-ic">✏️</span>
          <span className="flex-1 truncate text-[12.5px]">Tahrirlanmoqda: {editing.body}</span>
          <button onClick={() => { setEditing(null); setText(''); }} className="edit-x">✕</button>
        </div>
      )}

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
        <div className="composer">
          <button onClick={() => { setSheet((v) => !v); haptic('light'); }}
            className={`composer-fab ${sheet ? 'on' : ''}`} aria-label="funksiyalar">
            <span className="composer-fab-ic">
              <Svg d={sheet ? ICONS.close : ICONS.plus} size={20} />
            </span>
          </button>
          <div className="composer-field">
            <textarea
              rows={1}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}
              placeholder={sending ? 'Yuborilmoqda…' : 'Xabar yozing…'}
              disabled={sending}
              className="composer-input"
              style={{ height: Math.min(96, 24 + text.split('\n').length * 20) }}
            />
          </div>
          {text.trim() || sending ? (
            <button onClick={() => send()} disabled={sending}
              className="composer-send" aria-label="yuborish">
              {sending
                ? <span className="w-4 h-4 rounded-full border-2 border-white/60 border-t-transparent animate-spin" />
                : <Svg d={ICONS.send} size={19} />}
            </button>
          ) : (
            <button onClick={() => startRec('voice')} className="composer-mic" aria-label="ovoz yozish">
              <Svg d={ICONS.mic} size={20} />
            </button>
          )}
        </div>
      )}

      {/* --- bitta tugmadan ochiladigan funksiyalar paneli --- */}
      {sheet && (
        <>
          <div className="fixed inset-0 z-30 bg-black/35" onClick={() => setSheet(false)} />
          <div className="act-sheet z-40">
            <div className="act-handle" />
            <p className="act-group">Xabar yuborish</p>
            <div className="act-grid">
              <button className="act" onClick={() => { setSheet(false); openFile('image/*'); }}>
                <span className="act-ic i-img"><Svg d={ICONS.image} size={21} /></span><span className="act-lb">Rasm</span>
              </button>
              <button className="act" onClick={() => { setSheet(false); startRec('round'); }}>
                <span className="act-ic i-cam"><Svg d={ICONS.camera} size={21} /></span><span className="act-lb">Video xabar</span>
              </button>
              <button className="act" onClick={() => { setSheet(false); startRec('voice'); }}>
                <span className="act-ic i-mic"><Svg d={ICONS.mic} size={21} /></span><span className="act-lb">Ovozli xabar</span>
              </button>
              <button className="act" onClick={() => { setSheet(false); openFile('*/*'); }}>
                <span className="act-ic i-doc"><Svg d={ICONS.doc} size={21} /></span><span className="act-lb">Fayl</span>
              </button>
            </div>

            <p className="act-group">Qo‘ng‘iroq va dars</p>
            <div className="act-grid">
              <button className="act" onClick={() => { setSheet(false); (inCall ? roomCall.toggleMute() : roomCall.join(false)); }}>
                <span className="act-ic i-call">{inCall ? (roomCall.muted ? '🔇' : '🎙') : '📞'}</span>
                <span className="act-lb">{inCall ? (roomCall.muted ? 'Mikrofon' : 'Mikrofon') : 'Ovozli chat'}</span>
              </button>
              <button className="act" onClick={() => { setSheet(false); (inCall ? roomCall.toggleCam() : roomCall.join(true)); }}>
                <span className="act-ic i-vid">🎥</span><span className="act-lb">{inCall ? 'Kamera' : 'Video chat'}</span>
              </button>
              <button className="act" onClick={() => { setSheet(false); if (inCall) roomCall.toggleScreen(); else popup('Avval qo‘ng‘iroqqa qo‘shiling'); }}>
                <span className="act-ic i-scr">🖥</span><span className="act-lb">Ekran</span>
              </button>
              <button className="act" onClick={() => { setSheet(false); toggleLessonRec(); }}>
                <span className="act-ic i-rec">{roomCall.recording ? '⏹' : '⏺'}</span>
                <span className="act-lb">{roomCall.recording ? 'Yozuvni to‘xtatish' : 'Darsni yozish'}</span>
              </button>
            </div>

            <p className="act-group">Bo‘limlar</p>
            <div className="act-grid">
              <button className="act" onClick={() => { setSheet(false); nav('/tests'); }}>
                <span className="act-ic i-test">📝</span><span className="act-lb">Testlar</span>
              </button>
              <button className="act" onClick={() => { setSheet(false); nav('/lessons'); }}>
                <span className="act-ic i-lesson">📚</span><span className="act-lb">Darslar</span>
              </button>
              <button className="act" onClick={() => { setSheet(false); nav('/live'); }}>
                <span className="act-ic i-live">🎬</span><span className="act-lb">Jonli dars</span>
              </button>
              <button className="act" onClick={() => { setSheet(false); nav('/finance'); }}>
                <span className="act-ic i-pay">💳</span><span className="act-lb">To‘lov</span>
              </button>
            </div>
            <button className="act-close" onClick={() => setSheet(false)}>Yopish</button>
          </div>
        </>
      )}
      <input ref={fileRef} type="file" accept="image/*,video/*,audio/*,.pdf,.doc,.docx" multiple hidden onChange={pickFile} />

      {lightbox && (
        <div className="fixed inset-0 z-50 bg-black/95 flex items-center justify-center p-3" onClick={() => setLightbox(null)}>
          <img src={lightbox} alt="" className="max-h-full max-w-full object-contain" />
        </div>
      )}
    </div>
  );
}

let roomsCache: any[] | null = null; // tab almashtirilganda chat ro'yxati darhol ko'rinadi

function useRoomList() {
  const [data, setData] = useState<any[] | null>(roomsCache);
  const [loading, setLoading] = useState(!roomsCache);
  const [error, setError] = useState<string | null>(null);
  const load = useRef<(quiet?: boolean) => Promise<void>>();
  load.current = async (quiet = false) => {
    if (!quiet && !roomsCache) { setLoading(true); setError(null); }
    try {
      const list = await call<any[]>('chat_rooms', {}, { retry: false });
      roomsCache = list;
      setData(list);
      setError(null);
    } catch (e: any) { if (!roomsCache) setError(e.message); }
    finally { setLoading(false); }
  };
  useEffect(() => { load.current?.(); }, []);
  return { data, loading, error, reload: () => load.current?.(true) };
}
