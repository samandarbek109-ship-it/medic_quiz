// tg-voice — ovozli xabarni matnga o'girish (STT) Gemini orqali.
// Frontend: call('stt', { audioBase64, mime }) — initData bilan.
// Tashqi kutubxona yo'q: faqat initData imzosini tekshiramiz (telegram initData HMAC).
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-telegram-init-data',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const enc = new TextEncoder();
const BOT = Deno.env.get('BOT_TOKEN') ?? '';
const KEY = Deno.env.get('AI_API_KEY') ?? '';
const MODEL = Deno.env.get('STT_MODEL') ?? Deno.env.get('AI_MODEL') ?? 'gemini-3.5-flash-lite';
const BASE = (Deno.env.get('GEMINI_NATIVE') ?? 'https://generativelanguage.googleapis.com/v1beta').replace(/\/$/, '');

const json = (b: any, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...CORS, 'Content-Type': 'application/json' } });

async function sign(key: Uint8Array, data: string) {
  const k = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(data)));
}
const hex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, '0')).join('');

async function verify(initData: string) {
  if (!initData) throw new Error('initData yo`q');
  const params = new URLSearchParams(initData);
  if (!params.get('user')) throw new Error('user yo`q');
  if (!BOT) return; // kalit yo'q bo'lsa — tekshirmaymiz (faqat ichki ishlatish)
  const hash = params.get('hash') ?? '';
  const authDate = Number(params.get('auth_date') ?? 0);
  if (!hash) throw new Error('hash yo`q');
  if (Math.abs(Date.now() / 1000 - authDate) > 86400) throw new Error('initData eskirgan');
  const secret = await sign(enc.encode('WebAppData'), BOT);
  const build = (skip: boolean) => [...params.entries()]
    .filter(([k]) => k !== 'hash' && !(skip && k === 'signature'))
    .sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => `${k}=${v}`).join('\n');
  for (const skip of [false, true]) if (hex(await sign(secret, build(skip))) === hash) return;
  throw new Error('imzo noto`g`ri');
}

const PROMPT =
  'Bu ovozli xabar. Uni so‘zma-so‘z matnga o‘gir (o‘zbek/arab tilida bo‘lishi mumkin). ' +
  'Faqat transkripsiyani yoz — izoh, tarjima yoki qo‘shimcha gap yozma. ' +
  'Ovoz tushunarsiz bo‘lsa bo‘sh satr qaytar.';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const body = await req.json().catch(() => ({}));
    /* bot (x-bot-key) yoki ilova (initData) — ikkalasi ham qabul qilinadi */
    const botKey = req.headers.get('x-bot-key') ?? '';
    const fromBot = !!BOT && botKey === BOT;
    if (!fromBot) await verify(body.initData ?? req.headers.get('x-telegram-init-data') ?? '');
    const audio = String(body.audioBase64 ?? '').replace(/^data:[^,]+,/, '');
    const mime = String(body.mime ?? 'audio/webm').split(';')[0];
    if (!audio) throw new Error('audioBase64 kerak');
    if (audio.length > 9_000_000) throw new Error('Ovoz juda katta (3 daqiqadan oshmasin)');
    if (!KEY) throw new Error('AI kaliti sozlanmagan');

    const res = await fetch(`${BASE}/models/${MODEL}:generateContent?key=${KEY}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: PROMPT }, { inline_data: { mime_type: mime, data: audio } }] }],
        generationConfig: { temperature: 0, maxOutputTokens: 900 },
      }),
    });
    const out: any = await res.json().catch(() => null);
    if (!res.ok) {
      const msg = out?.error?.message ?? `AI xatosi (${res.status})`;
      return json({ ok: false, error: msg }, 200);
    }
    const text = (out?.candidates?.[0]?.content?.parts ?? [])
      .map((p: any) => p?.text ?? '').join(' ').trim();
    return json({ ok: true, data: { text, model: MODEL } });
  } catch (e) {
    return json({ ok: false, error: (e as Error).message ?? 'Server xatosi' }, 200);
  }
});
