/* Kitobcha (1-kitob · 1–23 darslar) — qoidalar va sahifalar.
   Manba: public/book/pages.json (PDF'dan tayyorlangan), rasmlar: public/book/NN.jpg */

export type BookExample = { ar: string; uz: string };
export type BookPage = {
  order_index: number;
  title: string;
  arabic_title: string;
  qoida: string;
  examples: BookExample[];
  mashq: string;
  image_url: string;
};

/** dars raqami → kitob beti (mavzu bo‘yicha moslashtirilgan) */
export const LESSON_PAGE: Record<number, number> = {
  1: 1, 2: 1, 3: 2, 4: 10, 5: 11, 6: 4, 7: 5, 8: 9, 9: 19, 10: 13, 11: 22,
};

const KEY = 'mq_book_v1';
let memo: BookPage[] | null = null;

function fromSession(): BookPage[] | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    const list = JSON.parse(raw);
    return Array.isArray(list) && list.length ? list : null;
  } catch { return null; }
}

/** darhol (keshdan) — sahifa ochilishida kutmaslik uchun */
export function peekBook(): BookPage[] | null {
  if (memo) return memo;
  memo = fromSession();
  return memo;
}

export async function bookPages(): Promise<BookPage[]> {
  const hit = peekBook();
  if (hit) return hit;
  const res = await fetch(`${import.meta.env.BASE_URL}book/pages.json`, { cache: 'force-cache' });
  const list: BookPage[] = await res.json();
  memo = list;
  try { sessionStorage.setItem(KEY, JSON.stringify(list)); } catch { /* ignore */ }
  return list;
}

export function pageForLesson(orderIndex?: number | null): number | null {
  const n = Number(orderIndex ?? 0);
  return LESSON_PAGE[n] ?? null;
}

export const bookPageUrl = (n: number) => `${import.meta.env.BASE_URL.replace(/\/$/, '')}/kitob/${n}`;

export function bookPageNo(url?: string | null): number | null {
  const m = String(url ?? '').match(/\/kitob\/(\d{1,2})/);
  return m ? Number(m[1]) : null;
}

/* ---------------- matnni ovozga aylantirish (TTS) ---------------- */
let speaking = false;

export function ttsSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

/** matnni o‘qib beradi; qayta bosilsa to‘xtaydi */
export function speak(text: string, lang = 'ar-SA'): boolean {
  if (!ttsSupported()) return false;
  const synth = window.speechSynthesis;
  if (speaking) { synth.cancel(); speaking = false; return false; }
  const clean = String(text ?? '').replace(/[«»"“”]/g, '').trim();
  if (!clean) return false;
  const u = new SpeechSynthesisUtterance(clean);
  u.lang = lang;
  u.rate = 0.92;
  u.pitch = 1;
  const ar = synth.getVoices().find((v) => /ar/i.test(v.lang));
  if (ar) u.voice = ar;
  u.onend = () => { speaking = false; };
  u.onerror = () => { speaking = false; };
  speaking = true;
  synth.speak(u);
  return true;
}

export function stopSpeak() {
  if (ttsSupported()) { window.speechSynthesis.cancel(); speaking = false; }
}
