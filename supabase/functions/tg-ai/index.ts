// Supabase Edge Function: tg-ai
// Sun'iy intellekt yordamchisi (Telegram bot orqali). OpenAI-mos API (Groq / OpenAI /
// OpenRouter / Gemini-openai) bilan ishlaydi. Kalitlar Supabase secrets'da:
//   AI_API_KEY   — majburiy (masalan gsk_..., sk-..., AIza...)
//   AI_MODEL     — ixtiyoriy (default: llama-3.3-70b-versatile)
//   AI_BASE_URL  — ixtiyoriy (default: https://api.groq.com/openai/v1)
//   AI_SYSTEM    — ixtiyoriy: tizim ko'rsatmasi (o'qituvchi uslubi)
// Barcha suhbatlar `ai_messages` jadvaliga yoziladi — admin/ustoz keyin o'qiy oladi.
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-bot-key',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const sb = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  { auth: { persistSession: false } },
);
const BOT_TOKEN = Deno.env.get('BOT_TOKEN') ?? '';
const AI_KEY = Deno.env.get('AI_API_KEY') ?? '';
const AI_MODEL = Deno.env.get('AI_MODEL') ?? 'llama-3.3-70b-versatile';
const AI_BASE = (Deno.env.get('AI_BASE_URL') ?? 'https://api.groq.com/openai/v1').replace(/\/$/, '');
const POL_KEY = Deno.env.get('POLLINATIONS_API_KEY') ?? '';
const AI_SYSTEM = Deno.env.get('AI_SYSTEM') ??
  "Sen — «Arab tili» o‘quv platformasining mehribon va bilimdon ustozisan. O‘zbek tilida, qisqa va aniq javob ber. " +
  "Arab tili grammatikasi (Madina kitobi, sarf, nahv), lug‘at va o‘qish bo‘yicha yordam ber. " +
  "Ilova haqida savol bo‘lsa: darslar (YouTube darslari ham), testlar, jonli darslar, chat va to‘lov bo‘limlari borligini ayt. " +
  "Bilmagan narsangni to‘qima — «ustozdan so‘rang» deb ayt. Javob 900 belgidan oshmasin.";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

type Msg = { role: 'system' | 'user' | 'assistant'; content: string };

async function history(telegramId: number, limit = 12): Promise<Msg[]> {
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
    headers: {
      'Content-Type': 'application/json',
      ...(POL_KEY ? { Authorization: `Bearer ${POL_KEY}` } : {}),
    },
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
  const text = body?.choices?.[0]?.message?.content ?? body?.choices?.[0]?.text ?? '';
  return String(text).trim();
}

async function askAI(messages: Msg[]): Promise<string> {
  if (!AI_KEY) return askFree(messages);
  const res = await fetch(`${AI_BASE}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${AI_KEY}` },
    body: JSON.stringify({
      model: AI_MODEL,
      messages: [{ role: 'system', content: AI_SYSTEM }, ...messages],
      temperature: 0.5,
      max_tokens: 700,
    }),
  });
  const body: any = await res.json().catch(() => null);
  if (!res.ok) {
    const msg = body?.error?.message ?? `AI xatosi (${res.status})`;
    throw new Error(msg);
  }
  return String(body?.choices?.[0]?.message?.content ?? '').trim() || 'Kechirasiz, javob shakllanmadi.';
}

async function chat(body: any) {
  const telegramId = Number(body.telegramId ?? 0);
  const text = String(body.text ?? '').trim();
  if (!telegramId) throw new Error('telegramId kerak');
  if (!text) throw new Error('text kerak');

  await save(telegramId, 'user', text, body.name);
  const msgs = await history(telegramId, 12);
  let answer = '';
  try {
    answer = await askAI(msgs);
  } catch (e) {
    answer = `⚠️ AI javob bera olmadi: ${(e as Error).message}\n\nSavolingiz saqlandi — ustoz ko‘radi.`;
  }
  if (!answer) answer = 'Kechirasiz, javob shakllanmadi. Savolingizni boshqacha yozib ko‘ring.';
  await save(telegramId, 'assistant', answer);
  return { answer };
}

/** suhbat xulosasi (oxirgi 40 xabar asosida) */
async function summary(body: any) {
  const telegramId = Number(body.telegramId ?? 0);
  if (!telegramId) throw new Error('telegramId kerak');
  const { data } = await sb.from('ai_messages')
    .select('role,content,created_at').eq('telegram_id', telegramId)
    .order('created_at', { ascending: false }).limit(40);
  const rows = (data ?? []).reverse();
  if (!rows.length) return { summary: 'Hozircha suhbat yo‘q.' };

  const transcript = rows.map((r: any) => `${r.role === 'user' ? 'O‘quvchi' : 'AI'}: ${r.content}`).join('\n');
  const answer = await askAI([
    {
      role: 'user',
      content:
        'Quyidagi suhbatni o‘zbek tilida qisqa xulosa qil: 1) o‘quvchi nimalarni so‘radi, ' +
        '2) muhim xulosalar, 3) ustoz nima qilishi kerak (agar kerak bo‘lsa). 8 qatordan oshmasin.\n\n' +
        transcript,
    },
  ]);
  return { summary: answer, count: rows.length };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    // faqat bot ichidan chaqiriladi
    const key = req.headers.get('x-bot-key') ?? '';
    if (!BOT_TOKEN || key !== BOT_TOKEN) return json({ ok: false, error: 'forbidden' }, 403);

    const body = await req.json().catch(() => ({}));
    if (body.action === 'summary') return json({ ok: true, data: await summary(body) });
    if (body.action === 'chat') return json({ ok: true, data: await chat(body) });
    return json({ ok: false, error: `Noma'lum action: ${body.action}` }, 400);
  } catch (e) {
    return json({ ok: false, error: (e as Error).message ?? 'Server xatosi' }, 200);
  }
});
