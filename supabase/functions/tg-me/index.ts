// tg-me — ikkinchi Telegram bot (BOT_TOKEN_2) uchun MULTIMODAL AI yordamchi.
// Matn · rasm/stiker · ovoz/audio · hujjat (TXT/MD/JSON/CSV/PDF) qabul qiladi.
// AI: OpenAI-mos chat/completions (BOT2_AI_BASE_URL + FREEMODEL_IN_API_KEY +
// BOT2_AI_MODEL). Suhbat ai_messages jadvalida `bot='tg-me'` bilan saqlanadi.
// Webhook o'zini o'zi o'rnatadi: https://<project>.supabase.co/functions/v1/tg-me
// Maxfiy kalitlar faqat Supabase Secrets da saqlanadi, kodda yo'q.

const BOT = Deno.env.get('BOT_TOKEN_2') ?? '';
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

/* Ovozni matnga o'girish: avval mavjud Gemini kaliti, bo'lmasa AI endpointning
   input_audio imkoni sinab ko'riladi. */
const GEMINI_KEY = Deno.env.get('AI_API_KEY') ?? '';
const GEMINI_BASE = (Deno.env.get('GEMINI_NATIVE') ?? 'https://generativelanguage.googleapis.com/v1beta').replace(/\/+$/, '');
const GEMINI_MODEL = Deno.env.get('BOT2_STT_MODEL') ?? Deno.env.get('AI_MODEL') ?? 'gemini-2.5-flash';

const BOT_KEY = 'tg-me';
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

const kb = (isGroup: boolean) => ({
  inline_keyboard: [
    [
      ...(!isGroup && APP ? [{ text: '📖 Ilovani ochish', web_app: { url: APP } }] : []),
      { text: '❓ Yordam', callback_data: 'help' },
      { text: '🧹 Tozalash', callback_data: 'reset' },
    ],
  ],
});

/** Telegram faylini yuklab, base64 qaytaradi */
async function download(fileId: string): Promise<{ b64: string; mime: string; name: string; size: number } | null> {
  const info = await api('getFile', { file_id: fileId });
  const path = info?.result?.file_path;
  if (!path) return null;
  const size = Number(info?.result?.file_size ?? 0);
  if (size > 20 * 1024 * 1024) throw new Error('Fayl juda katta (20 MB cheklov)');
  const r = await fetch(`https://api.telegram.org/bot${BOT}/file/${path}`, { signal: AbortSignal.timeout(40000) });
  if (!r.ok) throw new Error('Telegram faylini yuklab bo‘lmadi');
  const bytes = new Uint8Array(await r.arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return {
    b64: btoa(bin),
    mime: '',
    name: String(path).split('/').pop() ?? 'file',
    size: bytes.length,
  };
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
  'O‘zing xabar yubora olmaysan — «yuborildi», «qilindi», «e’lon qilindi» deb yozma. ' +
  'Diniy ibora, duo-tabrik va diniy mavzularga kirishma — faqat dunyoviy til o‘rgatish. ' +
  'Rasmda matn, mashq yoki jadval bo‘lsa — uni o‘qib, kerak bo‘lsa yechib ber.';

function extractContent(body: any): string {
  const c = body?.choices?.[0]?.message?.content ?? body?.choices?.[0]?.text ?? body?.output_text ?? '';
  if (typeof c === 'string') return c.trim();
  if (Array.isArray(c)) return c.map((p: any) => (typeof p === 'string' ? p : p?.text ?? '')).join('').trim();
  return '';
}

/** Zaxira: FreeModel hisobi tasdiqlanmaguncha mavjud Gemini kaliti bilan ishlash */
async function completeGemini(messages: ApiMsg[], maxTokens: number, temp: number): Promise<string> {
  const sys = messages.find((m) => m.role === 'system');
  const contents = messages.filter((m) => m.role !== 'system').map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: typeof m.content === 'string' ? [{ text: m.content }] : m.content.map((p): any => {
      if (p.type === 'text') return { text: p.text };
      if (p.type === 'image_url') {
        const mm = p.image_url.url.match(/^data:([^;]+);base64,(.+)$/);
        return mm
          ? { inline_data: { mime_type: mm[1], data: mm[2] } }
          : { inline_data: { mime_type: 'image/jpeg', data: p.image_url.url } };
      }
      if (p.type === 'input_audio') {
        return { inline_data: { mime_type: `audio/${p.input_audio.format}`, data: p.input_audio.data } };
      }
      const fm = p.file.file_data.match(/^data:([^;]+);base64,(.+)$/);
      return { inline_data: { mime_type: fm?.[1] ?? 'application/pdf', data: fm?.[2] ?? '' } };
    }),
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

/** Rasm bilan savol: OpenAI-mos image_url; ba'zi gateway'lar faqat xom base64 qabul qiladi */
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
      answer = await complete([...base, {
        role: 'user',
        content: [
          { type: 'text', text: question },
          { type: 'image_url', image_url: { url } },
        ],
      }], VISION_MODEL, 1100, 0.4);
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

/** Ovoz → matn: Gemini native, keyin AI endpointining input_audio imkoni */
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
          contents: [{ parts: [{ text: prompt }, { inline_data: { mime_type: mime || 'audio/ogg', data: b64 } }] }],
          generationConfig: { temperature: 0, maxOutputTokens: 900 },
        }),
        signal: AbortSignal.timeout(60000),
      });
      const out: any = await r.json().catch(() => null);
      if (r.ok) {
        const text = (out?.candidates?.[0]?.content?.parts ?? []).map((p: any) => p?.text ?? '').join(' ').trim();
        if (text) return text;
      }
    } catch { /* keyingi usulga o'tamiz */ }
  }

  return await complete([{
    role: 'user',
    content: [
      { type: 'text', text: prompt },
      { type: 'input_audio', input_audio: { data: b64, format } },
    ],
  }], AI_MODEL, 800, 0);
}

/** Hujjat: oddiy matnli fayllar to'g'ridan-to'g'ri, PDF esa file part sifatida */
async function askDocument(key: number, b64: string, mime: string, filename: string, caption: string, name?: string): Promise<string> {
  if (b64.length > MAX_B64) throw new Error('Hujjat juda katta (6 MB dan oshmasin)');
  const isPdf = mime === 'application/pdf' || /\.pdf$/i.test(filename);
  const isPlain = /^text\//.test(mime) || /\.(txt|md|csv|json|xml|html|css|js|ts|py|sql|log|yaml|yml)$/i.test(filename);
  const question = caption || 'Hujjat mazmunini qisqa tushuntir.';
  const hist = await loadHistory(key);
  await saveMsg(key, 'user', `[hujjat: ${filename}] ${caption}`, name);
  const base: ApiMsg[] = [{ role: 'system', content: SYSTEM }, ...hist.map((m) => ({
    role: (m.role === 'assistant' ? 'assistant' : 'user') as 'assistant' | 'user',
    content: m.content,
  }))];

  let parts: Part[];
  if (isPlain) {
    const content = new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
    parts = [{ type: 'text', text: `${question}\n\nHujjat (${filename}):\n${cut(content, 12000)}` }];
  } else if (isPdf) {
    parts = [
      { type: 'text', text: question },
      { type: 'file', file: { filename, file_data: `data:application/pdf;base64,${b64}` } },
    ];
  } else {
    throw new Error('Bu formatni o‘qiy olmayman. Rasm, ovoz, PDF yoki matnli hujjat yuboring.');
  }
  const answer = await complete([...base, { role: 'user', content: parts }]);
  await saveMsg(key, 'assistant', answer);
  return answer;
}

/* ---------------- Boot / Webhook ---------------- */
let booted = false;
async function boot() {
  if (booted || !BOT) return;
  booted = true;
  const hook: Record<string, unknown> = {
    url: `${FN}/tg-me`,
    allowed_updates: ['message', 'edited_message', 'callback_query'],
    drop_pending_updates: true,
  };
  if (HOOK_SECRET) hook.secret_token = HOOK_SECRET;
  const [me, setW] = await Promise.all([api('getMe'), api('setWebhook', hook)]);
  await Promise.all([
    api('setMyName', { name: 'Multimodal AI Yordamchi' }),
    api('setMyDescription', { description: 'Matn, rasm, ovoz va hujjatlar bilan ishlaydigan AI yordamchi.' }),
    api('setMyShortDescription', { short_description: 'Rasm, ovoz va matnni tushunadigan AI yordamchi' }),
    api('setMyCommands', { commands: [
      { command: 'start', description: 'Boshlash' },
      { command: 'yordam', description: 'Nimalar qila olaman' },
      { command: 'reset', description: 'Suhbat xotirasini tozalash' },
    ] }),
  ]);
  const wh = await api('getWebhookInfo');
  await logEvent(0, 'bot2_boot',
    `@${me?.result?.username ?? '?'} · setWebhook=${setW?.ok ? 'ok' : String(setW?.description ?? 'xato')}` +
    ` · url=${wh?.result?.url ?? '-'} · pending=${wh?.result?.pending_update_count ?? 0}`,
    Boolean(setW?.ok && wh?.result?.url));
}

/* ---------------- Update handler ---------------- */
async function handleMessage(msg: any) {
  const chatId = Number(msg?.chat?.id ?? 0);
  if (!chatId) return;
  const isGroup = chatId < 0;
  const uid = Number(msg?.from?.id ?? chatId);
  // Asosiy bot xotirasi bilan aralashmasligi uchun alohida ID maydoni + bot belgisi
  const key = isGroup ? -20_000_000_000 - Math.abs(chatId) : -10_000_000_000 - Math.abs(uid);
  const name = String(msg?.from?.first_name ?? msg?.from?.username ?? 'Aziz');
  const text = String(msg?.text ?? '').trim();
  const caption = String(msg?.caption ?? '').trim();
  const replyMarkup = kb(isGroup);

  if (/^\/(start|help|yordam|reset|tozala|yangi|status)\b/i.test(text)) {
    const cmd = text.split(/\s+/)[0].toLowerCase();
    if (cmd === '/start') {
      await sendText(chatId,
        `Assalomu alaykum, ${name}! 👋\nMen multimodal AI yordamchiman.\n\n` +
        '✍️ Matn yozing — savolingizga javob beraman\n' +
        '🖼 Rasm yuboring — matnini o‘qib, tushuntiraman\n' +
        '🎤 Ovozli xabar yuboring — tinglab, javob beraman\n' +
        '📄 Hujjat (PDF, TXT, JSON...) yuboring — mazmunini tushuntiraman\n\n' +
        'Suhbat xotirasi saqlanadi. Tozalash uchun /reset yozing.',
        { reply_markup: replyMarkup });
    } else if (cmd === '/yordam' || cmd === '/help') {
      await sendText(chatId,
        'Nimalar qila olaman:\n' +
        '• savollarga o‘zbek va arab tilida javob berish\n' +
        '• rasmdagi matn, mashq va jadvallarni o‘qish\n' +
        '• ovozli xabarni transkripsiya qilib, mazmuniga javob berish\n' +
        '• PDF va matnli hujjatlarni tushuntirish\n' +
        '• oldingi xabarlarni eslab suhbatni davom ettirish\n\n' +
        'Buyruqlar: /start · /yordam · /reset · /status',
        { reply_markup: replyMarkup });
    } else if (cmd === '/status') {
      await sendText(chatId, `🤖 Model: ${AI_MODEL}\n🎨 Ko‘rish: ${VISION_MODEL}\n💾 Xotira: ${SB_KEY ? 'yoqilgan' : 'o‘chiq'}`,
        { reply_markup: replyMarkup });
    } else {
      await clearHistory(key);
      await sendText(chatId, '🧹 Suhbat xotirasi tozalandi. Yangi savolingizni yozing.', { reply_markup: replyMarkup });
    }
    return;
  }

  await api('sendChatAction', { chat_id: chatId, action: 'typing' });

  try {
    let answer = '';
    let prefix = '';

    // 1) Ovoz / audio / video-note → transkripsiya → AI javobi
    const voice = msg.voice ?? msg.video_note ?? msg.audio
      ?? (msg.document && /^audio\//.test(String(msg.document.mime_type ?? '')) ? msg.document : null);
    if (voice?.file_id && !/^\//.test(caption)) {
      const file = await download(String(voice.file_id));
      if (!file) throw new Error('Ovoz faylini topib bo‘lmadi');
      if (file.b64.length > MAX_B64) throw new Error('Ovoz juda katta (3 daqiqadan oshmasin)');
      const mime = String(voice.mime_type ?? 'audio/ogg').split(';')[0];
      const spoken = await transcribe(file.b64, mime, file.name);
      if (!spoken) throw new Error('Ovoz tushunarsiz yoki transkripsiya qilinmadi');
      prefix = `🎤 «${cut(spoken, 260)}»\n\n`;
      answer = await askText(key, `${caption ? caption + '\n\n' : ''}${spoken}`, name);
    } else {
      // 2) Rasm / stiker / image document → vision
      const photo = Array.isArray(msg.photo) && msg.photo.length
        ? msg.photo[msg.photo.length - 1] : null;
      const imgDoc = msg.document && /^image\//.test(String(msg.document.mime_type ?? '')) ? msg.document : null;
      const sticker = msg.sticker && !msg.sticker.is_animated && !msg.sticker.is_video ? msg.sticker : null;
      const image = photo ?? imgDoc ?? sticker;
      if (image?.file_id) {
        const file = await download(String(image.file_id));
        if (!file) throw new Error('Rasm faylini topib bo‘lmadi');
        answer = await askVision(key, file.b64,
          String(image.mime_type ?? (photo ? 'image/jpeg' : 'image/webp')).split(';')[0],
          caption, name);
      } else {
        // 3) Hujjat → matn / PDF
        const doc = msg.document;
        if (doc?.file_id) {
          const file = await download(String(doc.file_id));
          if (!file) throw new Error('Hujjat faylini topib bo‘lmadi');
          answer = await askDocument(key, file.b64,
            String(doc.mime_type ?? 'application/octet-stream').split(';')[0],
            String(doc.file_name ?? file.name), caption, name);
        } else if (caption || text) {
          answer = await askText(key, (caption || text).slice(0, 8000), name);
        } else if (msg.video) {
          answer = 'Video xabarni hozircha tahlil qilmayman. Undan olingan rasm yoki ovozni yuboring — albatta o‘qib beraman.';
        } else {
          answer = 'Bu xabarni o‘qiy olmadim. Matn, rasm, ovoz yoki hujjat yuboring.';
        }
      }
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

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const url = new URL(req.url);

  if (req.method === 'GET') {
    if (url.searchParams.has('boot')) await boot();
    return json({ ok: true, bot: Boolean(BOT), ai: Boolean(AI_KEY), model: AI_MODEL, base: CHAT_URL, version: 'v30-multimodal' });
  }

  // Webhook imzosini tekshirish (TG_WEBHOOK_SECRET sozlangan bo'lsa)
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
});
