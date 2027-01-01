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

/** kitobdagi sahifalar soni (pages.json: 1..23) */
export const BOOK_PAGE_MAX = 23;

export function bookPageNo(url?: string | null): number | null {
  const raw = String(url ?? '').trim();
  if (!raw) return null;
  const m = raw.match(/\/kitob\/(\d{1,3})/);
  if (m) return Number(m[1]);
  if (/^\d{1,3}$/.test(raw)) return Number(raw);
  return null;
}

/** dars sarlavhasidagi «N-dars · N-sahifa» dan sahifa raqami */
export function titlePageNo(title?: string | null): number | null {
  const m = String(title ?? '').match(/·\s*(\d{1,3})\s*[-–—]?\s*sahifa/i);
  const n = m ? Number(m[1]) : 0;
  return n > 0 ? n : null;
}

/** Darsning «Sahifa» manbasi:
 *  - book: ilovadagi kitobcha beti (pages.json, 1..23)
 *  - link: tashqi havola (masalan t.me dagi kitob rasmi) — Telegram ichida ochiladi
 *  - tg   : ustoz yuklagan rasm (tg-file orqali)
 *  - null : sahifa yo'q */
export type SahifaTarget =
  | { kind: 'book'; no: number; label: string; sub: string }
  | { kind: 'link'; url: string; label: string; sub: string }
  | { kind: 'tg'; label: string; sub: string }
  | null;

export function sahifaOf(lesson: {
  order_index?: number | null;
  title?: string | null;
  page_url?: string | null;
}): SahifaTarget {
  const pageUrl = String(lesson?.page_url ?? '').trim();
  const tPage = titlePageNo(lesson?.title);
  const curated = pageForLesson(lesson?.order_index);
  const labelOf = (n?: number | null) => (n ? `Sahifa · ${n}-bet` : 'Sahifani ochish');

  if (pageUrl.startsWith('tg:')) {
    return { kind: 'tg', label: labelOf(tPage), sub: 'Dars sahifasi · kattalashtirish mumkin' };
  }
  if (pageUrl) {
    if (/kitob\//i.test(pageUrl)) {
      const kitob = bookPageNo(pageUrl) ?? curated;
      if (kitob) return { kind: 'book', no: kitob, label: labelOf(kitob), sub: 'Kitobchadagi qoida va misollar' };
    }
    if (/^https?:\/\//i.test(pageUrl)) {
      return {
        kind: 'link', url: pageUrl, label: labelOf(tPage ?? curated),
        sub: /t\.me\//i.test(pageUrl) ? 'Kitob sahifasi · Telegram’da ochiladi' : 'Sahifani ochish',
      };
    }
  }
  /* page_url yo'q — darsga mos kitob beti (LESSON_PAGE jadvali) */
  if (curated) return { kind: 'book', no: curated, label: labelOf(tPage ?? curated), sub: 'Kitobchadagi qoida va misollar' };
  return null;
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
