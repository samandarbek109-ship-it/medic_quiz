/** Ilova ichidagi jonli OVOZ xonasi + mini-pleyer.
 *  Muhim: iframe `App` darajasida turadi — sahifa almashsa ham ovoz uzilmaydi.
 *  O'quvchi = faqat tinglovchi (mikrofon o'chiq), ustoz/admin = mikrofon bilan.
 */
import { useEffect, useRef, useState } from 'react';
import { haptic } from '../lib/telegram';

export type RoomState = { url: string; title: string; listenOnly: boolean };
let current: RoomState | null = null;
let minimized = false;
const subs = new Set<() => void>();
const emit = () => { subs.forEach((f) => { try { f(); } catch { /* ignore */ } }); };

export function openAudioRoom(r: RoomState) {
  if (current && current.url === r.url) {
    minimized = false;
    emit();
    return;
  }
  current = { ...r };
  minimized = false;
  emit();
}

export function closeAudioRoom() {
  current = null;
  minimized = false;
  emit();
}

export function toggleAudioMinimize() {
  minimized = !minimized;
  emit();
}

/** boshqa sahifalardan "efirdaman" holatini bilish */
export function audioRoomUrl(): string | null {
  return current?.url ?? null;
}

function roomSrc(url: string, listenOnly: boolean): string {
  const base = String(url).split('#')[0];
  const cfg = [
    'config.startAudioOnly=true',
    'config.startWithVideoMuted=true',
    `config.startWithAudioMuted=${listenOnly ? 'true' : 'false'}`,
    'config.prejoinPageEnabled=false',
    'config.enableWelcomePage=false',
    'config.disableDeepLinking=true',
    'config.requireDisplayName=false',
    'config.toolbarButtons=["microphone","hangup","tileview","settings","raisehand"]',
  ].join('&');
  return `${base}#${cfg}`;
}

export function AudioDock() {
  const [, force] = useState(0);

  useEffect(() => {
    const f = () => force((v) => v + 1);
    subs.add(f);
    return () => { subs.delete(f); };
  }, []);

  if (!current) return null;
  const room = current;

  /* MUHIM: iframe bitta va o'sha — kichraytirishda ham YO'QOLMAYDI.
     Shu sabab sahifa almashsa ham, mini-pleyerga o'tsa ham ovoz uzilmaydi. */
  return (
    <>
      {minimized && (
        <div className="audio-mini" role="status">
          <span className="live-dot" />
          <span className="flex-1 min-w-0">
            <span className="block text-[12.5px] font-semibold truncate">{room.title}</span>
            <span className="block text-[10.5px] opacity-80">
              {room.listenOnly ? '🎧 tinglash · ovoz davom etmoqda' : '🎤 mikrofon · ovoz davom etmoqda'}
            </span>
          </span>
          <button onClick={() => { haptic('light'); toggleAudioMinimize(); }} className="audio-mini-btn">Ochish</button>
          <button onClick={() => { haptic('medium'); closeAudioRoom(); }} className="audio-mini-btn x" aria-label="chiqish">✕</button>
        </div>
      )}

      <div className={minimized ? 'audio-hidden' : 'audio-full'}>
        {!minimized && (
          <div className="audio-head">
            <span className="live-dot" />
            <span className="flex-1 min-w-0">
              <span className="block text-[13px] font-semibold truncate">{room.title}</span>
              <span className="block text-[10.5px] opacity-80">
                {room.listenOnly ? '🎧 Tinglash rejimi — mikrofon o‘chiq' : '🎤 Mikrofon yoniq · jonli ovoz'}
              </span>
            </span>
            <button onClick={() => { haptic('light'); toggleAudioMinimize(); }} className="audio-head-btn" aria-label="kichraytirish">—</button>
            <button onClick={() => { haptic('medium'); closeAudioRoom(); }} className="audio-head-btn x" aria-label="chiqish">✕</button>
          </div>
        )}
        <iframe
          title="Jonli ovoz"
          src={roomSrc(room.url, room.listenOnly)}
          allow="microphone; camera; autoplay; fullscreen; display-capture; clipboard-write"
          allowFullScreen
          className={minimized ? 'audio-iframe-hidden' : 'w-full flex-1 border-0 bg-black'}
        />
      </div>
    </>
  );
}
