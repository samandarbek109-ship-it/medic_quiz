// «Ustoz AI» — ilova ichidagi savol oynasi.
// Ataylab sodda: faqat savol yozish joyi va suhbat. Ortiqcha panel, buyruq
// ro'yxati, maslahat chiplari yo'q — foydalanuvchi yozadi, AI javob beradi.
// Ovoz: ElevenLabs (tg-ai action=tts), kalit yo'q/xato bo'lsa — brauzer TTS.
import { useCallback, useEffect, useRef, useState } from 'react';
import { call } from '../lib/api';
import { haptic, notifyHaptic, popup } from '../lib/telegram';

type Msg = { role: 'user' | 'assistant'; content: string; at: number };

const normalizeSpeech = (raw: string) => String(raw ?? '').replace(/[*_#`]/g, '').trim();

let audio: HTMLAudioElement | null = null;

/** ovozni matnga (STT) — Gemini (tg-voice), xato bo'lsa ElevenLabs Scribe */
async function listenOnce(): Promise<string> {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('Mikrofon mavjud emas');
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const rec = new MediaRecorder(stream, { mimeType: MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : '' });
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  const stopped = new Promise<void>((res) => { rec.onstop = () => res(); });
  rec.start();

  await new Promise((r) => setTimeout(r, 2600)); // 2.6 s yozib olamiz
  rec.stop();
  stream.getTracks().forEach((t) => t.stop());
  await stopped;

  const blob = new Blob(chunks, { type: 'audio/webm' });
  const b64 = await new Promise<string>((res, rej) => {
    const fr = new FileReader();
    fr.onload = () => res(String(fr.result ?? '').replace(/^data:[^,]+,/, ''));
    fr.onerror = () => rej(new Error('Ovoz o‘qilmadi'));
    fr.readAsDataURL(blob);
  });
  try {
    const r: any = await call('stt', { audioBase64: b64, mime: 'audio/webm' }, { timeoutMs: 45000 });
    return String(r?.text ?? '').trim();
  } catch {
    const r: any = await call('el_stt', { audioBase64: b64, mime: 'audio/webm' }, { timeoutMs: 45000, retry: false });
    return String(r?.text ?? '').trim();
  }
}

export default function Agent() {
  const [staff, setStaff] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  const speakSeq = useRef(0);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [msgs, busy]);

  useEffect(() => () => {
    audio?.pause();
    audio = null;
    window.speechSynthesis?.cancel();
  }, []);

  useEffect(() => {
    call<{ profile?: { role?: string } }>('me')
      .then((r) => setStaff(['admin', 'teacher'].includes(String(r?.profile?.role ?? ''))))
      .catch(() => { /* jim */ });
  }, []);

  /** ElevenLabs bilan o'qib berish; sozlanmagan/xato bo'lsa brauzer ovozi */
  const speakText = useCallback(async (raw: string) => {
    const clean = normalizeSpeech(raw);
    if (!clean) return;
    const seq = ++speakSeq.current;
    audio?.pause();
    audio = null;
    window.speechSynthesis?.cancel();
    setSpeaking(clean);
    try {
      const r: any = await call('tts', { text: clean }, { timeoutMs: 40000, retry: false });
      if (seq !== speakSeq.current) return;
      const b64 = String(r?.audioBase64 ?? '');
      if (!b64) throw new Error('ElevenLabs bo‘sh javob');
      const el = new Audio(`data:${String(r?.contentType ?? 'audio/mpeg')};base64,${b64}`);
      audio = el;
      const done = () => { if (audio === el) { audio = null; setSpeaking(null); } };
      el.onended = done;
      el.onerror = done;
      await el.play();
      return;
    } catch { /* zaxira: brauzer TTS */ }
    if (seq !== speakSeq.current) return;
    const synth = window.speechSynthesis;
    if (!synth) { setSpeaking(null); return; }
    const u = new SpeechSynthesisUtterance(clean);
    const v = (synth.getVoices?.() ?? []).find((x) => /uz|uzbek/i.test(x.lang));
    if (v) u.lang = v.lang;
    u.rate = 1;
    u.onend = () => setSpeaking(null);
    u.onerror = () => setSpeaking(null);
    synth.speak(u);
  }, []);

  const toggleSpeak = useCallback((raw: string) => {
    const clean = normalizeSpeech(raw);
    if (speaking === clean) {
      ++speakSeq.current;
      audio?.pause();
      audio = null;
      window.speechSynthesis?.cancel();
      setSpeaking(null);
      return;
    }
    haptic('light');
    speakText(raw);
  }, [speaking, speakText]);

  const ask = useCallback(async (q: string) => {
    const question = q.trim();
    if (!question || busy) return;
    setText('');
    setMsgs((prev) => [...prev, { role: 'user', content: question, at: Date.now() }]);
    setBusy(true);
    haptic('light');
    try {
      const isCmd = /(guruh|yubor|elon|e\u2019lon|xabar|eslat|so.?rovnoma|topshiriq|barcha|hammaga)/i.test(question);
      const r: any = staff && isCmd
        ? await call<any>('agent_cmd', { text: question }, { timeoutMs: 60000 })
        : await call<any>('ai_chat', { text: question }, { timeoutMs: 45000 });
      const answer = String(r?.answer ?? '…');
      setMsgs((prev) => [...prev, { role: 'assistant', content: answer, at: Date.now() }]);
      // Ovoz avtomatik chiqmaydi — faqat pastdagi 🔊 tugmasini bosganda.
      haptic('medium');
    } catch (e: any) {
      notifyHaptic('error');
      popup(e.message ?? 'AI javob bermadi');
      setMsgs((prev) => [...prev, { role: 'assistant', content: '⚠️ Javob kelmadi. Qayta urinib ko‘ring.', at: Date.now() }]);
    } finally { setBusy(false); }
  }, [busy, staff]);

  const mic = useCallback(async () => {
    if (listening || busy) return;
    setListening(true);
    haptic('medium');
    try {
      const said = await listenOnce();
      if (!said) { popup('Ovoz eshitilmadi — qayta urinib ko‘ring'); return; }
      setText(said);
      await ask(said);
    } catch (e: any) {
      notifyHaptic('error');
      popup(e.message ?? 'Ovozni yozib bo‘lmadi');
    } finally { setListening(false); }
  }, [listening, busy, ask]);

  return (
    <div className="ai-clean flex flex-col" style={{ minHeight: 'calc(100dvh - 150px)' }}>
      <div className="flex-1 space-y-2 pt-2">
        {msgs.map((m, i) => (
          <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            <div className={`agent-bubble ${m.role === 'user' ? 'mine' : ''}`}>
              {m.content}
              {m.role === 'assistant' && (
                <button
                  className={`ai-voice-btn ${speaking === normalizeSpeech(m.content) ? 'on' : ''}`}
                  onClick={() => toggleSpeak(m.content)}
                  aria-label={speaking === normalizeSpeech(m.content) ? 'ovozni to‘xtatish' : 'ovozda tinglash'}
                  title={speaking === normalizeSpeech(m.content) ? 'To‘xtatish' : 'Tinglash'}
                >
                  {speaking === normalizeSpeech(m.content) ? '⏹' : '🔊'}
                </button>
              )}
            </div>
          </div>
        ))}
        {busy && (
          <div className="flex justify-start">
            <div className="agent-bubble"><span className="typing-dots"><i /><i /><i /></span></div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      <div className="ai-clean-bar sticky bottom-0 pt-2 pb-1">
        <div className="flex items-end gap-2">
          <button onClick={mic} disabled={listening || busy}
            className={`composer-mic ${listening ? 'rec-on' : ''}`} aria-label="ovoz bilan gapirish">
            {listening ? '⏺' : (
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                <path d="M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5 11a7 7 0 0 0 14 0M12 18v3" />
              </svg>
            )}
          </button>
          <textarea
            rows={1}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); ask(text); }
            }}
            placeholder={listening ? 'Eshityapman…' : 'Savolingizni yozing…'}
            className="composer-input flex-1 resize-none"
          />
          <button
            onClick={() => ask(text)}
            disabled={busy || !text.trim()}
            className="composer-fab"
            style={{ background: 'var(--tg-accent)', color: '#fff', borderColor: 'transparent' }}
            aria-label="yuborish"
          >
            <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor">
              <path d="M3.4 20.4 21 12 3.4 3.6 3.4 10l12 2-12 2z" />
            </svg>
          </button>
        </div>
      </div>
    </div>
  );
}
