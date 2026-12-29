// «Yordamchi» — ilova ichidagi AI ustoz (Telegram botni ochmasdan).
// Suhbat `ai_messages` jadvalida saqlanadi, xuddi botdagidek.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { call } from '../lib/api';
import { haptic, notifyHaptic, popup } from '../lib/telegram';

type Msg = { role: 'user' | 'assistant'; content: string; at: number };

/** ustoz/admin uchun tayyor buyruqlar */
const STAFF_IDEAS = [
  '/stat',
  '/elon Assalomu alaykum! Bugun soat 20:00 da jonli dars bo‘ladi.',
  '/xabar @username: Ertaga darsga kechikmang',
  '/sorovnoma Bugungi dars foydalimi? | Ha | Yo‘q',
];

/** bo'limlarga tez o'tish */
const SHORTCUTS = [
  { to: '/live', label: 'Jonli dars', icon: '📹' },
  { to: '/games', label: 'O‘yinlar', icon: '🎮' },
  { to: '/tests', label: 'Testlar', icon: '📝' },
  { to: '/chat', label: 'Chat', icon: '💬' },
];

const IDEAS = [
  'Arab alifbosini o‘rgatishni boshla',
  'Madina kitobi 1-dars bo‘yicha mashq ber',
  '“Kitob” so‘zining arabchasi va talaffuzi',
  'Sarf: o‘tgan zamon fe’lini tushuntir',
  'Menga 5 ta yangi so‘z va misol ber',
  'Bugungi darsimni qanday takrorlashim kerak?',
];

export default function Agent() {
  const nav = useNavigate();
  const [staff, setStaff] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const endRef = useRef<HTMLDivElement | null>(null);
  const boxRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [msgs, busy]);

  // rol: ustoz/admin bo'lsa — boshqaruv buyruqlari ham ko'rinadi
  useEffect(() => {
    call<{ profile?: { role?: string } }>('me')
      .then((r) => setStaff(['admin', 'teacher'].includes(String(r?.profile?.role ?? ''))))
      .catch(() => { /* jim */ });
  }, []);

  const ask = useCallback(async (q: string) => {
    const question = q.trim();
    if (!question || busy) return;
    setText('');
    setMsgs((prev) => [...prev, { role: 'user', content: question, at: Date.now() }]);
    setBusy(true);
    haptic('light');
    try {
      const r = await call<any>('ai_chat', { text: question });
      setMsgs((prev) => [...prev, { role: 'assistant', content: String(r?.answer ?? '…'), at: Date.now() }]);
      haptic('medium');
    } catch (e: any) {
      notifyHaptic('error');
      popup(e.message ?? 'AI javob bermadi');
      setMsgs((prev) => [...prev, { role: 'assistant', content: '⚠️ Javob kelmadi. Qayta urinib ko‘ring.', at: Date.now() }]);
    } finally { setBusy(false); }
  }, [busy]);

  return (
    <div className="flex flex-col" style={{ minHeight: 'calc(100dvh - 150px)' }}>
      <div className="agent-hero">
        <span className="agent-ic">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 3l1.9 4.6L18.5 9.5 13.9 11.4 12 16l-1.9-4.6L5.5 9.5l4.6-1.9z" />
            <path d="M18.5 15.5l.9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9z" />
          </svg>
        </span>
        <div className="min-w-0">
          <p className="text-[15px] font-semibold text-white leading-tight">Ustoz AI</p>
          <p className="text-[11.5px] text-white/80 leading-tight">Arab tili bo‘yicha 24/7 yordamchi</p>
        </div>
      </div>

      <div className="grid grid-cols-4 gap-1.5 pt-2.5">
        {SHORTCUTS.map((sc) => (
          <button key={sc.to} onClick={() => { haptic('light'); nav(sc.to); }} className="shortcut-chip">
            <span className="text-[16px] leading-none">{sc.icon}</span>
            <span className="text-[10.5px] leading-tight">{sc.label}</span>
          </button>
        ))}
      </div>

      {msgs.length === 0 && (
        <div className="pt-3 space-y-2">
          <p className="text-[12.5px] text-tg-hint px-1">
            {staff ? 'Buyruq yoki savol bering — bajaraman 👇' : 'Nimadan boshlaymiz? Quyidagilardan birini tanlang 👇'}
          </p>
          <div className="grid grid-cols-1 gap-1.5">
            {(staff ? STAFF_IDEAS : IDEAS).map((idea) => (
              <button key={idea} onClick={() => (staff && idea.startsWith('/') ? ask(idea) : setText(idea))}
                className="idea-chip">{idea}</button>
            ))}
          </div>
          {staff && (
            <p className="text-[11px] text-tg-hint px-1">
              Buyruqlar: /stat — hisobot · /elon matn · /xabar @username: matn · /sorovnoma Savol | v1 | v2
            </p>
          )}
        </div>
      )}

      <div className="flex-1 space-y-2 pt-3">
        {msgs.map((m, i) => (
          <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            <div className={`agent-bubble ${m.role === 'user' ? 'mine' : ''}`}>{m.content}</div>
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
          <textarea
            ref={boxRef}
            rows={1}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); ask(text); }
            }}
            placeholder="Savolingizni yozing…"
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
