// tg-me — ikkinchi Telegram bot (BOT_TOKEN_2) uchun multimodal AI yordamchi.
// Matn · rasm/stiker · ovoz/audio · hujjat (TXT/MD/JSON/CSV/PDF) qabul qiladi.
// AI: FreeModel (OpenAI-mos), hisob tasdiqlanmaguncha Gemini zaxira.
// Ovoz: ElevenLabs TTS bilan javob + Gemini/ElevenLabs Scribe orqali STT.
// Suhbat ai_messages jadvalida `bot='tg-me'` bilan saqlanadi.
// Maxfiy kalitlar faqat Supabase Secrets da saqlanadi, kodda yo'q.

const BOT = Deno.env.get('BOT_TOKEN_2') ?? '';
const MAIN = Deno.env.get('BOT_TOKEN') ?? '';
const APP = Deno.env.get('WEBAPP_URL') ?? '';
const SB_URL = (Deno.env.get('SUPABASE_URL') ?? '').replace(/\/+$/, '');
const SB_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const FN = `${SB_URL}/functions/v1`;
const HOOK_SECRET = Deno.env.get('BOT2_WEBHOOK_SECRET') ?? Deno.env.get('TG_WEBHOOK_SECRET') ?? '';

const AI_KEY = Deno.env.get('FREEMODEL_IN_API_KEY') ?? Deno.env.get('BOT2_AI_KEY') ?? '';
const AI_BASE = (Deno.env.get('BOT2_AI_BASE_URL') ?? 'https://freemodel.in/v1').replace(/\/+$/, '');
const CHAT_URL = /\/chat\/completions$/.test(AI_BASE) ? AI_BASE : `${AI_BASE}/chat/completions`;
const AI_MODEL = Deno.env.get('BOT2_AI_MODEL') ?? 'deepseek-v4.1-flash-1017';
const VISION_MODEL = Deno.env.get('BOT2_VISION_MODEL') ?? AI_MODEL;

/* Ovozni matnga o'girish, rasm tahlili va zaxira AI: mavjud Gemini kaliti */
const GEMINI_KEY = Deno.env.get('AI_API_KEY') ?? '';
const GEMINI_BASE = (Deno.env.get('GEMINI_NATIVE') ?? 'https://generativelanguage.googleapis.com/v1beta').replace(/\/+$/, '');
const GEMINI_MODEL = Deno.env.get('BOT2_STT_MODEL') ?? Deno.env.get('AI_MODEL') ?? 'gemini-2.5-flash';

const BOT_KEY = 'tg-me';
export const version = 'v34';
const MAX_B64 = 9_000_000; // ~6.7 MB fayl

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'content-type, x-telegram-bot-api-secret-token',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};

const cut = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

/** Ikkinchi bot ham yagona AI dvigatelini (model/kalit/balans) ishlatadi. */
async function tgAi(action: string, payload: Record<string, unknown>): Promise<any> {
  const r = await fetch(`${FN}/tg-ai`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-bot-key': MAIN },
    body: JSON.stringify({ ...payload, action }),
    signal: AbortSignal.timeout(180000),
  });
  const j: any = await r.json().catch(() => null);
  if (!r.ok || !j?.ok) {
    const e: any = new Error(String(j?.error ?? `tg-ai xatosi (${r.status})`));
    e.status = r.status;
    throw e;
  }
  return j.data;
}

function plain(s: string): string {
  return String(s ?? '')
    .replace(/\*\*(.+?)\*\*/g, '$1').replace(/__(.+?)__/g, '$1')
    .replace(/^#{1,6}\s+/gm, '').replace(/`{1,3}/g, '')
    .replace(/^[\s]*[-*]\s+/gm, '• ').trim();
}

/* ---------------- Telegram API ---------------- */
const api = (method: string, payload: unknown = {}, timeout = 25000) =>
  fetch(`https://api.telegram.org/bot${BOT}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(timeout),
  }).then((r) => r.json().catch(() => null) as Promise<any>).catch(() => null);

async function sendText(chatId: number, text: string, extra: Record<string, unknown> = {}) {
  const chunks: string[] = [];
  let rest = cut(plain(text), 11000);
  while (rest.length > 3800) {
    let at = rest.lastIndexOf('\n', 3800);
    if (at < 2000) at = 3800;
    chunks.push(rest.slice(0, at));
    rest = rest.slice(at).trimStart();
  }
  if (rest) chunks.push(rest);
  for (let i = 0; i < Math.min(chunks.length, 3); i++) {
    await api('sendMessage', {
      chat_id: chatId,
      text: chunks[i],
      disable_web_page_preview: true,
      ...(i === chunks.length - 1 ? extra : {}),
    });
  }
}

/** ElevenLabs orqali AI javobini ovozli xabar qilib yuborish */
async function sendVoiceReply(chatId: number, text: string, userId?: number): Promise<void> {
  try {
    const clean = plain(text).replace(/<[^>]+>/g, ' ').trim();
    if (!clean || !MAIN) return;
    const r: any = await fetch(`${FN}/tg-ai`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-bot-key': MAIN },
      body: JSON.stringify({ action: 'tts', telegramId: userId ?? chatId, text: clean.slice(0, 2400) }),
      signal: AbortSignal.timeout(60000),
    }).then((x) => x.json().catch(() => null)).catch(() => null);
    const b64 = String(r?.data?.audioBase64 ?? '');
    if (!r?.ok || !b64) {
      await logEvent(chatId, 'bot2_voice_error', cut(`tts: ${r?.error ?? 'ovoz olinmadi'}`, 260), false);
      return;
    }
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const ct = String(r?.data?.contentType ?? 'audio/mpeg');
    const ext = /wav/i.test(ct) ? 'wav' : 'mp3';
    const mkFd = (field: string) => {
      const f = new FormData();
      f.append('chat_id', String(chatId));
      f.append(field, new Blob([bytes], { type: ct }), `ai.${ext}`);
      return f;
    };
    let sent: any = await fetch(`https://api.telegram.org/bot${BOT}/sendVoice`, {
      method: 'POST', body: mkFd('voice'), signal: AbortSignal.timeout(30000),
    }).then((x) => x.json()).catch(() => null);
    let via = 'voice';
    if (!sent?.ok) {
      sent = await fetch(`https://api.telegram.org/bot${BOT}/sendAudio`, {
        method: 'POST', body: mkFd('audio'), signal: AbortSignal.timeout(30000),
      }).then((x) => x.json()).catch(() => null);
      via = 'audio';
    }
    await logEvent(chatId, 'bot2_voice', sent?.ok ? `ok · ${via}` : 'sendVoice/sendAudio xato', !!sent?.ok);
  } catch (e) {
    await logEvent(chatId, 'bot2_voice_error', cut(String(e), 260), false);
  }
}

/** Telegram faylini yuklab, base64 qaytaradi
 *  MUHIM: fayl manzili /bot<token>/file/<path> EMAS, /file/bot<token>/<path> */
async function download(fileId: string): Promise<{ b64: string; mime: string; name: string; size: number } | null> {
  const info = await api('getFile', { file_id: fileId });
  const path = info?.result?.file_path;
  if (!path) throw new Error('Telegram faylini topib bo‘lmadi');
  const size = Number(info?.result?.file_size ?? 0);
  if (size > 20 * 1024 * 1024) throw new Error('Fayl juda katta (20 MB cheklov)');
  const r = await fetch(`https://api.telegram.org/file/bot${BOT}/${path}`, { signal: AbortSignal.timeout(40000) });
  if (!r.ok) throw new Error('Telegram faylini yuklab bo‘lmadi');
  const bytes = new Uint8Array(await r.arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return { b64: btoa(bin), mime: '', name: String(path).split('/').pop() ?? 'file', size: bytes.length };
}

/* ---------------- Suhbat xotirasi (ai_messages) ---------------- */
const dbHeaders = () => ({
  apikey: SB_KEY,
  Authorization: `Bearer ${SB_KEY}`,
  'Content-Type': 'application/json',
});

async function loadHistory(key: number, limit = 14): Promise<{ role: string; content: string }[]> {
  if (!SB_URL || !SB_KEY) return [];
  try {
    const url = `${SB_URL}/rest/v1/ai_messages?bot=eq.${BOT_KEY}&telegram_id=eq.${key}` +
      `&select=role,content&order=created_at.desc&limit=${limit}`;
    const r = await fetch(url, { headers: dbHeaders(), signal: AbortSignal.timeout(10000) });
    if (!r.ok) return [];
    const rows: any[] = await r.json();
    return rows.reverse().map((m) => ({ role: m.role, content: cut(String(m.content ?? ''), 900) }));
  } catch { return []; }
}

async function saveMsg(key: number, role: string, content: string, name?: string) {
  if (!SB_URL || !SB_KEY) return;
  try {
    await fetch(`${SB_URL}/rest/v1/ai_messages`, {
      method: 'POST',
      headers: { ...dbHeaders(), Prefer: 'return=minimal' },
      body: JSON.stringify({ bot: BOT_KEY, telegram_id: key, role, content: cut(content, 4000), name: name ?? null }),
      signal: AbortSignal.timeout(10000),
    });
  } catch { /* xotira yozilmasa ham javob beraveramiz */ }
}

async function clearHistory(key: number) {
  if (!SB_URL || !SB_KEY) return;
  try {
    await fetch(`${SB_URL}/rest/v1/ai_messages?bot=eq.${BOT_KEY}&telegram_id=eq.${key}`, {
      method: 'DELETE', headers: dbHeaders(), signal: AbortSignal.timeout(10000),
    });
  } catch { /* e'tiborsiz */ }
}

async function logEvent(chatId: number, kind: string, detail: string, ok = true) {
  if (!SB_URL || !SB_KEY) return;
  try {
    await fetch(`${SB_URL}/rest/v1/bot_events`, {
      method: 'POST',
      headers: { ...dbHeaders(), Prefer: 'return=minimal' },
      body: JSON.stringify({ chat_id: chatId, kind, detail: cut(detail, 300), ok }),
      signal: AbortSignal.timeout(8000),
    });
  } catch { /* e'tiborsiz */ }
}

/* ---------------- AI provayder ---------------- */
type Part =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string } }
  | { type: 'input_audio'; input_audio: { data: string; format: string } }
  | { type: 'file'; file: { filename: string; file_data: string } };
type ApiMsg = { role: 'system' | 'user' | 'assistant'; content: string | Part[] };

const SYSTEM = Deno.env.get('BOT2_AI_SYSTEM') ??
  'Sen — «Arab tili» o‘quv platformasining multimodal AI yordamchisan. ' +
  'Har doim o‘zbek tilida (lotin yozuvida), sodda, mehribon va aniq javob ber. ' +
  'Javob 3-8 qator, tartibli; ro‘yxat uchun «•». Markdown (** , ##, backtick) ISHLATMA. ' +
  'Foydalanuvchi matn, rasm, ovoz yoki hujjat yuborishi mumkin — ularning mazmunini o‘qib, savoliga bevosita javob ber. ' +
  'Arab tili: alifbo, tajvid, Madina kitobi, sarf, nahv, lug‘at — misol bilan tushuntir. ' +
  'Platforma bo‘limlari: Darslar, Testlar, Jonli dars, So‘z o‘yinlari, Chat, Natijalar, Moliya. ' +
  'Bilmagan narsani to‘qima — «ustozga so‘rang» de. 1500 belgidan oshmasin. ' +
  'OVOZ: sen ovozli xabarlarni eshitasan, lekin ovozli javob Faqat /ovoz buyrug‘ida yuboriladi — avtomatik ovoz yubormaysan. Bajarmagan amalni (e’lon/xabar yuborish) «yuborildi/qilindi» deb yozma. ' +
  'Diniy ibora, duo-tabrik va diniy mavzularga kirishma — faqat dunyoviy til o‘rgatish. ' +
  'Rasmda matn, mashq yoki jadval bo‘lsa — uni o‘qib, kerak bo‘lsa yechib ber.';

function extractContent(body: any): string {
  const c = body?.choices?.[0]?.message?.content ?? body?.choices?.[0]?.text ?? body?.output_text ?? '';
  if (typeof c === 'string') return c.trim();
  if (Array.isArray(c)) return c.map((p: any) => (typeof p === 'string' ? p : p?.text ?? '')).join('').trim();
  return '';
}

function geminiParts(content: string | Part[]): any[] {
  if (typeof content === 'string') return [{ text: content }];
  return content.map((p): any => {
    if (p.type === 'text') return { text: p.text };
    if (p.type === 'image_url') {
      const mm = p.image_url.url.match(/^data:([^;]+);base64,(.+)$/);
      return { inline_data: { mime_type: mm?.[1] ?? 'image/jpeg', data: mm?.[2] ?? p.image_url.url } };
    }
    if (p.type === 'input_audio') {
      return { inline_data: { mime_type: `audio/${p.input_audio.format}`, data: p.input_audio.data } };
    }
    const fm = p.file.file_data.match(/^data:([^;]+);base64,(.+)$/);
    return { inline_data: { mime_type: fm?.[1] ?? 'application/pdf', data: fm?.[2] ?? '' } };
  });
}

/** Gemini native: matn, rasm, ovoz va PDF uchun ishonchli zaxira/ASOSIY provayder */
async function completeGemini(messages: ApiMsg[], maxTokens: number, temp: number): Promise<string> {
  const sys = messages.find((m) => m.role === 'system');
  const contents = messages.filter((m) => m.role !== 'system').map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: geminiParts(m.content),
  }));
  const r = await fetch(`${GEMINI_BASE}/models/${GEMINI_MODEL}:generateContent?key=${GEMINI_KEY}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...(sys ? { systemInstruction: { parts: [{ text: sys.content }] } } : {}),
      contents,
      generationConfig: { temperature: temp, maxOutputTokens: maxTokens },
    }),
    signal: AbortSignal.timeout(90000),
  });
  const out: any = await r.json().catch(() => null);
  if (!r.ok) throw new Error(out?.error?.message ?? `Gemini xatosi (${r.status})`);
  return String((out?.candidates?.[0]?.content?.parts ?? []).map((p: any) => p?.text ?? '').join('').trim());
}

/** FreeModel (OpenAI-mos); tasdiqlanmaguncha Gemini'ga o'tadi */
async function complete(messages: ApiMsg[], model = AI_MODEL, maxTokens = 1100, temp = 0.6): Promise<string> {
  let lastErr = '';
  if (AI_KEY) {
    try {
      const r = await fetch(CHAT_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${AI_KEY}` },
        body: JSON.stringify({ model, messages, temperature: temp, max_tokens: maxTokens }),
        signal: AbortSignal.timeout(90000),
      });
      const body: any = await r.json().catch(() => null);
      if (!r.ok) throw new Error(body?.error?.message ?? `AI xatosi (${r.status})`);
      const text = extractContent(body);
      if (!text) throw new Error('AI bo‘sh javob qaytardi');
      return plain(text);
    } catch (e) {
      lastErr = (e as Error)?.message ?? 'AI xatosi';
      await logEvent(0, 'bot2_ai_fallback', cut(lastErr, 220), false);
    }
  } else {
    lastErr = 'AI kaliti sozlanmagan (FREEMODEL_IN_API_KEY)';
  }
  if (GEMINI_KEY) return plain(await completeGemini(messages, maxTokens, temp));
  throw new Error(lastErr);
}

/** Rasm/hujjat uchun avval Gemini (multimodal ishlaydi), keyin OpenAI-mos */
async function completeMultimodal(messages: ApiMsg[], maxTokens = 1100, temp = 0.4): Promise<string> {
  let lastErr: unknown;
  if (GEMINI_KEY) {
    try { return plain(await completeGemini(messages, maxTokens, temp)); }
    catch (e) { lastErr = e; await logEvent(0, 'bot2_vision_fallback', cut(String(e), 220), false); }
  }
  if (AI_KEY) return await complete(messages, VISION_MODEL, maxTokens, temp);
  throw lastErr ?? new Error('Multimodal AI sozlanmagan');
}

async function askText(key: number, text: string, name?: string, telegramId = 0): Promise<string> {
  if (telegramId) {
    const data = await tgAi('ask', { telegramId, text, name });
    return String(data?.answer ?? '').trim();
  }
  const hist = await loadHistory(key);
  await saveMsg(key, 'user', text, name);
  const msgs: ApiMsg[] = [{ role: 'system', content: SYSTEM }, ...hist.map((m) => ({
    role: (m.role === 'assistant' ? 'assistant' : 'user') as 'assistant' | 'user',
    content: m.content,
  })), { role: 'user', content: text.slice(0, 8000) }];
  const answer = await complete(msgs);
  await saveMsg(key, 'assistant', answer);
  return answer;
}

/** Rasm bilan savol: Gemini native inline_data (asosiy), keyin OpenAI-mos */
async function askVision(key: number, b64: string, mime: string, caption: string, name?: string, telegramId = 0): Promise<string> {
  if (b64.length > MAX_B64) throw new Error('Rasm juda katta (6 MB dan oshmasin)');
  const question = caption || 'Rasmda nima bor? Qisqa tushuntir, matn yoki mashq bo‘lsa o‘qib ber.';
  if (telegramId) {
    const data = await tgAi('vision', { telegramId, imageBase64: b64, mime, text: question, name });
    return String(data?.answer ?? '').trim();
  }
  const hist = await loadHistory(key);
  await saveMsg(key, 'user', `[rasm] ${caption}`, name);
  const base: ApiMsg[] = [{ role: 'system', content: SYSTEM }, ...hist.map((m) => ({
    role: (m.role === 'assistant' ? 'assistant' : 'user') as 'assistant' | 'user',
    content: m.content,
  }))];
  const dataUri = `data:${mime};base64,${b64}`;
  let answer = '';
  let lastErr: unknown;
  for (const url of [dataUri, b64]) {
    try {
      answer = await completeMultimodal([...base, {
        role: 'user',
        content: [
          { type: 'text', text: question },
          { type: 'image_url', image_url: { url } },
        ],
      }], 1100, 0.4);
      break;
    } catch (e) {
      lastErr = e;
      const m = String((e as Error)?.message ?? '').toLowerCase();
      if (!/image|media|url|decode|format|unsupported|invalid|400|415/.test(m)) break;
    }
  }
  if (!answer) throw lastErr ?? new Error('Rasm tahlil qilinmadi');
  await saveMsg(key, 'assistant', answer);
  return answer;
}

/** Ovoz → matn: Gemini native, keyin ElevenLabs Scribe */
async function transcribe(b64: string, mime: string, ext = ''): Promise<string> {
  const lower = `${mime} ${ext}`.toLowerCase();
  const format = /ogg|opus/.test(lower) ? 'ogg' : /mp3|mpeg/.test(lower) ? 'mp3'
    : /wav/.test(lower) ? 'wav' : /m4a|mp4/.test(lower) ? 'mp4' : 'webm';
  const prompt =
    'Bu ovozli xabar. Uni so‘zma-so‘z matnga o‘gir (o‘zbek, arab yoki boshqa til bo‘lishi mumkin). ' +
    'Faqat transkripsiyani yoz — izoh, tarjima yoki qo‘shimcha gap yozma.';

  if (GEMINI_KEY) {
    try {
      const r = await fetch(`${GEMINI_BASE}/models/${GEMINI_MODEL}:generateContent?key=${GEMINI_KEY}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }, { inline_data: { mime_type: `audio/${format}`, data: b64 } }] }],
          generationConfig: { temperature: 0, maxOutputTokens: 1200 },
        }),
        signal: AbortSignal.timeout(60000),
      });
      const out: any = await r.json().catch(() => null);
      if (r.ok) {
        const text = String((out?.candidates?.[0]?.content?.parts ?? []).map((p: any) => p?.text ?? '').join(' ')).trim();
        if (text) return text;
      }
    } catch (e) { await logEvent(0, 'bot2_stt_fallback', cut(String(e), 200), false); }
  }
  if (MAIN) {
    const r: any = await fetch(`${FN}/tg-ai`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-bot-key': MAIN },
      body: JSON.stringify({ action: 'el_stt', telegramId: 0, audioBase64: b64, mime: `audio/${format}` }),
      signal: AbortSignal.timeout(60000),
    }).then((x) => x.json().catch(() => null)).catch(() => null);
    if (r?.ok && String(r.data?.text ?? '').trim()) return String(r.data.text).trim();
  }
  throw new Error('Ovozni matnga o‘girib bo‘lmadi — matn qilib yozib ko‘ring.');
}

/** Hujjat → matn / PDF */
async function askDocument(key: number, b64: string, mime: string, filename: string, caption: string, name?: string, telegramId = 0): Promise<string> {
  if (b64.length > MAX_B64) throw new Error('Hujjat juda katta (6 MB dan oshmasin)');
  const question = caption || 'Hujjat mazmunini o‘zbek tilida qisqa tushuntir.';
  const isText = /^text\/|json|csv|xml/i.test(mime) || /\.(txt|md|json|csv)$/i.test(filename);
  if (isText) {
    let body = '';
    try { body = decodeURIComponent(escape(atob(b64))); } catch { body = atob(b64); }
    return await askText(key, `📄 ${filename}\n\n${body.slice(0, 14000)}\n\n${question}`, name, telegramId);
  }
  const hist = await loadHistory(key);
  await saveMsg(key, 'user', `[hujjat] ${filename} ${caption}`, name);
  const base: ApiMsg[] = [{ role: 'system', content: SYSTEM }, ...hist.map((m) => ({
    role: (m.role === 'assistant' ? 'assistant' : 'user') as 'assistant' | 'user',
    content: m.content,
  }))];
  const answer = await completeMultimodal([...base, {
    role: 'user',
    content: [
      { type: 'text', text: question },
      { type: 'file', file: { filename, file_data: `data:${mime || 'application/pdf'};base64,${b64}` } },
    ],
  }], 1600, 0.4);
  await saveMsg(key, 'assistant', answer);
  return answer;
}

const kb = (isGroup: boolean) => ({
  inline_keyboard: [[
    ...(!isGroup && APP ? [{ text: '📖 Ilovani ochish', web_app: { url: APP } }] : []),
    { text: '❓ Yordam', callback_data: 'help' },
    { text: '🧹 Tozalash', callback_data: 'reset' },
  ]],
});

async function bot2SendMedia(chatId: number, data: any, kind: 'image' | 'video'): Promise<void> {
  const method = kind === 'image' ? 'sendPhoto' : 'sendVideo';
  const field = kind === 'image' ? 'photo' : 'video';
  if (data?.url) {
    const r = await api(method, { chat_id: chatId, [field]: data.url, caption: `🤖 ${data.model ?? kind}` });
    if (r?.ok) return;
  }
  if (data?.b64) {
    const bin = atob(String(data.b64).replace(/^data:[^,]+,/, ''));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const fd = new FormData();
    fd.append('chat_id', String(chatId));
    fd.append(field, new Blob([bytes], { type: data.mime || (kind === 'image' ? 'image/png' : 'video/mp4') }), kind === 'image' ? 'ai.png' : 'ai.mp4');
    fd.append('caption', `🤖 ${data.model ?? kind}`);
    const r: any = await fetch(`https://api.telegram.org/bot${BOT}/${method}`, { method: 'POST', body: fd })
      .then((x) => x.json()).catch(() => null);
    if (r?.ok) return;
  }
  await sendText(chatId, '⚠️ Tayyor media Telegramga yuborilmadi.');
}

async function bot2Receipt(msg: any, chatId: number, uid: number, caption: string): Promise<void> {
  const photo = Array.isArray(msg.photo) && msg.photo.length ? msg.photo[msg.photo.length - 1] : null;
  const doc = msg.document && /image\//.test(String(msg.document.mime_type ?? '')) ? msg.document : null;
  const fileId = String((photo ?? doc)?.file_id ?? '');
  if (!fileId) { await sendText(chatId, 'Chek rasmini yuboring.'); return; }
  const file = await download(fileId);
  if (!file) throw new Error('Chek faylini yuklab bo‘lmadi');
  const bin = atob(file.b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const ext = (file.name.split('.').pop() || 'jpg').replace(/[^a-z0-9]/gi, '');
  const path = `receipts/bot2/${uid}/${Date.now()}.${ext}`;
  const up = await fetch(`${SB_URL}/storage/v1/object/receipts/${path}`, {
    method: 'POST',
    headers: { ...dbHeaders(), 'Content-Type': file.mime || 'image/jpeg', 'x-upsert': 'true' },
    body: bytes,
  });
  if (!up.ok) throw new Error(`Chek storage xatosi (${up.status})`);
  const amount = Math.max(0, Math.round(Number(caption.replace(/\D/g, '') || 0)));
  const data = await tgAi('topup_receipt', { telegramId: uid, amount_uzs: amount, receipt_url: path, note: caption });
  // Admin/ustozlarga ham ko'rinish yuborish (agar bot ularni ochgan bo'lsa).
  try {
    const staff = await fetch(`${SB_URL}/rest/v1/profiles?select=telegram_id&or=(role.eq.admin,role.eq.teacher)`, { headers: dbHeaders() });
    const rows: any[] = await staff.json().catch(() => []);
    for (const s of rows ?? []) {
      const sid = Number(s.telegram_id);
      if (!sid) continue;
      await api('sendPhoto', { chat_id: sid, photo: fileId, caption: `🧾 AI balans cheki · ${uid}\n${caption.slice(0, 250)}` });
    }
  } catch { /* asosiy so'rov saqlandi */ }
  await sendText(chatId, `✅ AI balans cheki qabul qilindi${data?.id ? ` (${String(data.id).slice(0, 8)})` : ''}. Admin tasdiqlagach balans ochiladi.`);
}

function bot2ListedModel(models: any[], query: string): any | null {
  const q = String(query ?? '').trim().toLowerCase().replace(/^@/, '');
  if (!q) return null;
  const n = Number(q);
  if (Number.isInteger(n) && n > 0 && models[n - 1]) return models[n - 1];
  const exact = models.find((m: any) => String(m.id).toLowerCase() === q || String(m.model).toLowerCase() === q);
  if (exact) return exact;
  const partial = models.filter((m: any) => String(m.id).toLowerCase().includes(q) || String(m.label).toLowerCase().includes(q));
  return partial.length === 1 ? partial[0] : null;
}

function bot2ModelArg(raw: string, models: any[] = [], requireModel = false): { model: string; text: string } {
  let s = String(raw ?? '').trim();
  let model = '';
  const pipe = s.indexOf('|');
  if (pipe >= 0) {
    model = s.slice(0, pipe).trim().replace(/^model=/i, '');
    s = s.slice(pipe + 1).trim();
  } else {
    const m = s.match(/^model=([^\s|]+)\s*([\s\S]*)$/i);
    if (m) {
      model = m[1];
      s = m[2].trim();
    } else {
      const first = s.split(/\s+/)[0] ?? '';
      const hit = bot2ListedModel(models, first);
      if (hit && requireModel) {
        model = String(hit.id);
        s = s.slice(first.length).trim();
      }
    }
  }
  return { model, text: s.trim() };
}

/** Ikkinchi botning explicit AI buyruqlari. Oddiy xabar bu funksiyaga kirmaydi. */
async function bot2Command(msg: any, chatId: number, uid: number, text: string, caption: string): Promise<boolean> {
  const cmd = text.startsWith('/') ? text.split(/[\s@]/)[0].toLowerCase() : '';
  if (!cmd) return false;
  const rest = text.replace(/^\/\w+(@\w+)?\s*/, '').trim();
  const replied = msg.reply_to_message;
  const replyText = String(replied?.text ?? replied?.caption ?? '').trim();
  const photo = Array.isArray(msg.photo) && msg.photo.length ? msg.photo[msg.photo.length - 1] : null;
  const doc = msg.document && /image\//.test(String(msg.document.mime_type ?? '')) ? msg.document : null;
  const voice = msg.voice ?? msg.video_note ?? null;
  const commands = new Set([
    '/ai', '/vazifapro', '/modellar', '/model', '/vazifatekshir', '/tekshir', '/topshiriq', '/ovoz',
    '/balans', '/tolov', '/karta', '/yangi_rasm', '/rasm_yarat', '/yangi_video', '/video_yarat',
    '/kalit', '/default_model', '/pro_model', '/ruxsat', '/ber', '/tolovlar', '/tasdiq', '/rad',
  ]);
  if (!commands.has(cmd)) return false;

  if (cmd === '/tolov' && (photo || doc)) { await bot2Receipt(msg, chatId, uid, caption || text); return true; }
  if (cmd === '/modellar') {
    const data = await tgAi('models', { telegramId: uid });
    const models = data?.models ?? [];
    await sendText(chatId, models.length
      ? `🤖 AI modellari\n\n${models.map((m: any, i: number) => `${i + 1}. ${m.label} [${m.id}] · ${m.tier === 'pro' ? 'pullik' : 'bepul'} · ${(m.caps ?? []).join('/')}`).join('\n')}\n\n/Model MODEL_ID | savol`
      : 'Model ro‘yxati topilmadi.');
    return true;
  }
  if (cmd === '/ai' || cmd === '/vazifapro' || cmd === '/model') {
    const selected = await tgAi('models', { telegramId: uid });
    const models = selected?.models ?? [];
    const parsed = bot2ModelArg(rest, models, cmd === '/model');
    const chosen = bot2ListedModel(models, parsed.model);
    if (cmd === '/model' && !parsed.model) {
      await sendText(chatId, 'Model va savol kerak: /model MODEL_ID | savol');
      return true;
    }
    if (parsed.model && !chosen) {
      await sendText(chatId, `Model topilmadi: ${parsed.model}. /modellar ro‘yxatidan tanlang.`);
      return true;
    }
    let question = parsed.text || replyText;
    let imageB64 = '';
    let mime = 'image/jpeg';
    if (photo || doc) {
      const file = await download(String((photo ?? doc).file_id));
      if (file) { imageB64 = file.b64; mime = file.mime || 'image/jpeg'; }
    }
    if (!question && voice) {
      const file = await download(String(voice.file_id));
      if (file) question = await transcribe(file.b64, String(voice.mime_type ?? ''), file.name);
    }
    if (!question && !imageB64) { await sendText(chatId, 'Savol yozing: /ai savol · Yuqori model: /vazifapro savol'); return true; }
    if (cmd === '/model' && chosen && !chosen.caps?.includes('chat') && chosen.caps?.includes('image')) {
      const data = await tgAi('image', { telegramId: uid, text: question, model: parsed.model });
      await bot2SendMedia(chatId, data, 'image'); return true;
    }
    if (cmd === '/model' && chosen && !chosen.caps?.includes('chat') && chosen.caps?.includes('video')) {
      const data = await tgAi('video', { telegramId: uid, text: question, model: parsed.model });
      await bot2SendMedia(chatId, data, 'video'); return true;
    }
    const data = await tgAi('ask', {
      telegramId: uid, text: question, name: msg.from?.first_name,
      ...(imageB64 ? { imageBase64: imageB64, mime } : {}),
      ...(cmd === '/vazifapro' && !parsed.model ? { pro: true } : {}),
      ...(parsed.model ? { model: parsed.model } : {}),
    });
    await sendText(chatId, String(data?.answer ?? 'Javob bo‘sh'));
    return true;
  }
  if (cmd === '/topshiriq' || cmd === '/vazifatekshir' || cmd === '/tekshir') {
    const selected = await tgAi('models', { telegramId: uid });
    const parsed = bot2ModelArg(rest, selected?.models ?? [], false);
    if (parsed.model && !bot2ListedModel(selected?.models ?? [], parsed.model)) {
      await sendText(chatId, `Model topilmadi: ${parsed.model}. /modellar ro‘yxatidan tanlang.`);
      return true;
    }
    let source = parsed.text || replyText;
    let imageB64 = '';
    let mime = 'image/jpeg';
    if (photo || doc) {
      const file = await download(String((photo ?? doc).file_id));
      if (file) { imageB64 = file.b64; mime = file.mime || 'image/jpeg'; }
    }
    if (!source && voice) {
      const file = await download(String(voice.file_id));
      if (file) source = await transcribe(file.b64, String(voice.mime_type ?? ''), file.name);
    }
    if (!source && !imageB64) { await sendText(chatId, 'Tekshirish uchun vazifa matni yoki rasm yuboring.'); return true; }
    const data = await tgAi('check', {
      telegramId: uid, text: source, ...(imageB64 ? { imageBase64: imageB64, mime } : {}),
      ...(parsed.model ? { model: parsed.model } : {}),
    });
    await sendText(chatId, String(data?.answer ?? 'Tekshiruv javobi bo‘sh'));
    return true;
  }
  if (cmd === '/ovoz') {
    const spoken = rest || replyText;
    if (!spoken) { await sendText(chatId, 'O‘qiladigan matn yozing: /ovoz Matn'); return true; }
    await sendVoiceReply(chatId, spoken, uid);
    return true;
  }
  if (cmd === '/balans' || cmd === '/karta' || cmd === '/tolov' || cmd === '/tolovlar' || cmd === '/tasdiq' || cmd === '/rad' || cmd === '/ruxsat' || cmd === '/ber') {
    if (cmd === '/balans') {
      const data = await tgAi('wallet', { telegramId: uid });
      await sendText(chatId, `💳 Balans: ${Number(data?.balance_uzs ?? 0).toLocaleString('uz-UZ')} so‘m\nRuxsat: ${data?.is_allowed ? 'ochilgan' : 'yopiq'}`);
    } else if (cmd === '/karta') {
      if (rest) await tgAi('settings_set', { telegramId: uid, patch: { card: { text: rest } } });
      const data = await tgAi('card_get', { telegramId: uid });
      await sendText(chatId, data?.text ? `💳 Karta: ${data.text}` : 'Karta hali qo‘shilmagan.');
    } else if (cmd === '/tolov') {
      const amount = Math.max(0, Math.round(Number(rest.replace(/\D/g, '') || 0)));
      if (!amount) { await sendText(chatId, 'Format: /tolov 50000. So‘ng chekni /tolov izohi bilan yuboring.'); return true; }
      await tgAi('topup_request', { telegramId: uid, amount_uzs: amount });
      await sendText(chatId, `✅ ${amount} so‘mlik so‘rov yaratildi. Chek rasmini /tolov izohi bilan yuboring.`);
    } else if (cmd === '/tolovlar') {
      const data = await tgAi('topups_list', { telegramId: uid });
      await sendText(chatId, `Kutilayotgan so‘rovlar: ${(data ?? []).length}`);
    } else if (cmd === '/tasdiq' || cmd === '/rad') {
      const id = rest.split(/\s+/)[0] ?? '';
      const data = await tgAi(cmd === '/tasdiq' ? 'topup_approve' : 'topup_reject', { telegramId: uid, id });
      await sendText(chatId, cmd === '/tasdiq' ? `✅ Tasdiqlandi: ${data?.credited ?? 0} so‘m` : '✅ Rad etildi.');
    } else if (cmd === '/ruxsat') {
      const target = Number(rest.split(/\s+/)[0] ?? 0);
      const data = await tgAi('whitelist_set', { telegramId: uid, target, allowed: true });
      await sendText(chatId, `✅ ${data?.telegram_id ?? target} uchun ruxsati ochildi.`);
    } else {
      const [targetRaw, amountRaw] = rest.split(/\s+/);
      const data = await tgAi('balance_set', { telegramId: uid, target: Number(targetRaw ?? 0), amount_uzs: Number(amountRaw ?? 0), mode: 'add' });
      await sendText(chatId, `✅ Balans: ${data?.balance_uzs ?? 0} so‘m`);
    }
    return true;
  }
  if (cmd === '/kalit' || cmd === '/default_model' || cmd === '/pro_model') {
    if (cmd === '/kalit') {
      if (chatId < 0) { await sendText(chatId, '🔐 API kalitini guruhda yubormang. Shaxsiy chatda /kalit yozing.'); return true; }
      const m = rest.match(/^([a-zA-Z0-9_]+)(?:\s+|=)([\s\S]+)$/);
      if (!m) { await sendText(chatId, 'Format: /kalit google API_KALIT'); return true; }
      await tgAi('settings_set', { telegramId: uid, patch: { keys: { [m[1].toLowerCase()]: m[2].trim() } } });
      await sendText(chatId, `✅ ${m[1]} kaliti saqlandi.`);
    } else {
      await tgAi('settings_set', { telegramId: uid, patch: cmd === '/default_model' ? { defaultModel: rest } : { proModel: rest } });
      await sendText(chatId, '✅ Standart model saqlandi.');
    }
    return true;
  }
  if (cmd === '/yangi_rasm' || cmd === '/rasm_yarat' || cmd === '/yangi_video' || cmd === '/video_yarat') {
    const kind: 'image' | 'video' = cmd.includes('video') ? 'video' : 'image';
    const selected = await tgAi('models', { telegramId: uid });
    const parsed = bot2ModelArg(rest, selected?.models ?? [], true);
    if (parsed.model && !bot2ListedModel(selected?.models ?? [], parsed.model)) {
      await sendText(chatId, `Model topilmadi: ${parsed.model}. /modellar ro‘yxatidan tanlang.`);
      return true;
    }
    if (!parsed.model) parsed.model = kind === 'image' ? 'nano-banana' : 'veo-3-fast';
    if (!parsed.text) { await sendText(chatId, kind === 'image' ? 'Misol: /yangi_rasm nano-banana | tavsif' : 'Misol: /yangi_video veo-3-fast | tavsif'); return true; }
    const data = await tgAi(kind, { telegramId: uid, text: parsed.text, model: parsed.model });
    await bot2SendMedia(chatId, data, kind);
    return true;
  }
  return false;
}

async function handleMessage(msg: any) {
  const chatId = Number(msg?.chat?.id ?? 0);
  if (!chatId || msg.from?.is_bot) return;
  const isGroup = chatId < 0;
  const uid = Number(msg.from?.id ?? chatId);
  const key = isGroup ? -20_000_000_000 - Math.abs(chatId) : -10_000_000_000 - uid;
  const name = String(msg.from?.first_name ?? 'Aziz');
  const replyMarkup = kb(isGroup);
  const text = String(msg.text ?? msg.caption ?? '').trim();
  const caption = String(msg.caption ?? '').trim();
  const isCommand = text.startsWith('/');
  const repliedToBot = !!msg.reply_to_message?.from?.is_bot;
  // Ikkinchi bot ham o'zidan gapga aralashmaydi: faqat buyruq yoki botga reply.
  if (!isCommand && !repliedToBot) return;

  if (/^\/start/.test(text)) {
    await sendText(chatId,
      `Salom, ${name}! 👋\nMatn, rasm, ovoz va hujjatlarni tushunaman. Ovozli javob Faqat /ovoz buyrug‘ida.\n\n` +
      '• /ai savol — bepul AI\n• /vazifapro savol — yuqori model\n• /modellar — model ro‘yxati\n• Bot xabariga reply ham bo‘ladi',
      { reply_markup: replyMarkup });
    return;
  }
  if (/^\/(yordam|help)/.test(text)) {
    await sendText(chatId,
      'Faqat / buyruq yoki bot xabariga reply bo‘lganda javob beraman.\n/ai · /vazifapro · /modellar · /model · /vazifatekshir · /ovoz · /balans · /tolov',
      { reply_markup: replyMarkup });
    return;
  }
  if (/^\/reset/.test(text)) {
    await clearHistory(key);
    await sendText(chatId, '🧹 Suhbat xotirasi tozalandi.', { reply_markup: replyMarkup });
    return;
  }
  if (/^\/status/.test(text)) {
    await sendText(chatId,
      'Bot: faol · Oddiy AI: bepul Google modeli · Kuchli model: ruxsat/balans · Ovoz: ElevenLabs (faqat /ovoz)',
      { reply_markup: replyMarkup });
    return;
  }

  try {
    if (await bot2Command(msg, chatId, uid, text, caption)) return;
  } catch (e) {
    await sendText(chatId, `⚠️ ${(e as Error)?.message ?? 'Buyruq bajarilmadi'}`);
    return;
  }

  // Noma'lum / buyruq AI suhbati emas: unga AI javobini yubormaymiz.
  if (isCommand) {
    await sendText(chatId, 'Buyruqni tanimadim. /yordam — ro‘yxat.');
    return;
  }

  await api('sendChatAction', { chat_id: chatId, action: 'typing' });
  try {
    let answer = '';
    let prefix = '';
    const voice = msg.voice ?? msg.video_note ?? (msg.audio && !msg.audio.title ? msg.audio : null);
    const photo = Array.isArray(msg.photo) && msg.photo.length ? msg.photo[msg.photo.length - 1] : null;
    const imgDoc = msg.document && /^image\//.test(String(msg.document.mime_type ?? '')) ? msg.document : null;
    const sticker = msg.sticker && !msg.sticker.is_animated && !msg.sticker.is_video ? msg.sticker : null;
    const image = photo ?? imgDoc ?? sticker;

    if (voice?.file_id) {
      const file = await download(String(voice.file_id));
      if (!file) throw new Error('Ovoz faylini topib bo‘lmadi');
      const said = await transcribe(file.b64, String(voice.mime_type ?? ''), file.name);
      prefix = `🎙 ${cut(said, 220)}\n\n`;
      answer = await askText(key, said, name, uid);
    } else if (image?.file_id) {
      const file = await download(String(image.file_id));
      if (!file) throw new Error('Rasm faylini topib bo‘lmadi');
      answer = await askVision(key, file.b64,
        String(image.mime_type ?? (photo ? 'image/jpeg' : 'image/webp')).split(';')[0],
        caption, name, uid);
    } else if (msg.document?.file_id) {
      const file = await download(String(msg.document.file_id));
      if (!file) throw new Error('Hujjat faylini topib bo‘lmadi');
      answer = await askDocument(key, file.b64,
        String(msg.document.mime_type ?? 'application/octet-stream').split(';')[0],
        String(msg.document.file_name ?? file.name), caption, name, uid);
    } else if (caption || text) {
      answer = await askText(key, (caption || text).slice(0, 8000), name, uid);
    } else if (msg.video) {
      answer = 'Video xabarni hozircha tahlil qilmayman. Undan olingan rasm yoki ovozni yuboring — albatta o‘qib beraman.';
    } else {
      answer = 'Bu xabarni o‘qiy olmadim. Matn, rasm, ovoz yoki hujjat yuboring.';
    }

    if (!answer) answer = 'Javob shakllanmadi — savolni boshqacha yozib ko‘ring.';
    await sendText(chatId, prefix + answer, { reply_markup: replyMarkup });
    await logEvent(chatId, 'bot2_ai', 'ok', true);
  } catch (e) {
    const msgErr = (e as Error)?.message ?? 'Noma’lum xato';
    await sendText(chatId, `⚠️ ${msgErr}\n\nBoshqa formatda yoki qayta yozib ko‘ring.`, { reply_markup: replyMarkup });
    await logEvent(chatId, 'bot2_ai_error', msgErr, false);
  }
}

let booted = false;
async function boot() {
  if (booted || !BOT) return;
  booted = true;
  await Promise.all([
    api('setWebhook', {
      url: `${FN}/tg-me`,
      ...(HOOK_SECRET ? { secret_token: HOOK_SECRET } : {}),
      allowed_updates: ['message', 'edited_message', 'callback_query'],
    }),
    api('setMyName', { name: 'Arena yordamchi' }),
    api('setMyDescription', { description: 'Matn, rasm, ovoz va hujjatlarni tushunadigan AI yordamchi.' }),
    api('setMyCommands', { commands: [
      { command: 'start', description: 'Boshlash' },
      { command: 'yordam', description: 'Nimalar qila olaman' },
      { command: 'reset', description: 'Xotirani tozalash' },
      { command: 'status', description: 'Holat' },
      { command: 'ai', description: 'Bepul AI savol' },
      { command: 'vazifapro', description: 'Yuqori AI modeli' },
      { command: 'modellar', description: 'AI modellari' },
      { command: 'vazifatekshir', description: 'Vazifani tekshirish' },
      { command: 'ovoz', description: 'ElevenLabs ovozi (faqat so‘rovda)' },
      { command: 'balans', description: 'AI balans' },
      { command: 'tolov', description: 'AI balans to‘lovi' },
    ] }),
  ]);
}

export default async function handle(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const url = new URL(req.url);

  if (req.method === 'GET') {
    if (url.searchParams.has('boot')) await boot();
    return json({ ok: true, bot: Boolean(BOT), ai: Boolean(AI_KEY), gemini: Boolean(GEMINI_KEY), model: AI_MODEL, version });
  }

  if (HOOK_SECRET && (req.headers.get('x-telegram-bot-api-secret-token') ?? '') !== HOOK_SECRET) {
    return json({ ok: false, error: 'forbidden' }, 403);
  }
  const update: any = await req.json().catch(() => null);
  if (!update) return json({ ok: false, error: 'invalid json' }, 400);
  await boot();

  if (update.callback_query) {
    const cq = update.callback_query;
    const chatId = Number(cq?.message?.chat?.id ?? 0);
    const data = String(cq?.data ?? '');
    await api('answerCallbackQuery', { callback_query_id: cq.id });
    if (chatId) {
      const isGroup = chatId < 0;
      if (data === 'reset') {
        const cUid = Math.abs(Number(cq?.from?.id ?? chatId));
        await clearHistory(isGroup ? -20_000_000_000 - Math.abs(chatId) : -10_000_000_000 - cUid);
        await sendText(chatId, '🧹 Suhbat xotirasi tozalandi.', { reply_markup: kb(isGroup) });
      } else if (data === 'help') {
        await sendText(chatId,
          'Faqat / buyruq yoki bot xabariga reply bo‘lganda javob beraman.\n/ai · /vazifapro · /modellar · /model · /vazifatekshir · /ovoz · /balans · /tolov',
          { reply_markup: kb(isGroup) });
      }
    }
    return new Response('ok');
  }

  const msg = update.message ?? update.edited_message;
  if (msg) await handleMessage(msg);
  return new Response('ok');
}
