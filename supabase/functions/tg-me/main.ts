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
export const version = 'v33';
const MAX_B64 = 9_000_000; // ~6.7 MB fayl

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'content-type, x-telegram-bot-api-secret-token',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};

const cut = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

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
async function sendVoiceReply(chatId: number, text: string): Promise<void> {
  try {
    const clean = plain(text).replace(/<[^>]+>/g, ' ').trim();
    if (clean.length < 12 || !MAIN) return;
    const r: any = await fetch(`${FN}/tg-ai`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-bot-key': MAIN },
      body: JSON.stringify({ action: 'tts', telegramId: chatId, text: clean.slice(0, 2400) }),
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
  'OVOZ: sen ovozli xabarlarni eshitasan va javobing ovozli xabar ko‘rinishida ham yuboriladi. «Ovozli xabar yubora olmayman», «faqat matnli yordamchiman» DEMA. Bajarmagan amalni (e’lon/xabar yuborish) «yuborildi/qilindi» deb yozma. ' +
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

async function askText(key: number, text: string, name?: string): Promise<string> {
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
async function askVision(key: number, b64: string, mime: string, caption: string, name?: string): Promise<string> {
  if (b64.length > MAX_B64) throw new Error('Rasm juda katta (6 MB dan oshmasin)');
  const question = caption || 'Rasmda nima bor? Qisqa tushuntir, matn yoki mashq bo‘lsa o‘qib ber.';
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
async function askDocument(key: number, b64: string, mime: string, filename: string, caption: string, name?: string): Promise<string> {
  if (b64.length > MAX_B64) throw new Error('Hujjat juda katta (6 MB dan oshmasin)');
  const question = caption || 'Hujjat mazmunini o‘zbek tilida qisqa tushuntir.';
  const isText = /^text\/|json|csv|xml/i.test(mime) || /\.(txt|md|json|csv)$/i.test(filename);
  if (isText) {
    let body = '';
    try { body = decodeURIComponent(escape(atob(b64))); } catch { body = atob(b64); }
    return await askText(key, `📄 ${filename}\n\n${body.slice(0, 14000)}\n\n${question}`, name);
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

async function handleMessage(msg: any) {
  const chatId = Number(msg?.chat?.id ?? 0);
  if (!chatId || msg.from?.is_bot) return;
  const isGroup = chatId < 0;
  const uid = Number(msg.from?.id ?? chatId);
  const key = isGroup ? -20_000_000_000 - Math.abs(chatId) : -10_000_000_000 - uid;
  const name = String(msg.from?.first_name ?? 'Aziz');
  const replyMarkup = kb(isGroup);
  const text = String(msg.text ?? '').trim();
  const caption = String(msg.caption ?? '').trim();

  if (/^\/start/.test(text)) {
    await sendText(chatId,
      `Assalomu alaykum, ${name}! 👋\nMen matn, rasm, ovoz va hujjatlarni tushunaman, ovozli ham javob beraman.\n\n` +
      '• Savol yozing yoki ovoz yuboring\n• Rasm/hujjat yuborib tushuntirish so‘rang\n• «🧹 Tozalash» — xotirani tozalaydi',
      { reply_markup: replyMarkup });
    return;
  }
  if (/^\/(yordam|help)/.test(text)) {
    await sendText(chatId,
      'Matn · rasm · ovoz · PDF/TXT yuboring — javob beraman.\nBuyruqlar: /start · /yordam · /reset · /status',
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
      `Bot: faol · Matn AI: ${AI_KEY ? 'FreeModel' : 'Gemini'} · Ovoz: ElevenLabs · Rasm/Ovoz tahlili: Gemini`,
      { reply_markup: replyMarkup });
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
      answer = await askText(key, said, name);
    } else if (image?.file_id) {
      const file = await download(String(image.file_id));
      if (!file) throw new Error('Rasm faylini topib bo‘lmadi');
      answer = await askVision(key, file.b64,
        String(image.mime_type ?? (photo ? 'image/jpeg' : 'image/webp')).split(';')[0],
        caption, name);
    } else if (msg.document?.file_id) {
      const file = await download(String(msg.document.file_id));
      if (!file) throw new Error('Hujjat faylini topib bo‘lmadi');
      answer = await askDocument(key, file.b64,
        String(msg.document.mime_type ?? 'application/octet-stream').split(';')[0],
        String(msg.document.file_name ?? file.name), caption, name);
    } else if (caption || text) {
      answer = await askText(key, (caption || text).slice(0, 8000), name);
    } else if (msg.video) {
      answer = 'Video xabarni hozircha tahlil qilmayman. Undan olingan rasm yoki ovozni yuboring — albatta o‘qib beraman.';
    } else {
      answer = 'Bu xabarni o‘qiy olmadim. Matn, rasm, ovoz yoki hujjat yuboring.';
    }

    if (!answer) answer = 'Javob shakllanmadi — savolni boshqacha yozib ko‘ring.';
    await sendText(chatId, prefix + answer, { reply_markup: replyMarkup });
    await sendVoiceReply(chatId, answer);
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
    ] }),
  ]);
}

export default async function handle(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const url = new URL(req.url);

  if (req.method === 'GET') {
    if (url.searchParams.has('boot')) await boot();
    return json({ ok: true, bot: Boolean(BOT), ai: Boolean(AI_KEY), gemini: Boolean(GEMINI_KEY), model: AI_MODEL, version: 'v32-multimodal-voice' });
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
          'Matn · rasm · ovoz · PDF/TXT yuboring — javob beraman.\nBuyruqlar: /start · /yordam · /reset · /status',
          { reply_markup: kb(isGroup) });
      }
    }
    return new Response('ok');
  }

  const msg = update.message ?? update.edited_message;
  if (msg) await handleMessage(msg);
  return new Response('ok');
}
