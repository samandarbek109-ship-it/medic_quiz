import { useEffect, useMemo, useRef, useState } from 'react';
import { call, fmtDateTime } from '../lib/api';
import { useApi, Spinner, Empty, ErrorBox } from '../hooks/useApi';
import { isInTelegram, getWebApp, haptic, notifyHaptic, popup } from '../lib/telegram';
import { ProviderIcon, providerMeta, copyLink } from '../components/LiveProvider';
import { openAudioRoom } from '../components/AudioRoom';

const STATUS: Record<string, { label: string; cls: string }> = {
  present: { label: 'Keldi ✅', cls: 'tint-ok text-ok' },
  late: { label: 'Kechikdi ⚠️', cls: 'tint-warn text-warn' },
  absent: { label: 'Kelmadi ❌', cls: 'tint-bad text-bad' },
};

const PROVIDERS = ['jitsi', 'meet', 'zoom', 'youtube'];

/** tashqi havolani ochish (Telegram ichida brauzerida) */
function openLink(url: string) {
  const wa: any = getWebApp();
  try {
    if (wa?.openLink) { wa.openLink(url); return; }
  } catch { /* ignore */ }
  try { window.open(url, '_blank'); } catch { popup('Ochish mumkin emas — havolani nusxalab oling'); }
}

/** Google Meet sessiyasining ilova ichida ishlaydigan Jitsi xonasi (503/blocked asossiz) */
function jitsiRoomUrl(s: any): string {
  const id = String(s.id ?? 'x').replace(/[^a-zA-Z0-9]/g, '').slice(0, 24);
  return `https://meet.jit.si/mq-${id}`;
}

function providerOf(s: any): string {
  const p = String(s.provider ?? '').toLowerCase();
  if (PROVIDERS.includes(p)) return p;
  const url = String(s.room_url ?? s.zoom_meeting_id ?? '');
  if (/meet\.google\.com/i.test(url)) return 'meet';
  if (/zoom\.us/i.test(url)) return 'zoom';
  if (/youtube\.com|youtu\.be/i.test(url)) return 'youtube';
  if (/jit\.si|jitsi/i.test(url)) return 'jitsi';
  return 'meet';
}

function roomUrlOf(s: any): string {
  const raw = String(s.room_url ?? s.zoom_meeting_id ?? '').trim();
  if (!raw) return '';
  if (/^https?:\/\//i.test(raw)) return raw;
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+/i.test(raw)) return `https://${raw}`;
  if (providerOf(s) === 'zoom') {
    return `https://zoom.us/j/${raw}${s.zoom_passcode ? `?pwd=${encodeURIComponent(s.zoom_passcode)}` : ''}`;
  }
  return raw;
}

/** Ilova ichidagi video xona (Jitsi) — rasmiy External API, zaxira: iframe */
function RoomFrame({ url, title, onClose }: { url: string; title: string; onClose: () => void }) {
  const holder = useRef<HTMLDivElement | null>(null);
  const [mode, setMode] = useState<'loading' | 'api' | 'frame'>('loading');

  useEffect(() => {
    let api: any = null;
    let dead = false;
    const boot = () => {
      if (dead) return;
      const w: any = window;
      if (!w.JitsiMeetExternalAPI || !holder.current) { setMode('frame'); return; }
      try {
        const room = url.replace(/^https?:\/\/[^/]+\//, '').split(/[?#]/)[0];
        api = new w.JitsiMeetExternalAPI('meet.jit.si', {
          roomName: decodeURIComponent(room),
          parentNode: holder.current,
          width: '100%',
          height: '100%',
          configOverwrite: { prejoinPageEnabled: false, disableDeepLinking: true, startWithAudioMuted: false },
          interfaceConfigOverwrite: {
            MOBILE_APP_PROMO: false,
            TOOLBAR_BUTTONS: ['microphone', 'camera', 'desktop', 'chat', 'raisehand', 'tileview', 'fullscreen', 'hangup', 'settings'],
          },
        });
        setMode('api');
      } catch { setMode('frame'); }
    };
    if ((window as any).JitsiMeetExternalAPI) boot();
    else {
      const s = document.createElement('script');
      s.src = 'https://meet.jit.si/external_api.js';
      s.async = true;
      s.onload = boot;
      s.onerror = () => setMode('frame');
      document.head.appendChild(s);
    }
    return () => { dead = true; try { api?.dispose?.(); } catch { /* ignore */ } };
  }, [url]);

  return (
    <div className="fixed inset-0 z-50 bg-black flex flex-col">
      <div className="flex items-center gap-2 px-3 py-2 bg-black/80">
        <p className="flex-1 min-w-0 truncate text-[13.5px] font-medium text-white">{title}</p>
        <button onClick={() => openLink(url)} className="chip bg-white/15 text-white text-[11.5px]">↗ brauzerda</button>
        <button onClick={onClose} className="w-9 h-9 rounded-full bg-white/15 text-white grid place-items-center" aria-label="yopish">
          <span className="text-[15px] leading-none">✕</span>
        </button>
      </div>
      <div ref={holder} className="flex-1 w-full bg-black [&>iframe]:w-full [&>iframe]:h-full" />
      {mode === 'loading' && <p className="py-3 text-center text-[12px] text-white/70">Xona yuklanmoqda…</p>}
      {mode === 'frame' && (
        <iframe
          title={title}
          src={url}
          allow="camera; microphone; display-capture; fullscreen; autoplay; clipboard-write"
          allowFullScreen
          className="flex-1 w-full border-0 bg-black"
        />
      )}
      <p className="px-3 py-2 text-[11px] text-white/60 text-center">
        Mikrofon/kamera so‘ralsa — ruxsat bering. Ishlamsa “brauzerda” tugmasini bosing.
      </p>
    </div>
  );
}

export default function StudentLive() {
  const guest = !isInTelegram();
  const { data, loading, error, reload } = useApi<any[]>(guest ? null : 'live_list');
  /* ustoz/admin: bir tugmada efir */
  const [role, setRole] = useState('');
  const [liveTitle, setLiveTitle] = useState('');
  const [liveBusy, setLiveBusy] = useState(false);
  const [groups, setGroups] = useState<any[]>([]);
  useEffect(() => {
    if (guest) return;
    call('me').then((r: any) => {
      const rl = String(r?.profile?.role ?? '');
      setRole(rl);
      if (rl === 'admin' || rl === 'teacher') {
        call('groups_list').then((g: any) => setGroups(Array.isArray(g) ? g : (g?.rows ?? []))).catch(() => {});
      }
    }).catch(() => {});
  }, [guest]);
  const canRun = role === 'admin' || role === 'teacher';
  const [groupId, setGroupId] = useState('');

  async function startLive() {
    if (liveBusy) return;
    setLiveBusy(true);
    try {
      const gid = groupId || groups[0]?.id;
      if (!gid) { popup('Avval guruh yaratilishi kerak'); return; }
      const saved: any = await call('live_save', {
        title: liveTitle.trim() || 'Jonli dars', groupId: gid, provider: 'jitsi', durationMin: 60,
      });
      await call('live_toggle', { sessionId: saved.id, isLive: true });
      notifyHaptic('success');
      popup('🔴 Efir boshlandi — o‘quvchilarga xabar yuborildi');
      setLiveTitle('');
      reload();
      openAudioRoom({ url: roomUrlOf(saved), title: saved.title ?? 'Jonli dars', listenOnly: false });
    } catch (e: any) { notifyHaptic('error'); popup(e.message); }
    finally { setLiveBusy(false); }
  }

  async function endLive(id: string) {
    try {
      await call('live_toggle', { sessionId: id, isLive: false });
      notifyHaptic('success'); popup('Efir tugatildi');
      reload();
    } catch (e: any) { popup(e.message); }
  }
  const [active, setActive] = useState<{ id: string; startedAt: number } | null>(null);
  const [room, setRoom] = useState<{ url: string; title: string } | null>(null);
  // Meet/Zoom brauzerda ochilmaydigan holatlar uchun tanlov oynasi
  const [chooser, setChooser] = useState<{ url: string; title: string; provider: string; id?: string } | null>(null);
  const [now, setNow] = useState(Date.now());
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  async function join(s: any) {
    setBusy(s.id);
    try {
      await call('live_join', { sessionId: s.id });
      setActive({ id: s.id, startedAt: Date.now() });
      notifyHaptic('success');
      const url = roomUrlOf(s);
      const provider = providerOf(s);
      if (!url) {
        popup('Havola hali qo‘yilmagan — ustozga ayting');
        return;
      }
      if (provider === 'jitsi') {
        haptic('medium');
        setRoom({ url, title: s.title });
      } else if (provider === 'meet') {
        /* Google Meet Telegram ichida 503/blocked bo'lishi mumkin —
           ilova ichida xona (Jitsi) darhol ochiladi, hech qanday 503 yo'q */
        haptic('medium');
        setRoom({ url: jitsiRoomUrl(s), title: s.title });
        popup('Google Meet ishlamay qolgan holatda — ilova ichida xonaga kirasiz 🎥');
      } else {
        haptic('medium');
        setChooser({ url, title: s.title, provider, id: s.id });
      }
      reload();
    } catch (e: any) { notifyHaptic('error'); popup(e.message); }
    finally { setBusy(null); }
  }

  async function leave(s: any) {
    setBusy(s.id);
    try {
      const r = await call('live_leave', { sessionId: s.id });
      notifyHaptic(r.penalty ? 'warning' : 'success');
      popup(`Chiqdingiz. Davomat: ${r.status} · ${r.durationMinutes} daq${r.penalty ? ` · jarima ${r.penalty} ball` : ''}`);
      setActive(null);
      setRoom(null);
      reload();
    } catch (e: any) { notifyHaptic('error'); popup(e.message); }
    finally { setBusy(null); }
  }

  const sessions = useMemo(() => data ?? [], [data]);
  const next = useMemo(() => {
    const upcoming = sessions
      .map((s: any) => ({ s, t: new Date(s.starts_at).getTime() }))
      .filter((x) => x.t + (x.s.duration_min ?? 60) * 60000 > Date.now())
      .sort((a, b) => a.t - b.t);
    return upcoming[0] ?? null;
  }, [sessions]);

  if (guest) return <Empty text="Jonli darslar Telegram orqali ochiladi" />;
  if (loading) return <Spinner />;
  if (error) return <ErrorBox text={error} onRetry={reload} />;

  const quickLive = canRun ? (
      <div className="card p-3.5 space-y-2">
        <p className="text-[13px] font-semibold">🔴 Bir tugmada jonli efir</p>
        <p className="text-[11.5px] text-tg-hint -mt-1">
          Boshlanganda o‘quvchilarga bot orqali xabar boradi, ovoz xonasi darhol ochiladi.
        </p>
        <input
          value={liveTitle}
          onChange={(e) => setLiveTitle(e.target.value)}
          placeholder="Dars nomi (masalan: 5-dars takrorlash)"
          className="inp w-full h-11"
        />
        {groups.length > 1 && (
          <select value={groupId} onChange={(e) => setGroupId(e.target.value)} className="inp w-full h-11">
            {groups.map((g: any) => <option key={g.id} value={g.id}>{g.name}</option>)}
          </select>
        )}
        <button disabled={liveBusy} onClick={startLive}
          className="btn-primary w-full h-12 rounded-2xl text-[14px] font-semibold disabled:opacity-50">
          {liveBusy ? 'Ochilmoqda…' : '🔴 Efirni boshlash'}
        </button>
      </div>
  ) : null;

  if (!sessions.length) {
    return (
      <div className="space-y-3">
        {quickLive}
        <Empty text="Jonli darslar rejalashtirilmagan" />
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {quickLive}

      {room && <RoomFrame url={room.url} title={room.title} onClose={() => setRoom(null)} />}

      {/* Meet / Zoom: tashqi brauzer ishlamasa — ilova ichidagi xona */}
      {chooser && (
        <div className="fixed inset-0 z-50 flex items-end bg-black/45" onClick={() => setChooser(null)}>
          <div className="w-full bg-tg-sec rounded-t-3xl p-4 sheet-in" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-grip" />
            <p className="text-[15px] font-semibold">Darsga qanday kirasiz?</p>
            <p className="text-[12px] text-tg-hint mt-0.5 mb-3">
              {chooser.provider === 'zoom' ? 'Zoom' : 'Google Meet'} ba’zi qurilmalarda Telegram ichida
              ochilmaydi (xatolik mumkin). Ilova ichidagi xona — eng ishonchli yo‘l.
            </p>
            <div className="space-y-2">
              <button
                onClick={() => {
                  const id = String(chooser.id ?? 'x').replace(/[^a-zA-Z0-9]/g, '').slice(0, 24);
                  setChooser(null);
                  haptic('medium');
                  setRoom({ url: `https://meet.jit.si/mq-${id}`, title: chooser.title });
                }}
                className="btn-primary w-full py-3 text-[14px]">
                🎥 Ilova ichida kirish (tavsiya)
              </button>
              <button onClick={() => { const u = chooser.url; setChooser(null); openLink(u); }}
                className="btn-ghost w-full py-3 text-[14px]">
                ↗ {chooser.provider === 'zoom' ? 'Zoom' : 'Google Meet'}’da ochish
              </button>
              <button onClick={() => { const u = chooser.url; setChooser(null); copyLink(u); }}
                className="btn-ghost w-full py-3 text-[14px]">
                ⧉ Havolani nusxalash
              </button>
            </div>
          </div>
        </div>
      )}

      {next && (
        <div className="live-hero">
          <ProviderIcon k={providerOf(next.s)} size={44} />
          <div className="min-w-0 flex-1">
            <p className="text-[11px] text-white/70">
              {next.t > Date.now() ? 'Keyingi dars' : 'Hozir davom etayotgan dars'}
            </p>
            <p className="text-[15px] font-semibold text-white truncate">{next.s.title}</p>
            <p className="text-[11.5px] text-white/75">
              {providerMeta(providerOf(next.s)).label} · {fmtDateTime(next.s.starts_at)}
            </p>
          </div>
        </div>
      )}

      <p className="text-[11px] text-tg-hint px-1">
        Davomat: 0–10 daq = <b className="text-ok">keldi</b> · 10–20 daq = <b className="text-warn">kechikdi</b> ·
        20 daqdan keyin kirish yopiladi · 30 daqdan kam = <b className="text-bad">kelmadi</b>.
      </p>

      {sessions.map((s) => {
        const start = new Date(s.starts_at).getTime();
        const end = start + (s.duration_min ?? 60) * 60000;
        const minutesLate = Math.floor((now - start) / 60000);
        // kirish oynasi: 60 daqiqa oldin ochiladi, dars tugagach yopiladi
        const open = now >= start - 60 * 60000 && now <= end;
        const isActive = active?.id === s.id;
        const inRoom = isActive && active ? Math.floor((now - active.startedAt) / 60000) : 0;
        const p = providerOf(s);
        const prov = providerMeta(p);
        const url = roomUrlOf(s);
        const countdown = Math.max(0, Math.ceil((start - now) / 60000));

        return (
          <div key={s.id} className={`live-card ${s.is_live ? 'live' : ''}`}>
            <div className="flex items-start gap-2.5">
              <ProviderIcon k={p} size={40} />
              <div className="min-w-0 flex-1">
                <p className="text-[14.5px] font-semibold leading-tight">{s.title}</p>
                <p className="text-[11.5px] text-tg-hint mt-0.5">
                  {prov.label} · {fmtDateTime(s.starts_at)}
                  {now < start ? ` · ${countdown} daqiqadan keyin` : ''}
                </p>
              </div>
              {s.is_live && canRun ? (
                <button onClick={() => endLive(s.id)} className="chip tint-bad text-bad text-[11px]">
                  <span className="live-dot" /> tugatish
                </button>
              ) : s.is_live ? (
                <span className="chip tint-bad text-bad text-[11px]"><span className="live-dot" /> jonli</span>
              ) : s.my_attendance?.status ? (
                <span className={`chip ${STATUS[s.my_attendance.status]?.cls}`}>{STATUS[s.my_attendance.status]?.label}</span>
              ) : null}
            </div>

            {isActive ? (
              <div className="mt-2.5 space-y-2">
                <p className="text-[12px] text-ok">🔴 Darsda: {inRoom} daqiqa</p>
                <div className="flex gap-2">
                  {url && p === 'jitsi' && (
                    <button onClick={() => { haptic('medium'); openAudioRoom({ url, title: s.title, listenOnly: false }); }}
                      className="btn-ghost flex-1 h-11 text-[13px] font-medium">🎧 Ovoz</button>
                  )}
                  {url && (
                    <button onClick={() => (p === 'jitsi'
                      ? setRoom({ url, title: s.title })
                      : p === 'meet'
                        ? setRoom({ url: jitsiRoomUrl(s), title: s.title })
                        : setChooser({ url, title: s.title, provider: p, id: s.id }))}
                      className="btn-ghost flex-1 h-11 text-[13px] font-medium">Xonani ochish</button>
                  )}
                  <button onClick={() => copyLink(url)} className="icon-btn" aria-label="havolani nusxalash" title="Nusxalash">
                    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                      <rect x="9" y="9" width="11" height="11" rx="2.5" /><path d="M15 6.5V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h1.5" />
                    </svg>
                  </button>
                  <button disabled={busy === s.id} onClick={() => leave(s)}
                    className="flex-1 h-11 rounded-xl tint-bad text-bad text-[13px] font-semibold disabled:opacity-50">
                    Chiqish
                  </button>
                </div>
              </div>
            ) : s.my_attendance?.status && s.my_attendance.status !== 'absent' ? (
              <p className="mt-2.5 text-[12px] text-tg-hint">Qatnashdingiz: {s.my_attendance.duration_minutes} daq</p>
            ) : (
              <div className="mt-2.5 flex gap-2">
                <button
                  disabled={!open || busy === s.id || !url} onClick={() => join(s)}
                  className={`flex-1 h-12 rounded-2xl text-[14px] font-semibold flex items-center justify-center gap-2 ${
                    open && url ? 'btn-primary' : 'bg-tg-surface text-tg-hint'
                  }`}
                >
                  <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M15 10.5V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2v-3.5l5 3.5V7l-5 3.5z" />
                  </svg>
                  {busy === s.id ? 'Kirilmoqda…' : !url ? 'Havola qo‘yilmagan'
                    : open ? (p === 'jitsi' ? 'Darsga kirish' : `${prov.label} ochish`)
                      : now > end ? 'Dars tugagan' : 'Kirish yopiq'}
                </button>
                {url && (p === 'jitsi' || p === 'meet') && open && (
                  <button disabled={busy === s.id}
                    onClick={async () => {
                      haptic('medium');
                      try { await call('live_join', { sessionId: s.id }); } catch { /* davomat ixtiyoriy */ }
                      openAudioRoom({ url: p === 'meet' ? jitsiRoomUrl(s) : url, title: s.title, listenOnly: !canRun });
                      reload();
                    }}
                    className="icon-btn" style={{ height: 48, width: 48 }} aria-label="faqat tinglash" title="🎧 Tinglash">
                    🎧
                  </button>
                )}
                {url && (
                  <button onClick={() => copyLink(url)} className="icon-btn" style={{ height: 48, width: 48 }} aria-label="nusxalash">
                    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                      <rect x="9" y="9" width="11" height="11" rx="2.5" /><path d="M15 6.5V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h1.5" />
                    </svg>
                  </button>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
