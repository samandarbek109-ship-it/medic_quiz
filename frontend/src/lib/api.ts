// Supabase klienti + tg-api chaqiruvi. Hech qanday mock/demo ma'lumot yo'q.
import { getInitData } from './telegram';

const URL = (import.meta.env.VITE_SUPABASE_URL ?? '') as string;

// birinchi so'rov kechikmasin — oldindan ulanish (preconnect)
if (URL && typeof document !== 'undefined') {
  for (const rel of ['preconnect', 'dns-prefetch']) {
    const l = document.createElement('link');
    l.rel = rel;
    l.href = URL;
    l.crossOrigin = 'anonymous';
    document.head.appendChild(l);
  }
}
const KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? '') as string;

export const hasBackend = !!URL && !!KEY;

/** Telegram'ga yuklangan fayl (`tg:<file_id>`) uchun proksi havola.
 *  Brauzer file_id ni o'zi ocholmaydi — tg-file funksiyasi 302 bilan Telegram CDN'ga yo'naltiradi. */
export function tgFileUrl(lessonId: string, kind: 'video' | 'page' | 'pdf' = 'video') {
  return `${URL}/functions/v1/tg-file?lesson=${encodeURIComponent(lessonId)}&kind=${kind}`;
}

export function tgMedia(url: string | null | undefined, lessonId: string, kind: 'video' | 'page' | 'pdf' = 'video') {
  const u = String(url ?? '');
  if (!u.startsWith('tg:')) return u;
  return tgFileUrl(lessonId, kind);
}

// Supabase klienti faqat kerak bo'lganda yuklanadi (230KB chunk birinchi
// ochilishda yuklanmaydi — sahifa tezroq ochiladi).
let _sb: any = null;
export async function getSupabase() {
  if (_sb) return _sb;
  if (!hasBackend) throw new Error('Supabase sozlamalari topilmadi');
  const { createClient } = await import('@supabase/supabase-js');
  _sb = createClient(URL, KEY, { auth: { persistSession: false } });
  return _sb;
}

const FN_URL = `${URL}/functions/v1/tg-api`;
const FN_ADMIN = `${URL}/functions/v1/tg-admin`;
const FN_MANAGE = `${URL}/functions/v1/tg-manage`;
const FN_STUDY = `${URL}/functions/v1/tg-study`;
const FN_YOUTUBE = `${URL}/functions/v1/tg-youtube`;
const FN_FEED = `${URL}/functions/v1/tg-youtube-feed`;
const FN_PAY = `${URL}/functions/v1/tg-pay`;
const FN_REC = `${URL}/functions/v1/tg-rec`;
const FN_LIVE = `${URL}/functions/v1/tg-live`;
const FN_CHAT = `${URL}/functions/v1/tg-chat`;
const FN_AI = `${URL}/functions/v1/tg-ai`;
const FN_PUSH = `${URL}/functions/v1/tg-push`;

// qaysi action qaysi edge function'da
// tg-manage: jonli dars va bo'lim (modul) boshqaruvi — kichik, kam o'zgaradigan funksiya
const MANAGE_ACTIONS = new Set([
  'live_save', 'live_delete', 'module_save', 'module_delete',
  'chat_rooms', 'chat_messages', // tez, ortib boruvchi o'qish (since)
]);
// o'qish amallari: tg-manage yiqilsa tg-api'dan olinadi (chat hech qachon bo'sh qolmaydi)
const READ_FALLBACK = new Set(['chat_rooms', 'chat_messages']);
// tg-study: dars/test yuklash va reyting (kichik, tez funksiya)
const STUDY_ACTIONS = new Set(['asset_upload', 'tests_list', 'test_save', 'test_delete', 'rating', 'test_html', 'html_test_submit']);
// to'lov cheki: rasm Telegramga yuboriladi (alohida kichik funksiya)
const PAY_ACTIONS = new Set(['payment_receipt']);
// jonli dars yozuvi bo'laklari (cheklovsiz yozuv)
const REC_ACTIONS = new Set(['rec_chunk', 'rec_finish']);
// jonli darslarni rejalashtirish (provayder: jitsi/meet/zoom/youtube)
const LIVE_ACTIONS = new Set(['live_save', 'live_toggle']);
// darsni Telegram guruhga yuborish (video + qoida + kitob)
const PUSH_ACTIONS = new Set(['lesson_push']);
// chat qo'shimchalari: a'zolar, onlayn, reaksiyalar, so'rovnomalar
const CHAT_ACTIONS = new Set([
  'chat_touch', 'chat_members', 'chat_seen', 'chat_react', 'chat_reactions',
  'chat_edit', 'chat_delete', 'chat_seen_by', 'chat_read',
  'poll_create', 'poll_list', 'poll_vote',
]);
// ovoz → matn (STT) alohida kichik funksiya
const FN_VOICE = `${URL}/functions/v1/tg-voice`;
const VOICE_ACTIONS = new Set(['stt']);
// dars ichidagi quiz / flehkardlar / musobaqa ballari (kichik tez funksiya)
const FN_QUIZ = `${URL}/functions/v1/tg-quiz`;
const QUIZ_ACTIONS = new Set(['lesson_quiz', 'quiz_submit', 'cards_list', 'card_swipe', 'points_board', 'lesson_answers']);
// AI agentlar: o'quvchi murabbiyi, guruh agentlari, bosh agent
const FN_AGENT = `${URL}/functions/v1/tg-agent`;
const AGENT_ACTIONS = new Set(['agent_brief', 'agent_teams', 'agent_cmd', 'group_agent', 'agent_catalog', 'lesson_note', 'lesson_points']);
// ilova ichidagi AI yordamchi
const AI_ACTIONS = new Set(['ai_chat', 'tts', 'el_stt']);
// ustozning YouTube kanali darslari
const YT_ACTIONS = new Set(['youtube_get', 'youtube_set']);

const ADMIN_ACTIONS = new Set([
  'chat_dm_open', 'teacher_students', 'teacher_stats', 'groups_list', 'group_save', 'group_members_set', 'group_leave',
  'teacher_course_get', 'teacher_course_set', 'teacher_link_get', 'admin_teacher_link', 'invite_join',
  'modules_list', 'teacher_lessons', 'lesson_save', 'lesson_delete', 'admin_users', 'admin_set_role',
  'admin_block', 'admin_payments', 'admin_payment_review', 'admin_analytics', 'subscription_set',
  'admin_plans_get', 'admin_plans_set', 'admin_card_get', 'admin_card_set', 'admin_teachers',
  'admin_default_look_set', 'look_get', 'look_save', 'plans_get',
  'assistants_list', 'assistant_add', 'assistant_remove',
  'ad_list', 'ad_all', 'ad_save', 'ad_delete',
]);

/* ---------------- «USTOZ KABINETI» (admin uchun) ----------------
   Admin istalgan ustoz kabinetiga kiradi: `asUserId` barcha so'rovlarga
   qo'shiladi va server o'sha ustoz maydoni doirasida javob beradi.
   Faqat admin uchun — server boshqa rollarda `asUserId` ni e'tiborsiz qoldiradi. */
const AS_USER_KEY = 'mq_as_teacher';
let asUser: { id: string; name: string } | null = null;
try {
  const raw = localStorage.getItem(AS_USER_KEY);
  if (raw) asUser = JSON.parse(raw);
} catch { /* ignore */ }

export function getAsUser(): { id: string; name: string } | null { return asUser; }
export function setAsUser(next: { id: string; name: string } | null) {
  asUser = next;
  try {
    if (next) localStorage.setItem(AS_USER_KEY, JSON.stringify(next));
    else localStorage.removeItem(AS_USER_KEY);
  } catch { /* ignore */ }
}

/** bitta HTTP urinish (timeout bilan) */
async function postOnce(url: string, body: string, timeoutMs: number): Promise<any> {
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: KEY, Authorization: `Bearer ${KEY}` },
      body,
      signal: ctrl ? ctrl.signal : undefined,
    });
    const json = await res.json().catch(() => ({ ok: false, error: `Server xatosi (${res.status})` }));
    if (!json?.ok) {
      const e: any = new Error(json?.error ?? `Server xatosi (${res.status})`);
      e.fatal = true; // biznes-xato: qayta urinish/fallback kerak emas
      throw e;
    }
    return json.data;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** tg-api edge function chaqiruvi (initData bilan autentifikatsiya)
 *  - 18 s timeout: sekin tarmoqda UI abadiy "yuklanmoqda"da qotib qolmaydi
 *  - tarmoq xatosida 1 marta avtomatik qayta urinish
 *  - tg-manage'dagi action topilmasa — tg-api'ga zaxira yo'l */
export async function call<T = any>(
  action: string,
  payload: Record<string, unknown> = {},
  opts: { timeoutMs?: number; retry?: boolean } = {},
): Promise<T> {
  const initData = getInitData();
  if (!initData) throw new Error('Ilovani Telegram ichida oching');
  if (!hasBackend) throw new Error('Supabase sozlamalari topilmadi (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY)');
  const url = AGENT_ACTIONS.has(action) ? FN_AGENT
    : QUIZ_ACTIONS.has(action) ? FN_QUIZ
    : VOICE_ACTIONS.has(action) ? FN_VOICE
    : AI_ACTIONS.has(action) ? FN_AI
    : CHAT_ACTIONS.has(action) ? FN_CHAT
    : PUSH_ACTIONS.has(action) ? FN_PUSH
    : LIVE_ACTIONS.has(action) ? FN_LIVE
    : REC_ACTIONS.has(action) ? FN_REC
    : PAY_ACTIONS.has(action) ? FN_PAY
    : YT_ACTIONS.has(action) ? FN_YOUTUBE
    : STUDY_ACTIONS.has(action) ? FN_STUDY
    : MANAGE_ACTIONS.has(action) ? FN_MANAGE
      : ADMIN_ACTIONS.has(action) ? FN_ADMIN : FN_URL;
  const body = JSON.stringify({ action, initData, ...(asUser?.id ? { asUserId: asUser.id } : {}), ...payload });
  const tries = opts.retry === false ? 1 : 2;
  const timeoutMs = opts.timeoutMs ?? 18000;
  let lastErr: any = null;

  for (let i = 0; i < tries; i++) {
    try {
      return (await postOnce(url, body, timeoutMs)) as T;
    } catch (e: any) {
      lastErr = e;
      if (e?.fatal) {
        if (url !== FN_URL && (READ_FALLBACK.has(action) || /Noma'lum action|Not Found|404/i.test(e.message ?? ''))) {
          try { return (await postOnce(FN_URL, body, timeoutMs)) as T; } catch { /* asl xatoni qaytaramiz */ }
        }
        throw e;
      }
      if (i === tries - 1) break;
      await new Promise((r) => setTimeout(r, 350));
    }
  }
  if (lastErr?.name === 'AbortError') throw new Error('Server javob bermadi — internetni tekshirib, qayta urinib ko`ring');
  throw new Error(lastErr?.message && lastErr.message !== 'Failed to fetch'
    ? lastErr.message
    : 'Internet aloqasi yo`q — qayta urinib ko`ring');
}

export async function guestCatalog() {
  const supabase = await getSupabase();
  const { data: courses } = await supabase.from('courses').select('id,title,description,price_uzs').eq('is_active', true);
  const courseIds = (courses ?? []).map((c: any) => c.id);
  const { data: mods } = await supabase.from('modules').select('id,title,order_index,course_id').in('course_id', courseIds).order('order_index');
  const modIds = (mods ?? []).map((m: any) => m.id);
  /* modul topilmasa ham darslar ko‘rinadi (mehmon rejimi bo‘sh qolmasin) */
  let lessonsQuery = supabase
    .from('lessons')
    .select('id,module_id,title,description,page_url,duration_min,deadline_at,order_index,tasks(id,kind,title,deadline_at)');
  if (modIds.length) lessonsQuery = lessonsQuery.in('module_id', modIds);
  const { data: lessons, error: lessonsErr } = await lessonsQuery.order('order_index').limit(200);
  if (lessonsErr) console.warn('guestCatalog lessons:', lessonsErr.message);
  const modTitle = new Map((mods ?? []).map((m: any) => [m.id, m.title]));
  return {
    courses: courses ?? [],
    lessons: (lessons ?? []).map((l: any, i: number) => ({
      ...l, module_title: modTitle.get(l.module_id) ?? '', unlocked: true, completed: false,
      stars: 0, progress: null, tests_passed: false, overdue: false, guestIndex: i,
    })),
    total: (lessons ?? []).length,
    completed: 0,
  };
}

export function fileToBase64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] ?? '');
    r.onerror = reject;
    r.readAsDataURL(file);
  });
}

export const fmtSum = (n: number) => new Intl.NumberFormat('uz-UZ').format(n || 0) + " so'm";
export const fmtDate = (d?: string | null) =>
  d ? new Date(d).toLocaleDateString('uz-UZ', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—';
export const fmtDateTime = (d?: string | null) =>
  d ? new Date(d).toLocaleString('uz-UZ', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—';

/** «5 daqiqa oldin», «kecha 21:03» kabi — oxirgi faollik uchun */
export function timeAgo(d?: string | null): string {
  if (!d) return 'hali kirmagan';
  const t = new Date(d).getTime();
  if (Number.isNaN(t)) return '—';
  const diff = Date.now() - t;
  const min = Math.floor(diff / 60000);
  if (min < 1) return 'hozir';
  if (min < 60) return `${min} daqiqa oldin`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} soat oldin`;
  const day = Math.floor(h / 24);
  if (day === 1) return `kecha ${new Date(d).toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit' })}`;
  if (day < 7) return `${day} kun oldin`;
  return fmtDate(d);
}

/** havolani to'g'rilash: «meet.google.com/x» → «https://meet.google.com/x» */
export function fixUrl(raw?: string | null): string {
  const v = String(raw ?? '').trim();
  if (!v) return '';
  if (/^https?:\/\//i.test(v)) return v;
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+/i.test(v)) return `https://${v}`;
  return v;
}

/** Ustozning YouTube darslari (ochiq endpoint — initData kerak emas, keshlanadi) */
export type YtVideo = {
  id: string; title: string; published: string; views: number; thumb: string; url: string;
  book: number | null; lesson: number | null; page: number | null;
};
export async function youtubeFeed(force = false): Promise<{ videos: YtVideo[]; channel: any; error?: string }> {
  if (!URL) return { videos: [], channel: null, error: 'Backend sozlanmagan' };
  const res = await fetch(`${FN_FEED}${force ? '?refresh=1' : ''}`, { headers: { Accept: 'application/json' } });
  const json: any = await res.json().catch(() => null);
  if (!json) throw new Error('YouTube ro\'yxatini olib bo\'lmadi');
  return { videos: json.videos ?? [], channel: json.channel ?? null, error: json.ok ? undefined : json.error };
}

/** Tashqi tarmoqsiz avatar: rasm bo'lmasa harf bilan SVG (data-URI).
 *  Telegram WebView'da ui-avatars.com kabi tashqi so'rovlar sekinlik keltiradi. */
export function avatarUrl(name?: string | null, photo?: string | null): string {
  if (photo) return photo;
  const initial = String(name ?? 'U').trim().charAt(0).toUpperCase() || 'U';
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96">` +
    `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">` +
    `<stop offset="0" stop-color="#3d6ff5"/><stop offset="1" stop-color="#7b5cf6"/></linearGradient></defs>` +
    `<circle cx="48" cy="48" r="48" fill="url(#g)"/>` +
    `<text x="48" y="63" font-size="42" font-family="-apple-system,system-ui,Segoe UI,sans-serif" ` +
    `font-weight="700" fill="#ffffff" text-anchor="middle">${initial}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
