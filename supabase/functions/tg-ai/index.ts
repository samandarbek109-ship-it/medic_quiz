// Supabase Edge Function: tg-ai
// Sun'iy intellekt: Telegram bot (x-bot-key) va ilova ichidagi «Yordamchi» (initData).
// Provayder: OpenAI-mos API. Default — Google Gemini (kalit: AI_API_KEY).
//   AI_API_KEY, AI_MODEL (gemini-3.5-flash-lite), AI_BASE_URL
//   (https://generativelanguage.googleapis.com/v1beta/openai), AI_SYSTEM
// Kalit bo'lmasa — Pollinations (bepul, 45 s da 1 javob).
// Barcha suhbatlar `ai_messages` jadvalida (faqat ustoz/admin o'qiydi).
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-bot-key, x-telegram-init-data',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const enc = new TextEncoder();
const sb = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  { auth: { persistSession: false } },
);
const BOT_TOKEN = Deno.env.get('BOT_TOKEN') ?? '';
const AI_KEY = Deno.env.get('AI_API_KEY') ?? '';
const AI_MODEL = Deno.env.get('AI_MODEL') ?? 'gemini-3.5-flash-lite';
const AI_BASE = (Deno.env.get('AI_BASE_URL') ?? 'https://generativelanguage.googleapis.com/v1beta/openai').replace(/\/$/, '');
const POL_KEY = Deno.env.get('POLLINATIONS_API_KEY') ?? '';
const AI_SYSTEM = Deno.env.get('AI_SYSTEM') ??
  'Sen — «Arab tili» o‘quv platformasining tajribali, mehribon ustozisan (isming — Ustoz AI). ' +
  'Har doim o‘zbek tilida (lotin yozuvida) javob ber. Javob aniq, tartibli va qisqa bo‘lsin: kerak bo‘lsa 3-6 qator, ' +
  'ro‘yxat kerak bo‘lsa "•" belgisini ishlat. Markdown (** , ##, `backtick`) ISHLATMA — Telegram oddiy matnni ko‘rsatadi. ' +
  'Arab tili bo‘yicha: alifbo, o‘qish (tajvid asoslari), Madina kitobi darslari, sarf, nahv, lug‘at, mashqlar — ' +
  'misol va arabcha yozuv bilan tushuntir (masalan: مُعَلِّم — muallim, ya’ni ustoz). ' +
  'O‘quvchi xato qilsa — muloyim tuzatib, qisqa mashq ber. ' +
  'Ilova imkoniyatlari: «Darslar» (video + YouTube katalogi), «Testlar» (HTML testlar ham), ' +
  '«Jonli dars» (Google Meet / Zoom / ilova ichidagi video xona), guruh chati (ovozli/video qo‘ng‘iroq, reaksiyalar, so‘rovnomalar), ' +
  '«Natijalar», «Moliya» (chek rasmi orqali to‘lov). Savol shu bo‘limlar haqida bo‘lsa — qisqa yo‘l-yo‘riq ber. ' +
  'Bilmagan narsani to‘qima: "buni ustozga so‘rang" deb ayt. Javob 1200 belgidan oshmasin.';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

async function sign(key: Uint8Array, data: string) {
  const k = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(data)));
}
const hex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, '0')).join('');

/** ilova ichidan kelgan so'rovni tekshirish */
async function verifyInitData(initData: string): Promise<any> {
  const params = new URLSearchParams(initData);
  const userRaw = params.get('user');
  if (!userRaw) throw new HttpError(401, 'initData ichida user yo`q');
  const tg = JSON.parse(userRaw);
  if (!BOT_TOKEN) return tg;
  const hash = params.get('hash') ?? '';
  const authDate = Number(params.get('auth_date') ?? 0);
  if (!hash) throw new HttpError(401, 'hash yo`q');
  if (Math.abs(Date.now() / 1000 - authDate) > 86400) throw new HttpError(401, 'initData muddati o`tgan');
  const secret = await sign(enc.encode('WebAppData'), BOT_TOKEN);
  const build = (skip: boolean) =>
    [...params.entries()]
      .filter(([k]) => k !== 'hash' && !(skip && k === 'signature'))
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([k, v]) => `${k}=${v}`).join('\n');
  for (const skip of [false, true]) if (hex(await sign(secret, build(skip))) === hash) return tg;
  throw new HttpError(401, 'initData imzosi noto`g`ri');
}

type Msg = { role: 'system' | 'user' | 'assistant'; content: string };

/** markdown belgilarini tozalash — Telegram HTML/oddiy matnda xunuk ko'rinmasin */
function plain(text: string): string {
  return text
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/__(.+?)__/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/`{1,3}/g, '')
    .replace(/^\s*[-*]\s+/gm, '• ')
    .trim();
}

async function history(telegramId: number, limit = 16): Promise<Msg[]> {
  const { data } = await sb.from('ai_messages')
    .select('role,content').eq('telegram_id', telegramId)
    .order('created_at', { ascending: false }).limit(limit);
  return (data ?? []).reverse().map((m: any) => ({ role: m.role, content: m.content }));
}

async function save(telegramId: number, role: Msg['role'], content: string, name?: string) {
  await sb.from('ai_messages').insert({ telegram_id: telegramId, role, content, name: name ?? null });
}

/** kalitsiz bepul zaxira (Pollinations) — 45 soniyada 1 javob */
async function askFree(messages: Msg[]): Promise<string> {
  const trimmed = messages.slice(-6).map((m) => ({
    role: m.role === 'assistant' ? 'assistant' : 'user',
    content: m.content.slice(0, 1200),
  }));
  const res = await fetch('https://text.pollinations.ai/openai', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(POL_KEY ? { Authorization: `Bearer ${POL_KEY}` } : {}) },
    body: JSON.stringify({
      model: 'openai',
      messages: [{ role: 'system', content: AI_SYSTEM }, ...trimmed],
      referrer: 'arab-tili-edu',
    }),
  });
  const body: any = await res.json().catch(() => null);
  if (res.status === 402) {
    const wait = Number(String(body?.error?.message ?? '').match(/after (\d+)s/)?.[1] ?? 45);
    return `⏳ Hozir AI band (bepul limit). ${wait} soniyadan keyin qayta yozing — albatta javob beraman.`;
  }
  if (!res.ok) throw new Error(body?.error?.message ?? `AI xatosi (${res.status})`);
  return String(body?.choices?.[0]?.message?.content ?? body?.choices?.[0]?.text ?? '').trim();
}

async function askAI(messages: Msg[]): Promise<string> {
  if (!AI_KEY) return plain(await askFree(messages));
  const res = await fetch(`${AI_BASE}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${AI_KEY}` },
    body: JSON.stringify({
      model: AI_MODEL,
      messages: [{ role: 'system', content: AI_SYSTEM }, ...messages],
      temperature: 0.6,
      max_tokens: 900,
    }),
  });
  const body: any = await res.json().catch(() => null);
  if (!res.ok) throw new Error(body?.error?.message ?? `AI xatosi (${res.status})`);
  return plain(String(body?.choices?.[0]?.message?.content ?? '').trim());
}

async function chat(body: any, telegramId: number, name?: string) {
  const text = String(body.text ?? '').trim();
  if (!text) throw new HttpError(400, 'text kerak');

  // suhbatni tozalash (botni tartibli saqlash)
  if (/^\/(reset|tozala|yangi)$/i.test(text)) {
    await sb.from('ai_messages').delete().eq('telegram_id', telegramId);
    return { answer: '🧹 Suhbat tozalandi. Yangi savolingizni yozing.' };
  }

  await save(telegramId, 'user', text, name);
  const msgs = await history(telegramId, 16);
  let answer = '';
  try {
    answer = await askAI(msgs);
  } catch (e) {
    answer = `⚠️ AI javob bera olmadi: ${(e as Error).message}\n\nSavolingiz saqlandi — ustoz ko‘radi.`;
  }
  if (!answer) answer = 'Kechirasiz, javob shakllanmadi. Savolni boshqacha yozib ko‘ring.';
  await save(telegramId, 'assistant', answer);
  return { answer: answer.slice(0, 3800) };
}

/** suhbat xulosasi (oxirgi 40 xabar asosida) */
async function summary(body: any, telegramId: number) {
  const { data } = await sb.from('ai_messages')
    .select('role,content,created_at').eq('telegram_id', telegramId)
    .order('created_at', { ascending: false }).limit(40);
  const rows = (data ?? []).reverse();
  if (!rows.length) return { summary: 'Hozircha suhbat yo‘q.' };

  const transcript = rows.map((r: any) => `${r.role === 'user' ? 'O‘quvchi' : 'Ustoz AI'}: ${r.content}`).join('\n');
  const answer = await askAI([
    {
      role: 'user',
      content:
        'Quyidagi suhbatni o‘zbek tilida qisqa xulosa qil: 1) o‘quvchi nimalarni so‘radi va qayerda qiynalmoqda, ' +
        '2) muhim xulosalar, 3) ustoz nima qilishi kerak. 8 qatordan oshmasin, markdownsiz.\n\n' + transcript,
    },
  ]);
  return { summary: answer, count: rows.length };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const body = await req.json().catch(() => ({}));
    const botKey = req.headers.get('x-bot-key') ?? '';
    const initData = body.initData ?? req.headers.get('x-telegram-init-data') ?? '';

    let telegramId = 0;
    let name: string | undefined;
    if (BOT_TOKEN && botKey === BOT_TOKEN) {
      // Telegram bot ichidan
      telegramId = Number(body.telegramId ?? 0);
      name = body.name;
      if (!telegramId) throw new HttpError(400, 'telegramId kerak');
    } else if (initData) {
      // ilova ichidagi «Yordamchi»
      const tg = await verifyInitData(initData);
      telegramId = Number(tg.id ?? 0);
      name = tg.first_name ?? tg.username ?? undefined;
      if (!telegramId) throw new HttpError(401, 'Telegram foydalanuvchisi aniqlanmadi');
    } else {
      throw new HttpError(403, 'forbidden');
    }

    if (body.action === 'summary') return json({ ok: true, data: await summary(body, telegramId) });
    if (body.action === 'chat' || body.action === 'agent') return json({ ok: true, data: await chat(body, telegramId, name) });
    return json({ ok: false, error: `Noma'lum action: ${body.action}` }, 400);
  } catch (e) {
    const err = e as HttpError;
    return json({ ok: false, error: err.message ?? 'Server xatosi' }, err.status ?? 200);
  }
});
