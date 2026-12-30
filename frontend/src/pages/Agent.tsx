// «Yordamchi» — ilova ichidagi AI ustoz.
// · ovozli suhbat (mikrofon → matn, javob → ovoz)
// · o'quvchi uchun shaxsiy murabbiy (natijalar, motivatsiya, eslatma)
// · ustoz/admin uchun bosh agent: guruh agentlarini boshqaradi
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { call } from '../lib/api';
import { haptic, notifyHaptic, popup } from '../lib/telegram';

type Msg = { role: 'user' | 'assistant'; content: string; at: number };

const STAFF_IDEAS = [
  'barcha guruhlarga: ertaga dars 20:00 da, kechikmang',
  'har bir guruhga motivatsiya xabari yubor',
  'so‘rovnoma: Bugungi dars foydalimi? | Ha | Yo‘q',
];

const IDEAS = [
  'Arab alifbosini o‘rgatishni boshla',
  'Madina kitobi 1-dars bo‘yicha mashq ber',
  '“Kitob” so‘zining arabchasi va talaffuzi',
  'Menga 5 ta yangi so‘z va misol ber',
  'Bugungi darsimni qanday takrorlashim kerak?',
];

/** ovozni matnga (STT) — tg-voice */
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
  const r: any = await call('stt', { audioBase64: b64, mime: 'audio/webm' }, { timeoutMs: 45000 });
  return String(r?.text ?? '').trim();
}

function speakText(text: string) {
  const synth = window.speechSynthesis;
  if (!synth) return;
  synth.cancel();
  const u = new SpeechSynthesisUtterance(text.replace(/[*_#`]/g, ''));
  const v = (synth.getVoices?.() ?? []).find((x) => /uz|uzbek/i.test(x.lang));
  if (v) u.lang = v.lang;
  u.rate = 1;
  synth.speak(u);
}

export default function Agent() {
  const nav = useNavigate();
  const [staff, setStaff] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [voice, setVoice] = useState(true);
  const [listening, setListening] = useState(false);
  const [brief, setBrief] = useState<any>(null);
  const [agents, setAgents] = useState<any>(null);
  const [agentBusy, setAgentBusy] = useState(false);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [msgs, busy]);

  useEffect(() => {
    call<{ profile?: { role?: string } }>('me')
      .then((r) => setStaff(['admin', 'teacher'].includes(String(r?.profile?.role ?? ''))))
      .catch(() => { /* jim */ });
  }, []);

  // o'quvchi uchun murabbiy xabari (bir marta ochilganda)
  useEffect(() => {
    if (staff) return;
    call<any>('agent_brief', {}, { timeoutMs: 40000 })
      .then((r) => setBrief(r))
      .catch(() => { /* jim */ });
  }, [staff]);

  // ustoz uchun guruh agentlari holati
  const loadAgents = useCallback(() => {
    call<any>('agent_catalog', {})
      .then(setAgents)
      .catch(() => { /* jim */ });
  }, []);
  useEffect(() => { if (staff) loadAgents(); }, [staff, loadAgents]);

  const ask = useCallback(async (q: string) => {
    const question = q.trim();
    if (!question || busy) return;
    setText('');
    setMsgs((prev) => [...prev, { role: 'user', content: question, at: Date.now() }]);
    setBusy(true);
    haptic('light');
    try {
      // ustoz: guruhga tegishli buyruq bo'lsa — bosh agent, aks holda oddiy ustoz AI
      const isCmd = /(guruh|yubor|elon|e\u2019lon|xabar|eslat|so.?rovnoma|topshiriq|barcha|hammaga)/i.test(question);
      const r: any = staff && isCmd
        ? await call<any>('agent_cmd', { text: question }, { timeoutMs: 60000 })
        : await call<any>('ai_chat', { text: question }, { timeoutMs: 45000 });
      const answer = String(r?.answer ?? '…');
      setMsgs((prev) => [...prev, { role: 'assistant', content: answer, at: Date.now() }]);
      if (voice) speakText(answer);
      haptic('medium');
      if (staff) loadAgents();
    } catch (e: any) {
      notifyHaptic('error');
      popup(e.message ?? 'AI javob bermadi');
      setMsgs((prev) => [...prev, { role: 'assistant', content: '⚠️ Javob kelmadi. Qayta urinib ko‘ring.', at: Date.now() }]);
    } finally { setBusy(false); }
  }, [busy, staff, voice, loadAgents]);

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

  const toggleAgents = async () => {
    setAgentBusy(true);
    try {
      const r: any = await call<any>('agent_teams', {}, { timeoutMs: 30000 });
      popup(`Agentlar tayyor: ${r?.joined ?? 0} guruhga qo‘shildi`);
      loadAgents();
    } catch (e: any) { popup(e.message); }
    finally { setAgentBusy(false); }
  };

  return (
    <div className="flex flex-col" style={{ minHeight: 'calc(100dvh - 150px)' }}>
      <div className="agent-hero">
        <span className="agent-ic">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 3l1.9 4.6L18.5 9.5 13.9 11.4 12 16l-1.9-4.6L5.5 9.5l4.6-1.9z" />
            <path d="M18.5 15.5l.9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9z" />
          </svg>
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-semibold text-white leading-tight">{staff ? 'Bosh agent' : 'Ustoz AI'}</p>
          <p className="text-[11.5px] text-white/80 leading-tight">
            {staff ? 'Buyruq bering — guruh agentlari bajaradi' : 'Murabbiy · savol, ovoz va eslatmalar'}
          </p>
        </div>
        <button onClick={() => { setVoice((v) => !v); haptic('light'); }}
          className={`voice-toggle ${voice ? 'on' : ''}`} aria-label="ovozli javob">
          {voice ? '🔊' : '🔇'}
        </button>
      </div>

      {/* o'quvchi: murabbiy kartasi */}
      {!staff && brief && (
        <div className="coach-card">
          <div className="flex items-center gap-2">
            <span className="coach-ic">🎯</span>
            <span className="text-[13.5px] font-semibold">Murabbiyim — bugungi xabar</span>
          </div>
          <p className="coach-text">{brief.text}</p>
          <div className="coach-stats">
            <span>📝 {brief.stats?.quiz ?? 0} test bali</span>
            <span>🃏 {brief.stats?.cards ?? 0} karta</span>
            <span>⭐ {brief.stats?.stars ?? 0}</span>
            <span>📚 {brief.stats?.done ?? 0}/{brief.stats?.total ?? 0} dars</span>
          </div>
          <div className="flex gap-2 mt-2">
            <button onClick={() => { haptic('light'); nav('/'); }} className="btn-primary flex-1 py-2.5 text-[13px]">
              {brief.stats?.next ? 'Keyingi darsni ochish' : 'Darslarni ko‘rish'}
            </button>
            <button onClick={() => { haptic('light'); nav('/results'); }} className="btn-ghost flex-1 py-2.5 text-[13px]">
              Natijalarim
            </button>
          </div>
        </div>
      )}

      {/* ustoz: guruh agentlari paneli */}
      {staff && (
        <div className="bot-hints">
          <p className="text-[11.5px] font-semibold text-tg-hint">🤖 Bot buyruqlari (guruhda ham ishlaydi)</p>
          <p><code>/test 4 5</code> — 4-darsdan 5 savol, tugmani bosib javob beriladi</p>
          <p><code>/natija</code> — guruh reytingi (masalan <code>/natija 4</code>)</p>
          <p><code>/sorovnoma Savol | Ha | Yo‘q</code> — tugmali so‘rovnoma (kanalda ham)</p>
          <p><code>/qoida 4</code> — 4-dars qoidalari</p>
          <p><code>/debug</code> — bot nega ishlamayapti: holatni ko‘rsatadi</p>
          <p><code>/buyruq barcha guruhlarga: …</code> — bosh agentga buyruq</p>
          <p><code>/elon | matn</code> — hamma guruhlarga e’lon</p>
        </div>
      )}

      {staff && (
        <div className="agent-panel">
          <div className="flex items-center gap-2">
            <span className="text-[13.5px] font-semibold flex-1">🤖 Guruh agentlari</span>
            <span className="text-[11.5px] text-tg-hint">
              {agents ? `${agents.withAgent}/${(agents.groups ?? []).length} guruhda` : '…'}
            </span>
            <button onClick={toggleAgents} disabled={agentBusy} className="btn-ghost px-2.5 py-1.5 text-[11.5px] disabled:opacity-50">
              {agentBusy ? '…' : 'Ulash'}
            </button>
          </div>
          <div className="agent-groups">
            {(agents?.groups ?? []).slice(0, 6).map((g: any) => (
              <span key={g.id} className={`agent-gpill ${g.hasAgent ? 'on' : ''}`}>
                {g.hasAgent ? '✓' : '•'} {g.name}
              </span>
            ))}
            {agents && (agents.groups ?? []).length === 0 && (
              <span className="text-[11.5px] text-tg-hint">Guruh yo‘q — yaratganingizda agent avtomatik qo‘shiladi.</span>
            )}
          </div>
        </div>
      )}

      {msgs.length === 0 && (
        <div className="pt-3 space-y-2">
          <p className="text-[12.5px] text-tg-hint px-1">
            {staff ? 'Nima qilishimni ayting — guruh agentlariga taqsimlayman 👇' : 'Nimadan boshlaymiz? Ovozli ham gapirishingiz mumkin 🎙'}
          </p>
          <div className="grid grid-cols-1 gap-1.5">
            {(staff ? STAFF_IDEAS : IDEAS).slice(0, 3).map((idea) => (
              <button key={idea} onClick={() => setText(idea)} className="idea-chip">{idea}</button>
            ))}
          </div>
        </div>
      )}

      <div className="flex-1 space-y-2 pt-3">
        {msgs.map((m, i) => (
          <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            <div className={`agent-bubble ${m.role === 'user' ? 'mine' : ''}`}>{m.content}</div>
            {m.role === 'assistant' && (
              <button onClick={() => speakText(m.content)} className="bubble-speak" aria-label="ovozda eshitish">🔊</button>
            )}
          </div>
        ))}
        {busy && (
          <div className="flex justify-start">
            <div className="agent-bubble"><span className="typing-dots"><i /><i /><i /></span></div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      <div className="sticky bottom-0 pt-2 pb-1 bg-tg-bg">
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
            placeholder={listening ? 'Eshityapman… gapiring' : 'Savolingizni yozing yoki mikrofonni bosing…'}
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
