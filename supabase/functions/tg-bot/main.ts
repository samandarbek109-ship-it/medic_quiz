// Supabase Edge Function: tg-bot (v9)
// Telegram bot webhook — guruh va kanallarni to'laqonli boshqarish.
//
// Guruh / kanal:
//   /test [dars] [son]   → BOSIB BELGILAYDIGAN (inline tugmali) interaktiv test
//   /natija [dars]       → guruh reytingi (quiz_answers asosida)
//   /sorovnoma savol | v1 | v2 → tugmali so'rovnoma (kanalda ham ishlaydi)
//   /qoida N             → N-dars qoidalari
//   /adminga matn        → ustozga xabar
//   /guruhlar            → bot turgan chatlar (guruh + kanal)
//   /debug               → diagnostika (nega ishlamayapti — ko'rsatadi)
//   /buyruq matn         → bosh agent (faqat admin)
//   /elon [nom] | matn   → Telegram chatlari + ilova guruhlariga e'lon (faqat admin)
//   /chiqar              → bot chatdan chiqadi (faqat admin)
//   /ai savol            → AI ustoz
//
// Shaxsiy chat: /start, /test, /natija, /chek, /hulosa, /ai, /guruhlar, /buyruq, /elon
//
// MUHIM: har ishga tushishda webhook allowed_updates bilan qayta o'rnatiladi —
// guruh/kanal yangilanishlari (message, channel_post, my_chat_member,
// callback_query, poll_answer) yetib kelmasa bot "guruhni boshqarolmaydi".
import { createClient } from 'npm:@supabase/supabase-js@2';
import { bookFor, bookText } from './book.ts';
import { RULE_Q } from './seed.ts';
import { LESSONS } from './lessons.ts';
import { cleanPayload, esc, plainText } from './tgtext.ts';

export const version = 'v29';

const BOT = Deno.env.get('BOT_TOKEN') ?? '';
const APP = Deno.env.get('WEBAPP_URL') ?? '';
const SECRET = Deno.env.get('TG_WEBHOOK_SECRET') ?? '';
const SB_URL = Deno.env.get('SUPABASE_URL') ?? '';
const FN = `${SB_URL}/functions/v1`;

const sb = createClient(SB_URL, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
});

const tgFetch = (method: string, payload: unknown) =>
  fetch(`https://api.telegram.org/bot${BOT}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  }).then((r) => r.json().catch(() => null)).catch(() => null);

/** parse xatosida teglarni tashlab, toza oddiy matn bilan qayta yuborish — xom «<b>» hech qachon ko‘rinmaydi */
function plainRetry(method: string, payload: any): any | null {
  if (!payload || typeof payload !== 'object') return null;
  const textMethods = ['sendMessage', 'sendPhoto', 'sendVideo', 'sendDocument', 'sendAnimation', 'editMessageText', 'editMessageCaption'];
  if (!textMethods.includes(method)) return null;
  const p: any = { ...payload };
  delete p.parse_mode;
  delete p.caption_parse_mode;
  let changed = false;
  for (const f of ['text', 'caption'] as const) {
    if (typeof p[f] === 'string') { p[f] = plainText(p[f]); changed = true; }
  }
  return changed ? p : null;
}

/**
 * Telegramga yuboriladigan HAR bir so‘rov avval tozalanadi (tgtext.cleanPayload):
 * HTML teglar parse_mode bilan birga keladi, bazadagi xom belgi/teglar yo‘qoladi.
 * Telegram parse‘ni rad etsa — matn teglarsiz qayta yuboriladi.
 */
const api = async (method: string, payload: unknown): Promise<any> => {
  const clean = cleanPayload(method, payload);
  let r: any = await tgFetch(method, clean);
  if (r && r.ok === false && /parse|entit/i.test(String(r.description ?? ''))) {
    const retry = plainRetry(method, clean);
    if (retry) {
      const r2: any = await tgFetch(method, retry);
      if (r2?.ok) r = r2;
    }
  }
  return r;
};

/** Har bir muhim qadamni bazaga yozamiz — "yuborildi" degan gap tekshiriladigan bo'lsin. */
const logEvt = (chatId: number | string | null, kind: string, detail: string, ok = true) => {
  sb.from('bot_events')
    .insert({ chat_id: Number(chatId) || null, kind, detail: String(detail).slice(0, 600), ok })
    .then(() => {}, () => {});
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const cut = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
const fmtSom = (n: number) => n.toLocaleString('uz-UZ').replace(/,/g, ' ');

/** tg-ai funksiyasini chaqirish */
async function ai(action: 'chat' | 'summary', payload: Record<string, unknown>): Promise<string | null> {
  try {
    const r = await fetch(`${FN}/tg-ai`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-bot-key': BOT },
      body: JSON.stringify({ action, ...payload }),
    });
    const j: any = await r.json().catch(() => null);
    if (!j?.ok) return null;
    return action === 'chat' ? String(j.data?.answer ?? '') : String(j.data?.summary ?? '');
  } catch { return null; }
}

/** tg-agent funksiyasi (bosh agent, dars qoidalari, ilova guruhlari) */
async function agentCall(action: string, payload: Record<string, unknown>): Promise<any> {
  try {
    const r = await fetch(`${FN}/tg-agent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-bot-key': BOT },
      body: JSON.stringify({ action, ...payload }),
    });
    const j: any = await r.json().catch(() => null);
    return j?.ok ? j.data : null;
  } catch { return null; }
}

/* ============================================================
   MULTIMODAL: rasm · ovoz · rasm chizish · diagramma
   ============================================================ */

/** tg-ai ga istalgan action bilan murojaat (ok/xato ikkalasi qaytadi) */
async function aiX(action: string, payload: Record<string, unknown>): Promise<{ ok: boolean; data?: any; error?: string }> {
  try {
    const r = await fetch(`${FN}/tg-ai`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-bot-key': BOT },
      body: JSON.stringify({ action, ...payload }),
    });
    const j: any = await r.json().catch(() => null);
    if (j?.ok) return { ok: true, data: j.data };
    return { ok: false, error: cut(String(j?.error ?? `AI xatosi (${r.status})`), 200) };
  } catch (e) { return { ok: false, error: cut(String(e), 200) }; }
}

/** Telegram faylini yuklab olish: getFile → bytes (katta fayllar rad etiladi) */
async function tgDownload(fileId: string, maxBytes = 6_000_000): Promise<{ bytes: Uint8Array; mime: string; path: string } | null> {
  try {
    const f: any = await api('getFile', { file_id: fileId });
    const fp = String(f?.result?.file_path ?? '');
    if (!fp) return null;
    const r = await fetch(`https://api.telegram.org/bot${BOT}/${fp}`);
    if (!r.ok) return null;
    const buf = new Uint8Array(await r.arrayBuffer());
    if (!buf.length || buf.length > maxBytes) return null;
    return { bytes: buf, mime: String(r.headers.get('content-type') ?? '').split(';')[0], path: fp };
  } catch { return null; }
}

/** Uint8Array → base64 (katta massivlarda ham xavfsiz) */
function b64of(bytes: Uint8Array): string {
  let out = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    out += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(out);
}

/** rasmni multipart orqali yuborish (URL emas — o'zimiz yuklaymiz, ishonchli) */
async function sendPhotoBytes(chatId: number, bytes: Uint8Array, mime: string, caption: string, replyTo?: number): Promise<boolean> {
  try {
    const fd = new FormData();
    fd.append('chat_id', String(chatId));
    fd.append('caption', cut(caption, 1000));
    if (replyTo) {
      fd.append('reply_to_message_id', String(replyTo));
      fd.append('allow_sending_without_reply', 'true');
    }
    fd.append('photo', new Blob([bytes], { type: mime || 'image/png' }), mime === 'image/jpeg' ? 'rasm.jpg' : 'rasm.png');
    const r: any = await fetch(`https://api.telegram.org/bot${BOT}/sendPhoto`, { method: 'POST', body: fd })
      .then((x) => x.json()).catch(() => null);
    return !!r?.ok;
  } catch { return false; }
}

/** foydalanuvchi so'rovlari orasidagi minimal tanaffus (flood himoyasi) */
const AI_CD = new Map<string, number>();
function tooSoon(key: string, ms = 4000): number {
  const t = AI_CD.get(key) ?? 0;
  const left = ms - (Date.now() - t);
  return left > 0 ? left : 0;
}
function markAiUse(key: string) { AI_CD.set(key, Date.now()); }

/** AI uchun kunlik +1 ball (o'quvchi AI dan foydalansa — rag'bat) */
async function awardStudyPoint(telegramId: number, kind: string, refId: string, points = 1): Promise<boolean> {
  try {
    if (!telegramId) return false;
    const { data: prof } = await sb.from('profiles').select('id,role').eq('telegram_id', telegramId).maybeSingle();
    if (!prof?.id) return false;
    const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
    const { data: dup } = await sb.from('study_points').select('id')
      .eq('student_id', prof.id).eq('kind', kind).eq('ref_id', refId).gte('created_at', since).limit(1).maybeSingle();
    if (dup) return false;
    await sb.from('study_points').insert({ student_id: prof.id, kind, ref_id: refId, points });
    return true;
  } catch { return false; }
}

/** 🖼 RASM TUSHUNISH — rasmni AI ga ko'rsatib savolga javob beradi */
async function visionAnswer(
  chatId: number, fromId: number, name: string | undefined,
  fileId: string, prompt: string,
  opts?: { replyTo?: number; keyboard?: any; classifyReceipt?: boolean },
): Promise<boolean> {
  const rp: any = opts?.replyTo
    ? { reply_to_message_id: opts.replyTo, allow_sending_without_reply: true }
    : {};
  const waitV = tooSoon(`v${fromId || chatId}`, 4000);
  if (waitV) {
    await api('sendMessage', { chat_id: chatId, text: `⏳ ${Math.ceil(waitV / 1000)} soniya — oldingi rasm tekshirilmoqda.`, ...rp });
    return false;
  }
  markAiUse(`v${fromId || chatId}`);
  await api('sendChatAction', { chat_id: chatId, action: 'typing' });
  const f = await tgDownload(fileId, 6_000_000);
  if (!f) {
    await api('sendMessage', {
      chat_id: chatId,
      text: '🖼 Rasmni yuklab olmadim (juda katta yoki eskirgan). Qayta yuborib ko‘ring.',
      ...rp,
    });
    return false;
  }
  const mime = /^image\//.test(f.mime) ? f.mime : (/\.png$/i.test(f.path) ? 'image/png' : 'image/jpeg');
  const res = await aiX('vision', {
    telegramId: fromId || chatId,
    name: name ?? 'O‘quvchi',
    text: prompt || 'Bu rasmda nima bor? Qisqa va aniq tushuntir.',
    imageBase64: b64of(f.bytes),
    mime,
    classify: opts?.classifyReceipt ? 'receipt' : '',
  });
  const rawAns = res.ok ? String(res.data?.answer ?? '').trim() : '';
  /* 🧾 rasm to‘lov cheki bo‘lib chiqdi — AI javobini ko‘rsatmaymiz, chekni ustozga yuboramiz */
  if (opts?.classifyReceipt && /^receipt\b/i.test(rawAns)) {
    const prof = await profileOf(fromId || 0);
    await handleReceipt({ photo: [{ file_id: fileId }], caption: prompt || '', from: { id: fromId } }, chatId, prof, true);
    logEvt(chatId, 'receipt', 'AI tasdiqladi (rasm)');
    return true;
  }
  const answer = rawAns;
  await api('sendMessage', {
    chat_id: chatId,
    text: answer
      ? cut(answer, 3600)
      : `🖼 Rasmni ko‘rdim, lekin javob chiqmadi${res.error ? `: ${cut(String(res.error), 160)}` : ''}. Savolni yozib qayta yuboring.`,
    ...rp,
    ...(opts?.keyboard ? { reply_markup: opts.keyboard } : {}),
    disable_web_page_preview: true,
  });
  if (answer) await awardStudyPoint(fromId, 'ai', 'vision');
  logEvt(chatId, 'vision', cut(prompt || 'rasm', 80), !!answer);
  return !!answer;
}

/** 🎤 OVOZ → MATN (STT) */
async function transcribeAudio(fileId: string): Promise<string> {
  const f = await tgDownload(fileId, 8_000_000);
  if (!f) return '';
  const mime = /^audio\//.test(f.mime)
    ? f.mime
    : (/\.oga$|\.ogg$/i.test(f.path) ? 'audio/ogg'
      : /\.mp3$/i.test(f.path) ? 'audio/mpeg'
        : /\.m4a$|\.mp4$/i.test(f.path) ? 'audio/mp4'
          : /\.wav$/i.test(f.path) ? 'audio/wav' : 'audio/ogg');
  const res = await aiX('stt', { telegramId: 0, audioBase64: b64of(f.bytes), mime });
  return res.ok ? String(res.data?.text ?? '').trim() : '';
}

/** 🎤 OVOZLI XABAR — eshitadi, yozib ko'rsatadi va AI ustoz javob beradi */
async function voiceAnswer(
  chatId: number, fromId: number, name: string | undefined,
  fileId: string, replyTo?: number,
): Promise<boolean> {
  const rp: any = replyTo
    ? { reply_to_message_id: replyTo, allow_sending_without_reply: true }
    : {};
  const waitO = tooSoon(`a${fromId || chatId}`, 3000);
  if (waitO) return false; /* juda tez — jim o'tkazib yuboramiz */
  markAiUse(`a${fromId || chatId}`);
  await api('sendChatAction', { chat_id: chatId, action: 'typing' });
  const said = await transcribeAudio(fileId);
  if (!said) {
    await api('sendMessage', {
      chat_id: chatId,
      text: '🎤 Ovozni eshitolmadim — aniqroq va jimroq joyda qayta yuborib ko‘ring.',
      ...rp,
    });
    return false;
  }
  const answer = await ai('chat', {
    telegramId: fromId || chatId,
    name: name ?? 'O‘quvchi',
    text: said,
  });
  await api('sendMessage', {
    chat_id: chatId,
    text: `🎤 <i>${esc(cut(said, 700))}</i>` + (answer ? `\n\n${cut(answer, 2900)}` : ''),
    parse_mode: 'HTML',
    ...rp,
    disable_web_page_preview: true,
  });
  await awardStudyPoint(fromId, 'ai', 'voice');
  logEvt(chatId, 'voice', cut(said, 80));
  return true;
}

/** 🎨 RASM CHIZISH (pollinations/flux) — 45 soniyalik cheklov bilan */
const IMG_CD = new Map<number, number>();
const IMG_BAN = /(porn|sex|seks|erotik|erotic|yalang.?och|naked|nude|qon|blood|qurol|gun\b|weapon|giyoh|narkot|drug|alkogol|alcohol|sigaret|cigare|casino|qimor)/i;
async function generateImage(chatId: number, userId: number, prompt: string, replyTo?: number): Promise<boolean> {
  const p = String(prompt ?? '').trim().replace(/\s+/g, ' ');
  const rp: any = replyTo ? { reply_to_message_id: replyTo, allow_sending_without_reply: true } : {};
  if (p.length < 2) {
    await api('sendMessage', {
      chat_id: chatId,
      text: '🎨 Rasm uchun mavzuni yozing.\nMisol: <code>/rasm olma daraxti</code>',
      parse_mode: 'HTML', ...rp,
    });
    return false;
  }
  if (IMG_BAN.test(p)) {
    await api('sendMessage', {
      chat_id: chatId,
      text: '🚫 Bu mavzuda rasm chizolmayman. O‘quv mavzusini yozing — masalan «quyosh sistemasi» yoki «arab alifbosi».',
      ...rp,
    });
    return false;
  }
  const left = 45_000 - (Date.now() - (IMG_CD.get(userId) ?? 0));
  if (left > 0) {
    await api('sendMessage', {
      chat_id: chatId,
      text: `⏳ Rasm tayyorlash tezligi cheklangan — ${Math.ceil(left / 1000)} soniyadan keyin urinib ko‘ring.`,
      ...rp,
    });
    return false;
  }
  await api('sendChatAction', { chat_id: chatId, action: 'upload_photo' });
  const style = 'flat vector educational illustration, clean bright colors, simple shapes, no text, no watermark';
  const seed = Math.floor(Math.random() * 1e6);
  const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(`${p}, ${style}`)}?width=1024&height=1024&model=flux&nologo=true&seed=${seed}`;
  let r: any = null;
  for (let i = 0; i < 2; i++) {
    r = await fetch(url).catch(() => null);
    if (r && r.ok) break;
    if (r?.status === 402) { await sleep(6500); continue; }
    break;
  }
  if (!r || !r.ok) {
    const st = r?.status ?? 0;
    await api('sendMessage', {
      chat_id: chatId,
      text: st === 402
        ? '🎨 Rasm xizmati hozir band (bepul limit). Bir daqiqadan keyin qayta urinib ko‘ring.'
        : `🎨 Rasm chizilmadi (${st || 'tarmoq xatosi'}). Keyinroq urinib ko‘ring.`,
      ...rp,
    });
    return false;
  }
  const buf = new Uint8Array(await r.arrayBuffer());
  if (buf.length < 1500) {
    await api('sendMessage', { chat_id: chatId, text: '🎨 Rasm bo‘sh chiqdi — savolni boshqacha yozib qayta urinib ko‘ring.', ...rp });
    return false;
  }
  const ok = await sendPhotoBytes(
    chatId, buf, String(r.headers.get('content-type') ?? 'image/jpeg'),
    `🎨 ${cut(p, 200)}`, replyTo,
  );
  if (ok) {
    IMG_CD.set(userId, Date.now());
    logEvt(chatId, 'image', cut(p, 90));
  }
  return ok;
}

/** 📐 DIAGRAMMA / CHIZMA (AI → Graphviz DOT → quickchart PNG) */
const DIA_CD = new Map<number, number>();
async function generateDiagram(chatId: number, userId: number, topic: string, replyTo?: number): Promise<boolean> {
  const t = String(topic ?? '').trim().replace(/\s+/g, ' ');
  const rp: any = replyTo ? { reply_to_message_id: replyTo, allow_sending_without_reply: true } : {};
  if (t.length < 2) {
    await api('sendMessage', {
      chat_id: chatId,
      text: '📐 Diagramma uchun mavzuni yozing.\nMisol: <code>/diagramma izofa</code> yoki <code>/diagramma 1-dars</code>',
      parse_mode: 'HTML', ...rp,
    });
    return false;
  }
  const left = 12_000 - (Date.now() - (DIA_CD.get(userId) ?? 0));
  if (left > 0) {
    await api('sendMessage', { chat_id: chatId, text: `⏳ ${Math.ceil(left / 1000)} soniyadan keyin yana diagramma tuzaman.`, ...rp });
    return false;
  }
  await api('sendChatAction', { chat_id: chatId, action: 'upload_photo' });
  const ask =
    'Sen o‘quv diagrammalari chizuvchi yordamchisan. MAVZU: ' + cut(t, 200) + '\n' +
    'Shu mavzu bo‘yicha Graphviz DOT kodi tuz.\n' +
    'Qoidalar:\n' +
    '- FAQAT DOT kodini qaytar, boshqa gap yozma: digraph G { ... }\n' +
    '- graph [rankdir=TB]; node [shape=box, style="rounded,filled", fillcolor="#eef4ff", color="#4a6fa5", fontname="Arial", fontsize=14];\n' +
    '  edge [color="#4a6fa5", arrowsize=0.8, fontname="Arial", fontsize=11];\n' +
    '- 6 tadan 12 tagacha tugun. Yorliqlar juda qisqa (2-5 so‘z), o‘zbekcha (arabcha atama bo‘lsa qavs ichida).\n' +
    '- Tugun nomlari faqat lotin harflar/raqamlar: n1, n2, ...\n' +
    '- Yangi qator uchun \\n ishlatma — yorliqlar bir qatorda bo‘lsin.';
  const genRes = await aiX('gen', {
    system: 'Sen diagramma (Graphviz DOT) generatorisan. Faqat DOT kod qaytar — hech qanday izoh, salomlashuv yoki savol yo‘q.',
    text: ask,
    maxTokens: 1000,
    temperature: 0.15,
  });
  const aiRes = genRes.ok ? String(genRes.data?.answer ?? '') : '';
  const m = String(aiRes ?? '').match(/digraph[\s\S]*\{[\s\S]*\}/i);
  let dot = m ? m[0] : '';
  dot = dot.slice(0, 4000).replace(/\b(image|shapefile|href|URL)\s*=/gi, 'x_$1=');
  if (dot) {
    const opens = (dot.match(/\{/g) ?? []).length;
    const closes = (dot.match(/\}/g) ?? []).length;
    if (opens > closes) dot += '}'.repeat(opens - closes);
    if (closes > opens) dot = dot.slice(0, dot.lastIndexOf('}') + 1);
  }
  if (!dot) {
    await api('sendMessage', { chat_id: chatId, text: '📐 Diagramma tuzilmadi — mavzuni qisqaroq yozib qayta urinib ko‘ring.', ...rp });
    return false;
  }
  let r: any = null;
  for (let i = 0; i < 2; i++) {
    r = await fetch(`https://quickchart.io/graphviz?format=png&w=1100&h=820&graph=${encodeURIComponent(dot)}`).catch(() => null);
    if (r && r.ok) break;
    await sleep(1200);
  }
  if (!r || !r.ok) {
    await api('sendMessage', { chat_id: chatId, text: '📐 Diagramma rasmi chiqmadi — mavzuni boshqacha yozib ko‘ring.', ...rp });
    return false;
  }
  const buf = new Uint8Array(await r.arrayBuffer());
  if (buf.length < 1200) {
    await api('sendMessage', { chat_id: chatId, text: '📐 Diagramma bo‘sh chiqdi — mavzuni aniqroq yozib qayta urinib ko‘ring.', ...rp });
    return false;
  }
  const ok = await sendPhotoBytes(chatId, buf, 'image/png', `📐 ${cut(t, 200)}`, replyTo);
  if (ok) {
    DIA_CD.set(userId, Date.now());
    logEvt(chatId, 'diagram', cut(t, 90));
  }
  return ok;
}

/** savol/mashq so'rovi — bularni chizish deb tushunmaymiz (AI javob bersin) */
const ASK_WORDS = /\b(nima|nima\?|qanday|nega|nimaga|nimadan|kim|qayerda|qachon|nechta|qancha|tushuntir|tushuntirib|izohla|izohlab|tekshir|tekshirib|xato|xatosi|to.?g.?rimi|bormi|kerakmi|ma.?nosi|tarjima)\b/i;

/** tabiiy tildan «rasm chiz» / «diagramma tuz» niyatini aniqlash */
function routeGenerate(raw: string): { kind: 'img' | 'dia'; prompt: string } | null {
  const t = String(raw ?? '').trim().replace(/\s+/g, ' ');
  if (!t || t.length > 200 || t.startsWith('/')) return null;
  const low = t.toLowerCase();
  if (ASK_WORDS.test(low)) return null; /* savol — AI javob beradi */
  const DIA = /\b(diagramma|diagram|szema|sxema|blok[- ]?sxema|flowchart)\b/i;
  const DIA_VERB = /\b(tuz|tuzing|tuzib|chiz|chizing|chizib|qil|qilib|tayyorla|tayyorlab|ber|bering|kerak|yarat|ko.?rsat)\b/i;
  if (DIA.test(low) && DIA_VERB.test(low)) {
    const p = t
      .replace(new RegExp(DIA.source, 'gi'), ' ')
      .replace(/\b(tuz|tuzing|tuzib|chiz|chizing|chizib|qil|qilib|tayyorla|tayyorlab|ber|bering|kerak|yarat|ko.?rsat|menga|iltimos)\b/gi, ' ')
      .replace(/[?:.,!]/g, ' ')
      .replace(/^[\s\-–—]+|[\s\-–—]+$/g, '')
      .replace(/\s+/g, ' ').trim();
    return { kind: 'dia', prompt: p || t };
  }
  const IMG = /\b(rasm|surat|illustratsiya|tasvir)\b/i;
  const DRAW_VERB = /\b(chiz|chizing|chizib|tort|torting|tortib|yarat|yarating|yaratib|tayyorla|tayyorlab)\b/i;
  if (IMG.test(low) && DRAW_VERB.test(low)) {
    const p = t
      .replace(new RegExp(IMG.source, 'gi'), ' ')
      .replace(/\b(chiz|chizing|chizib|tort|torting|tortib|yarat|yarating|yaratib|qil|qilib|ber|bering|kerak|tayyorla|tayyorlab|menga|iltimos)\b/gi, ' ')
      .replace(/[?:.,!]/g, ' ')
      .replace(/^[\s\-–—]+|[\s\-–—]+$/g, '')
      .replace(/\s+/g, ' ').trim();
    return { kind: 'img', prompt: p || t };
  }
  /* «olma daraxtini chizib ber» — narsa + chizish fe'li */
  const M = t.match(/^(?:menga\s+|iltimos\s+|iltimos,\s*)?(.{3,}?)\s+(?:chizib|chiz|tortib|tort)\s*(?:ber|bering|chi|ila)?\s*[.!?]*$/i);
  if (M && DRAW_VERB.test(low)) return { kind: 'img', prompt: M[1].trim() };
  return null;
}

/* ============================================================
   O'SISH: taklif (referral) · yangi a'zo · kunlik guruh savoli
   ============================================================ */

/** yangi a'zo taklif havolasi orqali kelgan bo'lsa — hisobga olamiz (+3 ball) */
async function recordReferral(friendId: number, referrerId: number): Promise<boolean> {
  try {
    if (!friendId || !referrerId || friendId === referrerId) return false;
    const { data: ex } = await sb.from('bot_referrals').select('id').eq('friend_id', friendId).limit(1).maybeSingle();
    if (ex) return false;
    const { error } = await sb.from('bot_referrals').insert({ referrer_id: referrerId, friend_id: friendId, rewarded: false });
    if (error) return false;
    const [{ data: refProf }, { data: frProf }] = await Promise.all([
      sb.from('profiles').select('id,first_name').eq('telegram_id', referrerId).maybeSingle(),
      sb.from('profiles').select('first_name,username').eq('telegram_id', friendId).maybeSingle(),
    ]);
    if (refProf?.id) {
      await sb.from('study_points').insert({ student_id: refProf.id, kind: 'invite', ref_id: String(friendId), points: 3 }).then(() => {}, () => {});
      await sb.from('bot_referrals').update({ rewarded: true }).eq('referrer_id', referrerId).eq('friend_id', friendId).then(() => {}, () => {});
    }
    const frName = String(frProf?.first_name ?? frProf?.username ?? '').trim() || 'Yangi o‘quvchi';
    await api('sendMessage', {
      chat_id: referrerId,
      text: `🎉 <b>${esc(frName)}</b> sizning taklifingiz bilan botga qo‘shildi!\nSizga <b>+3 ball</b> qo‘shildi. Rahmat — davom eting! 🚀`,
      parse_mode: 'HTML',
    });
    logEvt(null, 'referral', `${referrerId} → ${friendId}`);
    return true;
  } catch { return false; }
}

/** /taklif — shaxsiy havola va statistika */
async function sendInvite(chatId: number, fromId: number, privateChat: boolean) {
  const uname = await myUsername();
  const link = `https://t.me/${uname}?start=ref_${fromId}`;
  let count = 0;
  try {
    const r: any = await sb.from('bot_referrals').select('id', { count: 'exact', head: true }).eq('referrer_id', fromId);
    count = Number(r?.count ?? 0);
  } catch { /* jim */ }
  const appBtn: any = privateChat && APP ? { web_app: { url: APP } } : { url: appLink() };
  await api('sendMessage', {
    chat_id: chatId,
    text: '🎁 <b>Do‘stlarni taklif qiling — birga o‘rganing!</b>\n\n' +
      'Sizning shaxsiy havolangiz:\n' +
      `<code>${link}</code>\n\n` +
      `👥 Siz taklif qilganlar: <b>${count}</b>\n` +
      'Har bir do‘st botga kirsa — sizga <b>+3 ball</b> 🎯\n\n' +
      'Havolani guruhlarga ham tashlashingiz mumkin 👇',
    parse_mode: 'HTML',
    reply_markup: {
      inline_keyboard: [
        [{ text: '📤 Do‘stlarga ulashish', url: `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent('Arab tilini birga o‘rganamiz! Bepul darslar, testlar va AI ustoz:')}` }],
        [{ text: '📖 Ilovani ochish', ...appBtn }],
      ],
    },
  });
}

/** guruhga yangi a'zo qo'shildi — qisqa tanishtiruv (soatiga ko'pi bilan bir marta) */
async function welcomeMembers(chatId: number, members: any[]) {
  try {
    const hourAgo = new Date(Date.now() - 3600 * 1000).toISOString();
    const { data: ex } = await sb.from('bot_events').select('id')
      .eq('chat_id', chatId).eq('kind', 'welcome').gte('created_at', hourAgo).limit(1);
    if (ex?.length) return; /* bir soat ichida yana salomlashmaymiz — flood bo'lmasin */
  } catch { /* jim */ }
  const names = members
    .slice(0, 4)
    .map((m) => [m?.first_name, m?.last_name].filter(Boolean).join(' ') || m?.username || 'Do‘st');
  const list = names.map((n) => `👋 <b>${esc(n)}</b>`).join('\n');
  await api('sendMessage', {
    chat_id: chatId,
    text: `🎉 <b>Xush kelibsiz!</b>\n${list}\n\n` +
      'Bu yerda arab tilini bepul o‘rganamiz:\n' +
      '• <code>/dars 1</code> — birinchi video dars\n' +
      '• <code>/test 1 3</code> — tezkor test (tugmali)\n' +
      '• <code>/reyting</code> — guruh peshqadamlari\n' +
      '• <code>/savol</code> — ustozga savol\n\n' +
      '🤖 AI ustoz: rasm yuboring — tushuntiradi, ovoz yuboring — eshitadi\n' +
      '📐 <code>/diagramma</code> · 🎨 <code>/rasm</code> — chizib beradi\n' +
      '🎁 <code>/taklif</code> — do‘stlarni taklif qilib ball yig‘ing',
    parse_mode: 'HTML',
    reply_markup: {
      inline_keyboard: [
        [{ text: '🎬 1-darsni ko‘rish', callback_data: 'dars|1' }, { text: '📝 Test', callback_data: 'ptest|1' }],
        [{ text: '📖 Ilovani ochish', url: appLink() }],
      ],
    },
  });
  logEvt(chatId, 'welcome', names.join(', '));
}

/** faqat guruhlar (kanal emas) */
async function groupsOnly(): Promise<any[]> {
  const { data } = await sb.from('bot_groups').select('chat_id,title,kind').eq('kind', 'group').order('created_at');
  return data ?? [];
}

/** guruhlarda kunlik savol (Telegram quiz poll — darhol javob ko'rsatadi) */
async function groupDaily(force = false, onlyChat?: number): Promise<string> {
  const targets = onlyChat ? [{ chat_id: onlyChat, title: 'chat' }] : await groupsOnly();
  if (!targets.length) return 'guruh yo‘q';
  if (!force && (await postedToday('guruh'))) return 'bugun yuborilgan';
  const t = BANK_TESTS[pickIdx(BANK_TESTS.length, 21)];
  const opts = t.opts.slice(0, 4).map((o, i) => cut(`${LETTER[i]}) ${o}`, 96));
  let sent = 0;
  for (const c of targets) {
    const r: any = await api('sendPoll', {
      chat_id: c.chat_id,
      question: cut(`🧠 Kunlik savol · ${fmtDate()}\n\n${t.q}`, 290),
      options: opts,
      type: 'quiz',
      correct_option_id: Math.max(0, Math.min(opts.length - 1, t.a)),
      is_anonymous: false,
      allow_multiple_answers: false,
      open_period: 43200,
      explanation: cut(t.why, 190),
    });
    const pid = String(r?.result?.poll?.id ?? '');
    if (r?.ok && pid) {
      sent += 1;
      await sb.from('quiz_polls')
        .insert({ poll_id: pid, chat_id: c.chat_id, question_id: null, correct_index: t.a })
        .then(() => {}, () => {});
    } else {
      logEvt(Number(c.chat_id), 'daily_fail', cut(`guruh: ${JSON.stringify(r)}`, 150), false);
    }
    await sleep(450);
  }
  logEvt(null, 'daily_post', `guruh ${sent}/${targets.length}`);
  return `${sent}/${targets.length}`;
}

/** botga kelgan rasmni vaqtincha eslab qolish (chek tugmasi uchun) */
async function savePendingMedia(chatId: number, msg: any, fileId: string, caption: string): Promise<string> {
  const id = (crypto.randomUUID?.() ?? `m${Date.now()}`).replace(/[^a-z0-9]/gi, '').slice(0, 10).toLowerCase() || `m${Date.now()}`;
  try {
    await sb.from('bot_media').insert({
      id, chat_id: chatId, message_id: Number(msg?.message_id ?? 0) || null,
      user_id: Number(msg?.from?.id ?? 0), kind: 'photo', file_id: fileId,
      caption: String(caption ?? '').slice(0, 500), created_at: new Date().toISOString(),
    });
  } catch { /* jim — tugma shunchaki ishlamaydi */ }
  return id;
}

/* ---------------- ilova havolalari ----------------
   MUAMMO: ilovani GitHub Pages havolasi bilan oddiy `url` tugmasi qilib berish —
   brauzerda ochiladi, initData bo‘lmaydi va foydalanuvchi «githubga o‘tib ketdi,
   ochilmadi» holatiga tushadi. Guruhda esa `web_app` tugmasini Telegram umuman
   qabul qilmaydi (BUTTON_TYPE_INVALID).
   YECHIM: `https://t.me/<bot>?startapp=<param>` — Mini App'ni SHU CHATNING
   ichida ochadi (guruhda ham, kanalda ham). Shaxsiy chatda `web_app` ishlatiladi. */
let meUsername = '';
async function myUsername(): Promise<string> {
  if (meUsername) return meUsername;
  const r: any = await api('getMe', {});
  meUsername = String(r?.result?.username ?? '');
  return meUsername;
}
const botUname = () => meUsername || 'Medic_edupoint_bot';
/** Mini App'ni Telegram ichida ochish havolasi (guruh/kanal uchun) */
const appLink = (param = '') => `https://t.me/${botUname()}?startapp${param ? `=${param}` : ''}`;

const kb = (chatId = 0) =>
  chatId > 0 && APP
    ? { inline_keyboard: [[{ text: '📖 Ilovani ochish', web_app: { url: APP } }]] }
    : { inline_keyboard: [[{ text: '📖 Ilovani ochish', url: appLink() }]] };

/** darsni ilovada ochish tugmasi: shaxsiy chatda web_app, guruhda t.me startapp */
const lessonAppButton = (chatId: number, lessonId: string, text = '📄 Sahifa') => {
  if (chatId > 0 && APP) {
    return { text, web_app: { url: `${APP.replace(/\/$/, '')}/lessons?lesson=${lessonId}` } };
  }
  return { text, url: appLink(`lesson_${lessonId}`) };
};

/* ---------------- brend + webhook ---------------- */
const BRAND = {
  name: 'Edupoint · Arab tili',
  short: 'Darslar, video, test, reyting — bitta ilovada',
  desc:
    '🏫 <b>Edupoint · Arab tili</b> — o‘quv platformasi\n\n' +
    '📚 Darslar · 📝 Testlar · 🏆 Reyting — bitta ilovada\n' +
    '🎥 Jonli darslar · guruh chati · AI ustoz\n\n' +
    '「Ilovani ochish」 tugmasini bosing yoki <code>/dars 3</code> deb yozing.\n\n' +
    '<i>Har bir dars — video va kitob sahifasi bilan, bir joyda.</i>',
  photo: Deno.env.get('BOT_PHOTO_URL') ?? 'https://raw.githubusercontent.com/samandarbek109-ship-it/medic_quiz/main/frontend/public/bot-avatar.png',
};

const ALLOWED_UPDATES = [
  'message',
  'edited_message',
  'channel_post',
  'edited_channel_post',
  'my_chat_member',
  'callback_query',
  'poll_answer',
];

/** Egasi uchun alohida buyruqlar menyusi — o'quvchilar buni ko'rmaydi */
/** botning profil rasmini o'rnatish — rasm GitHub'dan yuklanadi va fayl sifatida yuboriladi */
async function setProfilePhoto() {
  if (!BOT || !BRAND.photo) return;
  try {
    const img = await fetch(BRAND.photo, { cache: 'no-store' });
    if (!img.ok) throw new Error(`rasm yuklanmadi: ${img.status}`);
    const blob = new Blob([await img.arrayBuffer()], { type: 'image/png' });
    const fd = new FormData();
    fd.append('photo', JSON.stringify({ type: 'static', photo: 'attach://p' }));
    fd.append('p', blob, 'avatar.png');
    const r: any = await fetch(`https://api.telegram.org/bot${BOT}/setMyProfilePhoto`, { method: 'POST', body: fd })
      .then((x) => x.json())
      .catch(() => null);
    logEvt(null, 'bot_photo', r?.ok ? 'profil rasmi yangilandi' : cut(String(r?.description ?? 'xato'), 120), !!r?.ok);
  } catch (e) {
    logEvt(null, 'bot_photo', cut(String(e), 120), false);
  }
}

async function bootOwnerCommands() {
  try {
    const { data } = await sb.from('profiles').select('telegram_id')
      .eq('role', 'admin').order('created_at').limit(1);
    const ownerId = Number(data?.[0]?.telegram_id ?? 0);
    if (!ownerId) return;
    await api('setMyCommands', {
      scope: { type: 'chat', chat_id: ownerId },
      commands: [
        { command: 'admin', description: 'Admin panelni ochish' },
        { command: 'stats', description: 'Platforma statistikasi' },
        { command: 'users', description: 'Foydalanuvchilarni qidirish' },
        { command: 'ban', description: 'Foydalanuvchini bloklash' },
        { command: 'unban', description: 'Blokdan chiqarish' },
        { command: 'broadcast', description: 'Hammaga xabar' },
        { command: 'settings', description: 'Ilova sozlamalari' },
        { command: 'live', description: 'Bir tugmada jonli efir' },
        { command: 'test', description: 'Interaktiv test' },
        { command: 'natija', description: 'Chat reytingi' },
        { command: 'javoblar', description: 'Kim nima belgiladi' },
        { command: 'vaqt', description: 'Test vaqtini o‘zgartirish' },
        { command: 'savollar', description: 'Kutilayotgan savollar' },
      ],
    });
  } catch { /* menyu — best effort */ }
}

let booted = false;

/** qaysi turdagi yozuv yaqinda bo'lganmi? (Telegram limitlarini takrorlamaslik uchun) */
async function recentEvent(kind: string, hours: number): Promise<boolean> {
  try {
    const { data } = await sb.from('bot_events')
      .select('created_at').eq('kind', kind).eq('ok', true)
      .order('created_at', { ascending: false }).limit(1);
    const at = (data?.[0] as any)?.created_at;
    return !!at && Date.now() - new Date(at).getTime() < hours * 3600 * 1000;
  } catch { return false; }
}

/** brend sozlamalari yaqinda urinilganmi? — 429 limitiga urilib qolmaslik uchun
 *  (muvaffaqiyatli yoki yo'q — baribir 6 soat kutamiz) */
async function brandFresh(): Promise<boolean> {
  try {
    const { data } = await sb.from('bot_events')
      .select('created_at').eq('kind', 'bot_brand')
      .order('created_at', { ascending: false }).limit(1);
    const at = (data?.[0] as any)?.created_at;
    return !!at && Date.now() - new Date(at).getTime() < 6 * 3600 * 1000;
  } catch { return false; }
}

async function boot() {
  if (booted) return;
  booted = true;
  if (await brandFresh()) {
    await bootOwnerCommands();
    await registerWebhook();
    return;
  }
  const [nm, sd, dd, mb, mc] = await Promise.all([
    api('setMyName', { name: BRAND.name }),
    api('setMyShortDescription', { short_description: BRAND.short }),
    api('setMyDescription', { description: BRAND.desc }),
    api('setChatMenuButton', { menu_button: { type: 'web_app', text: 'Ochish', web_app: { url: APP } } }),
    api('setMyCommands', {
      commands: [
        { command: 'start', description: 'Menyu va qo‘llanma' },
        { command: 'dars', description: 'Video dars + sahifa + qoida' },
        { command: 'test', description: 'Interaktiv test (guruhda)' },
        { command: 'reyting', description: 'Reyting va ballar' },
        { command: 'savol', description: 'Ustozga savol berish' },
        { command: 'topshiriqim', description: 'Topshiriqlarim holati' },
        { command: 'ai', description: 'AI ustozga savol' },
        { command: 'rasm', description: 'Rasm chizish (AI)' },
        { command: 'diagramma', description: 'Diagramma tuzish (AI)' },
        { command: 'taklif', description: 'Do‘stlarni taklif qilib ball yig‘ish' },
        { command: 'holat', description: 'Darsda nima bor' },
      ],
    }),
  ]);
  const rx = [nm, sd, dd, mb, mc].map((r: any) => (r?.ok ? 'ok' : cut(String(r?.description ?? 'xato'), 40))).join(' | ');
  logEvt(null, 'bot_brand', `name/short/desc/menu/cmd: ${rx}`, [nm, sd, dd, mb, mc].every((r: any) => r?.ok));
  await Promise.all([
    bootOwnerCommands(),
    recentEvent('bot_photo', 24).then((fresh) => (fresh ? null : setProfilePhoto())),
  ]);
  await registerWebhook();
}

/** webhook'ni kerakli allowed_updates va secret bilan o'rnatadi.
 *  MUHIM: secret bo'lmasa — umuman tegilmaydi (aks holda Telegram update'lari 403 bo'lib qoladi). */
async function registerWebhook(): Promise<any> {
  if (!BOT || !SB_URL) return null;
  if (!SECRET) {
    logEvt(null, 'webhook', 'secret yo‘q — o‘tkazib yuborildi', false);
    return null;
  }
  return api('setWebhook', {
    url: `${FN}/tg-bot`,
    secret_token: SECRET,
    allowed_updates: ALLOWED_UPDATES,
  });
}

/** xabar id — bot_media qatoridan (chek tugmasi uchun) */
const msgId = (m: any) => Number(m?.message_id ?? 0) || 0;

/* ---------------- rollar ---------------- */
async function staffIds(): Promise<number[]> {
  const { data } = await sb.from('profiles')
    .select('telegram_id').in('role', ['teacher', 'admin']).eq('is_blocked', false);
  return (data ?? []).map((r: any) => Number(r.telegram_id)).filter(Boolean);
}

async function profileOf(telegramId: number): Promise<any | null> {
  if (!telegramId) return null;
  const { data } = await sb.from('profiles')
    .select('id,telegram_id,first_name,role,is_blocked').eq('telegram_id', telegramId).maybeSingle();
  return data ?? null;
}

/* ---------------- chatlarni eslab qolish ---------------- */
async function chatRow(chatId: number): Promise<any | null> {
  const { data } = await sb.from('bot_groups').select('chat_id,title,kind,added_by').eq('chat_id', chatId).maybeSingle();
  return data ?? null;
}

async function rememberChat(chat: any, addedBy?: number) {
  if (!chat?.id) return;
  const type = String(chat.type ?? 'group');
  if (!['group', 'supergroup', 'channel'].includes(type)) return;
  await sb.from('bot_groups').upsert({
    chat_id: chat.id,
    title: chat.title ?? chat.username ?? 'Chat',
    kind: type === 'channel' ? 'channel' : 'group',
    added_by: addedBy ?? null,
    last_seen_at: new Date().toISOString(),
  }, { onConflict: 'chat_id' });
}

const forgetChat = (chatId: number) => sb.from('bot_groups').delete().eq('chat_id', chatId);

async function myChats(): Promise<any[]> {
  const { data } = await sb.from('bot_groups').select('chat_id,title,kind').order('created_at');
  return data ?? [];
}

/** Telegramda shu chatda admin/egasi bo'lsa — boshqaruvga ruxsat */
async function isChatAdmin(chatId: number, userId: number): Promise<boolean> {
  if (!chatId || !userId) return false;
  const r: any = await api('getChatMember', { chat_id: chatId, user_id: userId });
  return ['creator', 'administrator'].includes(String(r?.result?.status ?? ''));
}

/* ---------------- interaktiv test (tugmali) ---------------- */
const LETTER = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

async function sendQuizButton(chatId: number, q: any, prefix: string, explanation?: string, openPeriod = 1800): Promise<boolean> {
  const opts: string[] = (q.options ?? []).map((o: any) => cut(String(o), 60)).slice(0, 8);
  if (opts.length < 2) return false;
  const correct = Math.max(0, Math.min(opts.length - 1, Number(q.correct_index ?? 0)));
  const r: any = await api('sendPoll', {
    chat_id: chatId,
    question: cut(`${prefix}${String(q.body ?? 'Savol')}`, 290),
    options: opts.map((o, i) => cut(`${LETTER[i]}) ${o}`, 96)),
    type: 'quiz',
    correct_option_id: correct,
    is_anonymous: false,
    allow_multiple_answers: false,
    open_period: Math.min(86400, Math.max(5, Math.round(openPeriod))),
    ...(explanation ? { explanation: cut(explanation, 190), explanation_parse_mode: 'HTML' } : {}),
  });
  const pollId = String(r?.result?.poll?.id ?? '');
  if (r?.ok && pollId) {
    await sb.from('quiz_polls')
      .insert({ poll_id: pollId, chat_id: chatId, question_id: q.id, correct_index: correct })
      .then(() => {}, () => {});
  }
  logEvt(chatId, 'quiz_send', `${prefix}${cut(String(q.body ?? ''), 80)}`, !!r?.ok);
  return !!r?.ok;
}

async function findLesson(no: number): Promise<any | null> {
  const { data: lessons } = await sb.from('lessons').select('id,title,order_index').order('order_index');
  const list = lessons ?? [];
  if (!no) return null;
  return list.find((l: any) => Number(l.order_index) === no)
    ?? list.find((l: any) => new RegExp(`^${no}\\s*-\\s*dars`, 'i').test(String(l.title)))
    ?? null;
}

/** faqat aynan shu darsni o‘chiradi — boshqa darslar, testlar bazasi va
    boshqa narsalarga tegmaydi. (tasks / lesson_progress — shu darsga tegadi,
    bu to‘g‘ri: ular shu darsga tegishli.) */
async function deleteLesson(chatId: number, no: number, prof: any) {
  const lesson = await findLesson(no);
  if (!lesson) {
    await api('sendMessage', { chat_id: chatId, text: `❌ ${no}-dars topilmadi — o‘chirilmadi. Dars raqamini tekshiring.` });
    return;
  }
  const { error } = await sb.from('lessons').delete().eq('id', lesson.id);
  if (error) {
    await api('sendMessage', { chat_id: chatId, text: `❌ O‘chirishda xatolik: ${cut(String(error.message), 160)}` });
    return;
  }
  await sb.from('audit_logs').insert({
    actor_id: prof?.id ?? null, action: 'lesson_deleted', entity: 'lesson', entity_id: lesson.id,
  }).catch(() => { /* jim */ });
  await api('sendMessage', {
    chat_id: chatId,
    text: `✅ <b>${cut(String(lesson.title), 60)}</b> o‘chirildi — faqat shu dars o‘chirildi, boshqasi qoldi.`,
    parse_mode: 'HTML',
    reply_markup: kb(chatId),
  });
}

/** dars raqami yoki "<kitob>-<dars>" bo'yicha testlar ro'yxati */

/* ---------------- dars materialini saqlash (video · sahifa · qoida · kitob) ----------------
   Ustoz kanalga (yoki guruhga/shaxsiy chatga) material tashlaydi va izohiga dars raqamini yozadi:
     video          + «3-dars»   → lessons.video_url = tg:<file_id>
     rasm (sahifa)  + «3-dars»   → lessons.page_url  = tg:<file_id>
     PDF (kitob)    + «3-dars»   → lessons.pdf_url   = tg:<file_id>
     matn           + «3-dars qoida …» → lesson_notes.body
------------------------------------------------------------------ */
function parseDarsNo(raw: string): number {
  const s = String(raw ?? '');
  const m = s.match(/\/(?:dars|video|kitob|qoida)\s*(\d{1,2})/i)
    ?? s.match(/(\d{1,2})\s*[-–—]?\s*(?:dars|дарс)/i)
    ?? s.match(/^\s*(\d{1,2})\s*$/);
  return m ? Number(m[1]) : 0;
}

async function lessonState(lessonId: string) {
  const [{ data: l }, { data: n }] = await Promise.all([
    sb.from('lessons').select('video_url,page_url,pdf_url').eq('id', lessonId).maybeSingle(),
    sb.from('lesson_notes').select('body').eq('lesson_id', lessonId).maybeSingle(),
  ]);
  return {
    video: !!String((l as any)?.video_url ?? '').trim(),
    page: !!String((l as any)?.page_url ?? '').trim(),
    pdf: !!String((l as any)?.pdf_url ?? '').trim(),
    note: !!String((n as any)?.body ?? '').trim(),
  };
}

async function saveNote(lessonId: string, _title: string, body: string): Promise<boolean> {
  const text = cut(String(body ?? '').trim(), 6000);
  if (!text) return false;
  /* lesson_notes da faqat: lesson_id, body, updated_at */
  const upd = await sb.from('lesson_notes')
    .update({ body: text, updated_at: new Date().toISOString() })
    .eq('lesson_id', lessonId).select('lesson_id');
  if (!upd.error && (upd.data ?? []).length) return true;
  const ins = await sb.from('lesson_notes').insert({ lesson_id: lessonId, body: text }).select('lesson_id');
  if (ins.error) {
    logEvt(null, 'note_fail', cut(`${upd.error?.message ?? ''} | ${ins.error.message}`, 200), false);
    return false;
  }
  return true;
}

async function captureMedia(msg: any, chatId: number, allowed: boolean): Promise<boolean> {
  if (!allowed) return false;
  const cap = String(msg.caption ?? msg.text ?? '').trim();
  const no = parseDarsNo(cap);
  if (!no) return false;

  const mime = (d: any) => String(d?.mime_type ?? '');
  const vid = msg.video ?? (msg.document && /video\//.test(mime(msg.document)) ? msg.document : null);
  const img = (msg.photo && msg.photo.length ? msg.photo[msg.photo.length - 1] : null)
    ?? (msg.document && /image\//.test(mime(msg.document)) ? msg.document : null);
  const pdf = !vid && !img && msg.document ? msg.document : null;
  const isQoida = /qoida|izoh|правило/i.test(cap) && cap.length > 12;

  const replyTo = { reply_to_message_id: msg.message_id, allow_sending_without_reply: true };

  if (!vid && !img && !pdf && !isQoida) return false;

  const lesson = await findLesson(no);
  if (!lesson) {
    await api('sendMessage', { chat_id: chatId, text: `${no}-dars topilmadi.`, ...replyTo });
    return true;
  }

  let saved = '';
  let dbErr = '';
  const patch = (field: 'video_url' | 'page_url' | 'pdf_url', fileId: string) =>
    sb.from('lessons').update({ [field]: `tg:${fileId}` }).eq('id', lesson.id).select('id');
  if (vid?.file_id) {
    const r: any = await patch('video_url', vid.file_id);
    if (r.error) dbErr = r.error.message;
    else if (!(r.data ?? []).length) dbErr = 'nazorat: 0 qator yangilandi';
    else saved = 'video';
  } else if (img?.file_id) {
    const r: any = await patch('page_url', img.file_id);
    if (r.error) dbErr = r.error.message;
    else if (!(r.data ?? []).length) dbErr = 'nazorat: 0 qator yangilandi';
    else saved = 'sahifa';
  } else if (pdf?.file_id) {
    const r: any = await patch('pdf_url', pdf.file_id);
    if (r.error) dbErr = r.error.message;
    else if (!(r.data ?? []).length) dbErr = 'nazorat: 0 qator yangilandi';
    else saved = 'kitob';
  } else if (isQoida) {
    const body = cap.replace(/^[\s\S]*?(qoida|izoh)[:\-–—]?\s*/i, '').trim() || cap;
    saved = (await saveNote(lesson.id, lesson.title, body)) ? 'qoida' : '';
    if (!saved) dbErr = 'qoida saqlanmadi';
  }
  if (dbErr) {
    logEvt(chatId, 'cap_fail', dbErr, false);
    await api('sendMessage', {
      chat_id: chatId,
      text: `⚠️ <b>${lesson.title}</b> — saqlashda xato: <code>${cut(dbErr, 160)}</code>`,
      parse_mode: 'HTML',
      ...replyTo,
    });
    return true;
  }
  if (!saved) return false;

  const st = await lessonState(lesson.id);
  const m = (ok: boolean, n: string) => `${ok ? '✅' : '⬜️'} ${n}`;
  await api('sendMessage', {
    chat_id: chatId,
    text:
      `💾 <b>${lesson.title}</b> — ${saved} saqlandi\n\n` +
      `${m(st.video, 'Video')}   ${m(st.page, 'Sahifa')}   ${m(st.note, 'Qoida')}   ${m(st.pdf, 'Kitob')}\n\n` +
      `Hammasini birga tekshirish: <code>/dars ${no}</code>`,
    parse_mode: 'HTML',
    ...replyTo,
  });
  logEvt(chatId, `cap_${saved}`, lesson.title);
  return true;
}

async function testIdsFor(dars: number, bookNo = 0): Promise<string[]> {
  if (!dars) return [];
  if (bookNo) {
    const { data } = await sb.from('tests')
      .select('id').eq('book_no', bookNo).eq('is_active', true).contains('covers', [dars]).limit(20);
    return (data ?? []).map((t: any) => String(t.id));
  }
  const lesson = await findLesson(dars);
  if (!lesson) return [];
  const [{ data: links }, { data: legacy }] = await Promise.all([
    sb.from('lesson_tests').select('test_id').eq('lesson_id', lesson.id).limit(30),
    sb.from('tests').select('id').eq('lesson_id', lesson.id).eq('is_active', true).limit(20),
  ]);
  const ids = new Set<string>();
  for (const l of links ?? []) ids.add(String((l as any).test_id));
  for (const t of legacy ?? []) ids.add(String((t as any).id));
  return [...ids];
}

/** savolning testidan guruh test vaqtini (soniya) o'qiydi — admin /vaqt bilan o'zgartirgan */
async function quizSecFor(testId: string): Promise<number> {
  const id = String(testId ?? '').trim();
  if (!id) return 40;
  try {
    const { data } = await sb.from('tests').select('quiz_sec').eq('id', id).maybeSingle();
    const v = Math.round(Number((data as any)?.quiz_sec ?? 0));
    return Math.min(900, Math.max(5, v || 40));
  } catch { return 40; }
}

/** AI orqali ma'lum mavzudan test savollari generatsiya qiladi (diniy so'zlarsiz, Madina kitobi bo'yicha) */
async function genTestViaAI(topic: string, count: number): Promise<{ body: string; options: string[]; correct_index: number }[] | null> {
  const sys = 'MAVZU: ' + String(topic).slice(0, 200) +
    '.  Bu mavzudan (Madina kitobi bo‘yicha, diniy so‘zlarsiz, amaliy arab tili) ' + count + ' ta vazifali test savoli tuz.' +
    'Faqat JSON qaytar: {"questions":[{"body":"savol","options":["a","b","c","d"],"correct_index":0}]}.' +
    'Izoh yoki boshqa matn yozma. Har bir savol 2-4 variantli, javob aniq bo‘lsin.';
  try {
    const g = await aiX('gen', {
      system: 'Sen test tuzuvchisan. Faqat JSON qaytar — izoh, salomlashuv yoki boshqa matn yo‘q.',
      text: sys,
      maxTokens: 1600,
      temperature: 0.4,
    });
    const ans = g.ok ? String(g.data?.answer ?? '') : '';
    if (!ans) return null;
    const m = ans.match(/\{[\s\S]*\}/);
    if (!m) return null;
    const parsed = JSON.parse(m[0]);
    const qs = parsed?.questions ?? [];
    if (!Array.isArray(qs) || qs.length < 1) return null;
    const out: { body: string; options: string[]; correct_index: number }[] = [];
    for (const q of qs.slice(0, count)) {
      const opts = Array.isArray(q?.options) ? q.options.map((o: any) => String(o)).filter(Boolean) : [];
      if (opts.length < 2) continue;
      out.push({ body: String(q?.body ?? '').slice(0, 290), options: opts.slice(0, 4), correct_index: Math.max(0, Math.min(Number(q?.correct_index ?? 0), opts.length - 1)) });
    }
    return out.length ? out : null;
  } catch { return null; }
}

/* ---------------- TEST QULFI (bitta chatda bitta faol test) ----------------
   Ikki marta /test bosilsa yoki Telegram update takrorlansa — ikkinchi test
   boshlanmaydi. Qulf `quiz_runs` dagi faol yozuvdan olinadi.
   YANGI: yuborish davomida `heartbeat_at` yangilanadi — yuboruvchi loop
   o'lgan bo'lsa (edge timeout / xato), qulf 90 soniyada o'zi bo'shaydi.
   Heartbeat'siz eski yozuvlar uchun 14 daqiqalik zaxira chegara qoladi. */
const RUN_TTL_MS = 14 * 60 * 1000;
const RUN_STALE_MS = 90 * 1000;
async function quizLocked(chatId: number): Promise<{ id: string; lesson_no: number | null } | null> {
  try {
    const { data } = await sb.from('quiz_runs')
      .select('id,created_at,heartbeat_at,lesson_no').eq('chat_id', chatId).eq('status', 'active')
      .order('created_at', { ascending: false }).limit(1).maybeSingle();
    if (!data) return null;
    const hb = (data as any).heartbeat_at ? new Date((data as any).heartbeat_at).getTime() : 0;
    const created = new Date((data as any).created_at ?? 0).getTime();
    const dead = hb ? Date.now() - hb > RUN_STALE_MS : Date.now() - created > RUN_TTL_MS;
    if (dead) {
      /* eski (o'lik) faol yozuvlar — barchasini yakunlaymiz */
      await sb.from('quiz_runs').update({ status: 'done' }).eq('chat_id', chatId).eq('status', 'active');
      logEvt(chatId, 'quiz_unlock', hb ? 'heartbeat to‘xtagan — qulf bo‘shadi' : 'eski yozuv — qulf bo‘shadi');
      return null;
    }
    return { id: (data as any).id, lesson_no: (data as any).lesson_no ?? null };
  } catch { return null; }
}
async function quizUnlock(chatId: number) {
  try {
    await sb.from('quiz_runs').update({ status: 'done' }).eq('chat_id', chatId).eq('status', 'active');
  } catch { /* jim */ }
}

/** faol run holati: 'active' | 'stopped' | 'done'.
 *  runId bo'lmasa (insert id qaytarmadi) — 'active' qaytaramiz: test baribir
 *  yuborilsin, tekshiruvsiz to'xtab qolmasin. */
async function quizRunStatus(runId: string): Promise<string> {
  if (!runId) return 'active';
  try {
    const { data } = await sb.from('quiz_runs').select('status').eq('id', runId).maybeSingle();
    return String((data as any)?.status ?? '');
  } catch { return 'active'; }
}

/** savollar orasidagi kutish: har ~2.5 soniyada run holatini tekshiradi va
 *  heartbeat yozadi. true — davom etamiz, false — test to'xtatildi. */
async function quizWait(runId: string, ms: number): Promise<boolean> {
  if (!runId) { await sleep(ms); return true; }
  const end = Date.now() + ms;
  let beatAt = Date.now();
  while (Date.now() < end) {
    await sleep(Math.min(2500, Math.max(200, end - Date.now())));
    if ((await quizRunStatus(runId)) !== 'active') return false;
    if (Date.now() - beatAt >= 20000) {
      beatAt = Date.now();
      await sb.from('quiz_runs').update({ heartbeat_at: new Date().toISOString() }).eq('id', runId).then(() => {}, () => {});
    }
  }
  await sb.from('quiz_runs').update({ heartbeat_at: new Date().toISOString() }).eq('id', runId).then(() => {}, () => {});
  return (await quizRunStatus(runId)) === 'active';
}

/** /toxtat — faol test(lar)ni to'xtatadi. Topilgan run ma'lumotini qaytaradi. */
async function stopQuizRuns(chatId: number, byId = 0): Promise<{ id: string; question_ids: string[]; lesson_no: number | null } | null> {
  try {
    const { data: runs } = await sb.from('quiz_runs')
      .select('id,question_ids,lesson_no,created_at').eq('chat_id', chatId).eq('status', 'active')
      .order('created_at', { ascending: false }).limit(3);
    if (!(runs ?? []).length) return null;
    await sb.from('quiz_runs').update({
      status: 'stopped', stopped_at: new Date().toISOString(), stopped_by: byId || null,
    }).eq('chat_id', chatId).eq('status', 'active');
    const run: any = (runs ?? [])[0];
    return { id: String(run.id), question_ids: (run.question_ids ?? []).map(String), lesson_no: run.lesson_no ?? null };
  } catch { return null; }
}

/** /davom — to'xtatilgan (yoki uzilib qolgan) testni QOLGAN savollaridan davom ettiradi */
async function resumeQuiz(chatId: number): Promise<boolean> {
  const busy = await quizLocked(chatId);
  if (busy) {
    await api('sendMessage', { chat_id: chatId, text: '⏳ Test hozir ketyapti — avval /toxtat bosing.' });
    return false;
  }
  const { data: run } = await sb.from('quiz_runs')
    .select('id,question_ids,lesson_no,book_no,test_id,sent_count,status')
    .eq('chat_id', chatId).in('status', ['stopped', 'done'])
    .order('created_at', { ascending: false }).limit(1).maybeSingle();
  const allIds: string[] = Array.isArray((run as any)?.question_ids) ? ((run as any).question_ids as any[]).map(String) : [];
  if (!run || !allIds.length) {
    await api('sendMessage', { chat_id: chatId, text: 'Davom ettiradigan test topilmadi. Yangi test: /test 4 5' });
    return false;
  }
  const sent = Math.min(Number((run as any).sent_count ?? 0), allIds.length);
  if (sent >= allIds.length) {
    await api('sendMessage', { chat_id: chatId, text: 'Oxirgi testning barcha savollari yuborilgan. Yangi test: /test 4 5' });
    return false;
  }
  const rest = allIds.slice(sent);
  const { data: qs } = await sb.from('questions')
    .select('id,body,options,correct_index,test_id,order_index').in('id', rest).limit(60);
  const pool = (qs ?? []).filter((q: any) => Array.isArray(q.options) && q.options.length >= 2);
  /* tartibni asl run bo'yicha saqlaymiz */
  const order = new Map(rest.map((id, i) => [id, i]));
  pool.sort((a: any, b: any) => (order.get(String(a.id)) ?? 99) - (order.get(String(b.id)) ?? 99));
  if (!pool.length) {
    await api('sendMessage', { chat_id: chatId, text: 'Qolgan savollar topilmadi (o‘chirilgan bo‘lishi mumkin).' });
    return false;
  }
  /* runni qayta faollashtiramiz — yuborish davom etadi */
  await sb.from('quiz_runs').update({
    status: 'active', stopped_at: null, heartbeat_at: new Date().toISOString(),
  }).eq('id', (run as any).id);
  const runId = String((run as any).id);
  const secs: number[] = [];
  for (const q of pool) secs.push(await quizSecFor(String(q.test_id ?? '')));
  const firstSec = secs[0] ?? 40;
  await api('sendMessage', {
    chat_id: chatId,
    text: `▶️ <b>Davom etamiz</b> — ${sent}/${allIds.length} savol yuborilgan edi.\nQolgan <b>${pool.length}</b> savol ketmoqda…`,
    parse_mode: 'HTML',
  });
  logEvt(chatId, 'quiz_resume', `run ${runId.slice(0, 8)} · ${sent}→${allIds.length}`);
  const runStart = Date.now();
  const LIMIT_MS = 780_000;
  let n = sent;
  let stopped = false;
  for (let i = 0; i < pool.length; i++) {
    const q = pool[i];
    if (Date.now() - runStart > LIMIT_MS) { logEvt(chatId, 'quiz_timeout', `${n}/${allIds.length} savol yuborildi`); break; }
    if ((await quizRunStatus(runId)) !== 'active') { stopped = true; break; }
    n += 1;
    await sendQuizButton(chatId, q, `${n}. `, undefined, secs[i] ?? firstSec);
    await sb.from('quiz_runs').update({ sent_count: n }).eq('id', runId).then(() => {}, () => {});
    if (i < pool.length - 1) {
      if (!(await quizWait(runId, (secs[i] ?? firstSec) * 1000))) { stopped = true; break; }
    }
  }
  if (stopped) {
    await sb.from('quiz_runs').update({ sent_count: n }).eq('id', runId).then(() => {}, () => {});
    logEvt(chatId, 'quiz_stopped', `resume · ${n}/${allIds.length}`);
    return true;
  }
  await quizUnlock(chatId);
  await api('sendMessage', {
    chat_id: chatId,
    text: `✅ <b>Test tugadi</b> — jami ${n} ta savol.\n🏅 Reyting: <code>/natija</code> · kim nima belgilagan: <code>/javoblar</code>`,
    parse_mode: 'HTML',
  });
  return true;
}

/** to'xtatilgan test bo'yicha natijani BIR MARTA chiqaradi (reported flag bilan).
 *  true — shu chaqiruv hisobotni yubordi; false — allaqachon yuborilgan. */
async function reportStoppedRun(chatId: number, run: { id: string; question_ids?: string[] }): Promise<boolean> {
  try {
    const { data: claimed } = await sb.from('quiz_runs')
      .update({ reported: true }).eq('id', run.id).eq('reported', false).select('id');
    if (!(claimed ?? []).length) return false;
  } catch { /* davom */ }
  const ids = (run.question_ids ?? []).map(String).filter(Boolean);
  if (ids.length) {
    await sendPollBreakdown(chatId, ids);
    await sendScore(chatId, 0, true, ids);
  } else {
    await sendScore(chatId, 0, true);
  }
  return true;
}

/** /toxtat buyrug'i: to'xtatadi + natijani darhol chiqaradi */
async function stopQuiz(chatId: number, byId = 0): Promise<boolean> {
  const run = await stopQuizRuns(chatId, byId);
  if (!run) {
    await api('sendMessage', { chat_id: chatId, text: 'Hozircha faol test yo‘q. Yangi test: /test 4 5' });
    return false;
  }
  await api('sendMessage', {
    chat_id: chatId,
    text: `⏹ <b>Test to‘xtatildi</b>${run.lesson_no ? ` (${run.lesson_no}-dars)` : ''}\nNatija va javoblar tahlili pastda 👇`,
    parse_mode: 'HTML',
  });
  await reportStoppedRun(chatId, run);
  logEvt(chatId, 'quiz_stop', `run ${run.id.slice(0, 8)} · ${run.question_ids.length} savol`);
  return true;
}

/** AI generatsiya qilgan testni chatga vaqtli ketma-ket javob bilan jo'natadi */
async function sendAiGeneratedTest(chatId: number, questions: { body: string; options: string[]; correct_index: number }[], topic: string, secOverride?: number) {
  const busy = await quizLocked(chatId);
  if (busy) {
    logEvt(chatId, 'quiz_busy', 'AI test — chatda allaqachon test ketmoqda', false);
    return;
  }
  const sec = secOverride && secOverride > 0 ? secOverride : 40;
  const { data: lt } = await sb.from('tests').insert({ title: `AI · ${String(topic).slice(0, 80)}`, is_active: true, duration_sec: sec * 60, quiz_sec: sec }).select('id').single();
  const testId = String((lt as any)?.id ?? '');
  const rows: any[] = questions.map((q, i) => ({ test_id: testId, body: q.body, options: q.options, correct_index: q.correct_index, points: 1, order_index: i }));
  const { data: insertedQs } = await sb.from('questions').insert(rows).select('id,order_index');
  const qidByOrder = new Map<number, string>((insertedQs ?? []).map((r: any) => [Number(r.order_index), String(r.id)]));
  await api('sendMessage', {
    chat_id: chatId,
    text: `📝 <b>Test</b> — ${String(topic).slice(0, 60)}\n${questions.length} ta savol · har bir savol <b>${sec} soniyadan keyin</b> o‘tib ketadi.`,
    parse_mode: 'HTML',
  });
  const { data: insertedRun } = await sb.from('quiz_runs').insert({
    chat_id: chatId, lesson_no: null, lesson_id: null,
    question_ids: rows.map((r, i) => qidByOrder.get(i) ?? '').filter(Boolean),
    status: 'active', test_id: testId, heartbeat_at: new Date().toISOString(),
  }).select('id').maybeSingle();
  const runId = String((insertedRun as any)?.id ?? '');
  logEvt(chatId, 'quiz_start', `AI · ${topic} · ${questions.length} savol · ${sec}s`);
  const runStart = Date.now();
  const LIMIT_MS = 780_000;
  let n = 0;
  let stopped = false;
  for (const q of questions) {
    if (Date.now() - runStart > LIMIT_MS) { logEvt(chatId, 'quiz_timeout', `${n}/${questions.length} savol yuborildi`); break; }
    if ((await quizRunStatus(runId)) !== 'active') { stopped = true; break; }
    n += 1;
    await sendQuizButton(chatId, { id: String(qidByOrder.get(n - 1) ?? ''), body: q.body, options: q.options, correct_index: q.correct_index, test_id: testId }, `${n}. `, undefined, sec);
    await sb.from('quiz_runs').update({ sent_count: n }).eq('id', runId).then(() => {}, () => {});
    if (n < questions.length) { logEvt(chatId, 'quiz_wait', `${n}/${questions.length} · ${sec}s`); if (!(await quizWait(runId, sec * 1000))) { stopped = true; break; } }
  }
  if (!stopped) await quizUnlock(chatId);
  if (stopped) {
    logEvt(chatId, 'quiz_stopped', `AI · ${n}/${questions.length} savol · to‘xtatildi`);
    return;
  }
  await api('sendMessage', { chat_id: chatId, text: `✅ <b>Test tugadi</b> — ${n} ta savol yuborildi.\n🏅 Reyting: <code>/natija</code>`, parse_mode: 'HTML' });
}

async function runQuiz(chatId: number, args: string[], secOverride?: number) {
  /* chatda test ketayotgan bo'lsa — yangisi boshlanmaydi (ikki test aralashmaydi) */
  const busy = await quizLocked(chatId);
  if (busy) {
    await api('sendMessage', {
      chat_id: chatId,
      text: `⏳ Bu chatda test ketmoqda${busy.lesson_no ? ` (${busy.lesson_no}-dars)` : ''}.\nTugashini kuting yoki /toxtat bilan yakunlang.`,
      parse_mode: 'HTML',
    });
    logEvt(chatId, 'quiz_busy', 'runQuiz — avvalgi test tugamagan', false);
    return;
  }
  const spec = String(args[0] ?? '').replace(/[^\d-]/g, '');
  const nums = args.map((a) => Number(String(a).replace(/[^\d]/g, ''))).filter((n) => !!n);

  let dars = 0;
  let bookNo = 0;
  if (spec.includes('-') && spec.length > 2) {
    const parts = spec.split('-');
    bookNo = Number(parts[0]);
    dars = Number(parts[1]);
  } else {
    dars = nums.length ? nums[0] : 0;
  }
  const countArg = spec.includes('-') ? nums[1] : nums[1];
  const count = Math.min(Math.max(countArg || 3, 1), 15);

  let ids = dars ? await testIdsFor(dars, bookNo) : [];
  if (!ids.length && !dars) {
    const { data: all } = await sb.from('tests').select('id').eq('is_active', true).limit(200);
    ids = (all ?? []).map((t: any) => String(t.id));
  }
  if (!ids.length) {
    await api('sendMessage', {
      chat_id: chatId,
      text: `Bu dars uchun test topilmadi.\n\nMisol: <code>/test 4 5</code> — 4-darsdan 5 savol\n<code>/test 2-5 5</code> — 2-kitob, 5-darsdan 5 savol`,
      parse_mode: 'HTML',
    });
    logEvt(chatId, 'quiz', 'test yo‘q: ' + String(spec || 'all'), false);
    return;
  }

  let { data: qs } = await sb.from('questions')
    .select('id,body,options,correct_index,test_id,order_index')
    .in('test_id', ids).limit(300);
  const pool: any[] = (qs ?? []).filter((q: any) => Array.isArray(q.options) && q.options.length >= 2);
  if (!pool.length) {
    /* dars/mavzu uchun test yo'q — AI orqali o'sha mavzudan test tuzib beramiz (diniy so'zlarsiz, Madina kitobi bo'yicha) */
    const lesson = dars && !bookNo ? await findLesson(dars) : null;
    const topic = lesson?.title ?? (bookNo ? `${bookNo}-kitob · ${dars}-dars` : `dars ${dars || 'aralash'}`);
    const aiTest = await genTestViaAI(topic, count);
    if (aiTest) {
      await sendAiGeneratedTest(chatId, aiTest, topic, secOverride);
      return;
    }
    await api('sendMessage', { chat_id: chatId, text: 'Bu darsda savollar yo‘q.' });
    logEvt(chatId, 'quiz', 'savol yo‘q', false);
    return;
  }
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const chosen = pool.slice(0, count);
  const lesson = dars && !bookNo ? await findLesson(dars) : null;
  const title = bookNo ? `${bookNo}-kitob · ${dars}-dars` : (lesson?.title ?? `dars ${dars || 'aralash'}`);

  // har bir savolning vaqti (soniya) — test o'zidan o'zligicha o'qiladi; secOverride bo'lsa barcha uchun shu
  const secs: number[] = [];
  for (const q of chosen) secs.push(await quizSecFor(String(q.test_id ?? '')));
  const firstSec = secOverride && secOverride > 0 ? secOverride : (secs[0] ?? 40);
  if (secOverride && secOverride > 0) for (let i = 0; i < secs.length; i++) secs[i] = secOverride;

  await api('sendMessage', {
    chat_id: chatId,
    text:
      `📝 <b>Interaktiv test</b> — ${title}\n` +
      `${chosen.length} ta savol · har bir savol <b>${firstSec} soniyadan keyin</b> avtomatik o‘tib ketadi.\n` +
      `Tugmani bosing, javob darhol tekshiriladi.\n` +
      `Javobdan keyin: /natija — reyting · /javoblar — kim nima belgiladi`,
    parse_mode: 'HTML',
  });
  const { data: runRow } = await sb.from('quiz_runs').insert({
    chat_id: chatId,
    lesson_no: dars || null,
    lesson_id: lesson?.id ?? null,
    book_no: bookNo || null,
    question_ids: chosen.map((q: any) => q.id),
    status: 'active',
    test_id: String((chosen[0] as any)?.test_id ?? '') || null,
    heartbeat_at: new Date().toISOString(),
  }).select('id').maybeSingle();
  const runId = String((runRow as any)?.id ?? '');
  logEvt(chatId, 'quiz_start', `${title} · ${chosen.length} savol · ${firstSec}s`);

  /* ketma-ket, vaqt bilan: 1-savol → kut → 2-savol → … (vaqtni /vaqt buyrug'i o'zgartiradi)
     YANGI: har savoldan oldin va kutish davomida run holati tekshiriladi —
     /toxtat bosilsa yuborish darhol to'xtaydi (qulf allaqachon bo'shatilgan). */
  const runStart = Date.now();
  const LIMIT_MS = 780_000; // 13 daqiqa — edge function timeout (900s) dan pastda qolamiz
  let n = 0;
  let stopped = false;
  for (const q of chosen) {
    if (Date.now() - runStart > LIMIT_MS) {
      logEvt(chatId, 'quiz_timeout', `${n}/${chosen.length} savol yuborildi`);
      break;
    }
    if ((await quizRunStatus(runId)) !== 'active') { stopped = true; break; }
    n += 1;
    await sendQuizButton(chatId, q, `${n}. `, undefined, secs[n - 1] ?? firstSec);
    await sb.from('quiz_runs').update({ sent_count: n }).eq('id', runId).then(() => {}, () => {});
    if (n < chosen.length) {
      logEvt(chatId, 'quiz_wait', `${n}/${chosen.length} · ${secs[n - 1] ?? firstSec}s`);
      if (!(await quizWait(runId, (secs[n - 1] ?? firstSec) * 1000))) { stopped = true; break; }
    }
  }
  if (stopped) {
    logEvt(chatId, 'quiz_stopped', `${n}/${chosen.length} savol yuborilgach to‘xtatildi`);
    return;
  }
  await quizUnlock(chatId);
  await api('sendMessage', {
    chat_id: chatId,
    text: `✅ <b>Test tugadi</b> — ${n} ta savol yuborildi.\n` +
      `🏅 Reyting: <code>/natija</code> · kim nima belgilagan: <code>/javoblar</code>`,
    parse_mode: 'HTML',
  });
}

async function onQuizAnswer(cq: any, qId: string, idxRaw: string) {
  const chatId = Number(cq?.message?.chat?.id ?? 0);
  const idx = Number(idxRaw);
  const { data: q } = await sb.from('questions')
    .select('id,body,options,correct_index,test_id,tests(lesson_id)')
    .eq('id', qId).maybeSingle();
  if (!q) {
    await api('answerCallbackQuery', { callback_query_id: cq.id, text: 'Savol topilmadi', show_alert: true });
    return;
  }
  const correct = Number((q as any).correct_index ?? 0);
  const ok = idx === correct;
  const right = String(((q as any).options ?? [])[correct] ?? '');
  const uid = Number(cq.from?.id ?? 0);
  const name = [cq.from?.first_name, cq.from?.last_name].filter(Boolean).join(' ') || cq.from?.username || 'A’zo';

  let lessonId: string | null = (q as any).tests?.lesson_id ?? null;
  if (!lessonId && (q as any).test_id) {
    const { data: lt } = await sb.from('lesson_tests').select('lesson_id')
      .eq('test_id', (q as any).test_id).limit(1);
    lessonId = (lt ?? [])[0]?.lesson_id ?? null;
  }

  await sb.from('quiz_answers').upsert({
    chat_id: chatId,
    user_id: uid,
    name,
    question_id: q.id,
    lesson_id: lessonId,
    is_correct: ok,
    choice: idx,
  }, { onConflict: 'chat_id,user_id,question_id' });

  await api('answerCallbackQuery', {
    callback_query_id: cq.id,
    text: ok ? `✅ To‘g‘ri! ${right}` : `❌ Noto‘g‘ri. To‘g‘ri javob: ${right}`,
    show_alert: !ok,
  });
  logEvt(chatId, 'quiz_answer', `${name}: ${ok ? 'to`g`ri' : 'xato'}`, ok);
  await maybeFinishRun(chatId, String(q.id));
}

/** to'plamdagi hamma savolga javob berilgan bo'lsa — reytingni guruhga yuboradi */
async function maybeFinishRun(chatId: number, questionId: string) {
  const { data: runs } = await sb.from('quiz_runs')
    .select('id,question_ids,lesson_no,lesson_id').eq('chat_id', chatId).eq('reported', false)
    .order('created_at', { ascending: false }).limit(4);
  for (const r of runs ?? []) {
    const ids: string[] = (r as any).question_ids ?? [];
    if (!ids.includes(questionId)) continue;
    const { data: ans } = await sb.from('quiz_answers')
      .select('question_id').eq('chat_id', chatId).in('question_id', ids).limit(2000);
    const done = new Set((ans ?? []).map((a: any) => String(a.question_id)));
    // oxirgi savolga javob keldi = test tugadi (yoki hammasi yechildi)
    const lastId = ids[ids.length - 1];
    if (done.has(lastId) || done.size >= ids.length) {
      await sb.from('quiz_runs').update({ reported: true }).eq('id', (r as any).id);
      await sendPollBreakdown(chatId, ids);
      await sendScore(chatId, 0, true, ids);
    }
    break;
  }
}

/* ---------------- savol-javob yozish (❓ Savol tugma) ----------------
   O'quvchi dars ostidagi «❓ Savol» tugmasi bosa → shaxsiy chatda savol yozish boshlanadi.
   Savol yozilgach ustoz/adminga Telegram xabari + ilova paneli orqali boradi,
   ustoz javob yozgan zahoti javob o'quvchiga yetkaziladi. */
async function staffTelegramIds(): Promise<number[]> {
  const { data } = await sb.from('profiles').select('telegram_id').in('role', ['admin', 'teacher']);
  return (data ?? []).map((p: any) => Number(p.telegram_id)).filter((n: number) => !!n);
}

/** «N» yoki «2-5» bo'yicha dars row (sendLesson mantig'iga o'xshash) */
async function lessonRowByArg(arg: string): Promise<any | null> {
  const raw = String(arg ?? '').trim();
  const bookMatch = raw.match(/(\d{1,2})\s*[-–—]\s*(\d{1,3})/);
  const bookNo = bookMatch ? Number(bookMatch[1]) : 0;
  const no = bookMatch ? Number(bookMatch[2]) : (Number(raw.replace(/[^\d]/g, '')) || 1);
  const { data: all } = await sb.from('lessons').select('id,title,order_index').order('order_index').limit(800);
  const rows: any[] = all ?? [];
  return (bookNo
    ? rows.find((l: any) => String(l.title ?? '').replace(/\s+/g, ' ').startsWith(`${bookNo}-kitob · ${no}-dars`))
    : rows.find((l: any) => Number(l.order_index) === no)
      ?? rows.find((l: any) => new RegExp(`^${no}\s*-\s*dars`, 'i').test(String(l.title ?? '')))
  ) ?? null;
}

/** o'quvchining savol yozilmagan (pending) threadi */
async function pendingQa(userId: number): Promise<any | null> {
  const { data: prof } = await sb.from('profiles').select('id').eq('telegram_id', userId).maybeSingle();
  if (!prof) return null;
  const { data } = await sb.from('qa_threads')
    .select('id,lesson_id')
    .eq('student_id', prof.id).eq('status', 'pending').is('question', null)
    .order('created_at', { ascending: false }).limit(1).maybeSingle();
  return data ?? null;
}

/** «❓ Savol» tugma bosildi — savol yozish sessiyasini boshlaydi */
async function startQa(chatId: number, arg: string, userId: number, isPrivate: boolean): Promise<void> {
  const dmChat = isPrivate ? chatId : userId;
  const lesson = await lessonRowByArg(arg);
  const { data: prof } = await sb.from('profiles').select('id,first_name').eq('telegram_id', userId).maybeSingle();
  if (!prof) {
    await api('sendMessage', {
      chat_id: dmChat,
      text: 'Avval ilovadan kirib ro‘yxatdan o‘ting (yoki bu chatga <code>/start</code> yuboring) — keyin savol yozishingiz mumkin.',
      parse_mode: 'HTML', reply_markup: kbFor(dmChat),
    });
    return;
  }
  /* dars topilmasa ham savol yozish mumkin — dars siz umumiy savol */
  const { data: thread } = await sb.from('qa_threads')
    .insert({ student_id: prof.id, lesson_id: lesson?.id ?? null, chat_id: chatId, question: null, status: 'pending' })
    .select('id').single();
  const r: any = await api('sendMessage', {
    chat_id: dmChat,
    text:
      (lesson
        ? `❓ <b>${lesson.order_index}-dars bo‘yicha savol yozing</b>\n\n`
        : `❓ <b>Savolingizni yozing</b>\n\n`) +
      `Savolingizni bu xabarga reply qilib (yoki shu chatda yozib) yuboring — ustozga darhol boradi,` +
      ` javob sizga shu yerda chiqadi ✅`,
    parse_mode: 'HTML',
    reply_markup: kbFor(dmChat),
  });
  if (r?.ok && r?.result?.message_id) {
    await sb.from('qa_prompts').insert({ thread_id: thread.id, chat_id: dmChat, message_id: r.result.message_id });
  }
  logEvt(chatId, 'qa_start', lesson ? `${lesson.order_index}-dars` : 'umumiy savol');
}

/** savol keldi — saqlab ustozga yetkazadi */
async function finishQaQuestion(thread: any, chatId: number, fromId: number, text: string): Promise<boolean> {
  const q = cut(String(text).trim(), 1500);
  if (!q) return false;
  await sb.from('qa_threads').update({ question: q }).eq('id', thread.id);
  const { data: prof } = await sb.from('profiles').select('first_name,last_name,username').eq('telegram_id', fromId).maybeSingle();
  const name = [prof?.first_name, prof?.last_name].filter(Boolean).join(' ') || prof?.username || 'O‘quvchi';
  const { data: lesson } = await sb.from('lessons').select('title,order_index').eq('id', thread.lesson_id).maybeSingle();
  await notifyStaff(
    `🙋 <b>${name}</b> savol yozdi · ${lesson?.order_index ?? ''}-dars\n\n` +
    `<b>Savol:</b> ${cut(q, 700)}\n\n` +
    `Javob: ilova → Ustoz → Savol-javob (yoki <code>/javob ${thread.id}</code>)`,
  );
  logEvt(chatId, 'qa_question', cut(q, 80));
  return true;
}

async function notifyStaff(text: string) {
  const ids = await staffTelegramIds();
  await Promise.all(ids.map((id) =>
    api('sendMessage', { chat_id: id, text, parse_mode: 'HTML' }).catch(() => null)));
}

/** kelib tushgan xabar — savol bo'lsa saqlaydi (yoki e'tiborsiz qoldiradi) */
async function captureQaQuestion(chatId: number, fromId: number, msg: any): Promise<boolean> {
  if (!msg) return false;
  const isPrivate = String(msg.chat?.type ?? '') === 'private';
  if (isPrivate) {
    // shaxsiy chat: pending thread bo'lsa — matnli xabar savol hisoblanadi
    const text = String(msg.text ?? msg.caption ?? '').trim();
    if (!text || text.startsWith('/')) return false;
    const pending = await pendingQa(fromId);
    if (!pending) return false;
    return finishQaQuestion(pending, chatId, fromId, text);
  }
  // guruh: bizning «savolni reply qilib yozing» xabariga reply qilinsa
  const replyId = msg.reply_to_message?.message_id;
  const text = String(msg.text ?? msg.caption ?? '').trim();
  if (!replyId || !text || text.startsWith('/')) return false;
  const { data: prompt } = await sb.from('qa_prompts')
    .select('thread_id')
    .eq('chat_id', chatId).eq('message_id', replyId).limit(1).maybeSingle();
  if (!prompt) return false;
  const { data: prof } = await sb.from('profiles').select('id').eq('telegram_id', fromId).maybeSingle();
  if (!prof) return false;
  const { data: thread } = await sb.from('qa_threads').select('id').eq('id', prompt.thread_id).maybeSingle();
  if (!thread || thread.student_id !== prof.id || thread.question) return false;
  return finishQaQuestion(thread, chatId, fromId, text);
}

/** ustoz/admin javob yozadi — o'quvchiga yetkaziladi */
async function answerQa(staffId: number, threadId: string, answer: string): Promise<boolean> {
  const ans = cut(String(answer ?? '').trim(), 2000);
  if (!ans) return false;
  const { data: thread } = await sb.from('qa_threads')
    .select('id,student_id,question,status').eq('id', threadId).maybeSingle();
  if (!thread) return false;
  if (thread.status === 'answered') {
    await api('sendMessage', { chat_id: staffId, text: 'Bu savolga allaqachon javob yozilgan.' });
    return false;
  }
  await sb.from('qa_threads').update({
    answer: ans, status: 'answered', answered_at: new Date().toISOString(), teacher_id: staffId,
  }).eq('id', thread.id);
  const { data: prof } = await sb.from('profiles').select('telegram_id,first_name').eq('id', thread.student_id).maybeSingle();
  if (prof?.telegram_id) {
    await api('sendMessage', {
      chat_id: prof.telegram_id,
      text: `✅ <b>Savolingizga javob</b>\n\n❓ ${cut(String(thread.question ?? ''), 500)}\n\n✔️ ${ans}`,
      parse_mode: 'HTML', reply_markup: kbFor(prof.telegram_id),
    });
  }
  logEvt(staffId, 'qa_answer', cut(ans, 80));
  return true;
}

/** /savollar — ustoz/admin: kutilayotgan savollar ro'yxati */
async function sendQaList(chatId: number): Promise<void> {
  const { data } = await sb.from('qa_threads')
    .select('id,question,created_at,profiles!qa_threads_student_id_fkey(first_name,last_name),lessons(title,order_index)')
    .eq('status', 'pending').is('question', 'not.null')
    .order('created_at', { ascending: false }).limit(20);
  if (!(data ?? []).length) {
    await api('sendMessage', { chat_id: chatId, text: '📭 Kutilayotgan savollar yo‘q 👍' });
    return;
  }
  const lines = (data ?? []).map((t: any, i: number) =>
    `${i + 1}. <b>${t.lessons?.order_index ?? ''}-dars</b> · ${t.profiles?.first_name ?? ''}\n` +
    `<code>${t.id}</code>\n${cut(String(t.question ?? ''), 300)}`);
  for (let i = 0; i < lines.length; i += 2) {
    await api('sendMessage', {
      chat_id: chatId,
      text: `🙋 <b>Kutilayotgan savollar</b> (${(data ?? []).length})\n\n${lines.slice(i, i + 2).join('\n\n')}`,
      parse_mode: 'HTML',
    });
  }
  await api('sendMessage', {
    chat_id: chatId,
    text: 'Javob: <code>/javob &lt;id&gt; &lt;javob matni&gt;</code> — ilova → Ustoz → Savol-javob tabidan ham yozish mumkin.',
    parse_mode: 'HTML',
  });
}

/** /vaqt — ustoz/admin: har bir testning guruh test vaqti (soniya) */
async function sendVaqtList(chatId: number): Promise<void> {
  const { data } = await sb.from('tests')
    .select('id,title,quiz_sec,lessons(order_index)')
    .eq('is_active', true).order('created_at').limit(100);
  if (!(data ?? []).length) {
    await api('sendMessage', { chat_id: chatId, text: 'Testlar yo‘q — avval /tuz yoki quiz-bank bilan test yarating.' });
    return;
  }
  const lines = (data ?? []).map((t: any, i: number) =>
    `${i + 1}. ${t.lessons?.order_index ?? ''}-dars · ${cut(String(t.title ?? ''), 40)} — <b>${t.quiz_sec ?? 40} soniya</b>`);
  for (let i = 0; i < lines.length; i += 12) {
    await api('sendMessage', {
      chat_id: chatId,
      text: `⏱ <b>Test vaqtlari</b> (guruh testida har bir savol uchun)\n\n${lines.slice(i, i + 12).join('\n')}`,
      parse_mode: 'HTML',
    });
  }
  await api('sendMessage', {
    chat_id: chatId,
    text: 'O‘zgartirish: <code>/vaqt &lt;son&gt; &lt;soniya&gt;</code> — masalan <code>/vaqt 3 40</code>',
    parse_mode: 'HTML',
  });
}

async function setVaqt(chatId: number, numRaw: string, secRaw: string): Promise<void> {
  const num = Number(String(numRaw ?? '').replace(/[^\d]/g, ''));
  const sec = Math.round(Number(String(secRaw ?? '').replace(/[^\d]/g, '')));
  if (!num || !sec) {
    await api('sendMessage', {
      chat_id: chatId,
      text: 'Misol: <code>/vaqt 3 40</code> — 3-testning har bir savol vaqtini 40 soniyaga o‘rnatish.',
      parse_mode: 'HTML',
    });
    return;
  }
  const { data: tests } = await sb.from('tests')
    .select('id,title,quiz_sec').eq('is_active', true).order('created_at').limit(200);
  const target = (tests ?? [])[num - 1];
  if (!target) {
    await api('sendMessage', { chat_id: chatId, text: `${num}-test topilmadi — /vaqt ni ko‘ring.` });
    return;
  }
  await sb.from('tests').update({ quiz_sec: Math.min(900, Math.max(5, sec)) }).eq('id', target.id);
  logEvt(chatId, 'quiz_time_set', `${num}-test → ${sec}s`);
  await api('sendMessage', {
    chat_id: chatId,
    text: `✅ <b>${num}-test vaqti o‘zgardi</b> — ${target.title}\n⏱ Endi har bir savol <b>${Math.min(900, Math.max(5, sec))} soniyadan keyin</b> o‘tib ketadi.`,
    parse_mode: 'HTML',
  });
}

/** ilovadagi haqiqiy reyting (dars progresi + testlar) — guruhga yuboriladi */
async function sendAppRating(chatId: number) {
  const [{ data: prog }, { data: profs }, { data: atts }] = await Promise.all([
    sb.from('lesson_progress').select('student_id,score,stars,completed').limit(5000),
    sb.from('profiles').select('id,first_name,last_name,username').limit(3000),
    sb.from('test_attempts').select('student_id,score').eq('status', 'finished').limit(5000),
  ]);
  const nameOf = new Map<string, string>();
  for (const p of profs ?? []) {
    const n = [p.first_name, p.last_name].filter(Boolean).join(' ') || 'O‘quvchi';
    nameOf.set(String((p as any).id), (p as any).username ? `${n} (@${(p as any).username})` : n);
  }
  const agg = new Map<string, { name: string; points: number; done: number }>();
  const bump = (sid: string, points: number, done: number) => {
    const row = agg.get(sid) ?? { name: nameOf.get(sid) ?? 'O‘quvchi', points: 0, done: 0 };
    row.points += points;
    row.done += done;
    agg.set(sid, row);
  };
  for (const r of prog ?? []) {
    bump(String((r as any).student_id),
      Number((r as any).score ?? 0) + Number((r as any).stars ?? 0) * 5,
      (r as any).completed ? 1 : 0);
  }
  for (const a of atts ?? []) bump(String((a as any).student_id), Number((a as any).score ?? 0), 0);

  const list = [...agg.entries()]
    .filter(([, v]) => v.points > 0)
    .sort((a, b) => b[1].points - a[1].points)
    .slice(0, 10);
  if (!list.length) {
    await api('sendMessage', { chat_id: chatId, text: 'Reyting hali bo‘sh — ilovada birinchi testni yechib ko‘ring 👇', reply_markup: kb(chatId) });
    return;
  }
  const medal = (i: number) => ['🥇', '🥈', '🥉'][i] ?? `${i + 1}.`;
  const body = list.map(([, v], i) =>
    `${medal(i)} <b>${cut(v.name, 28)}</b> — ${v.points} ball${v.done ? ` · ${v.done} dars` : ''}`).join('\n');
  await api('sendMessage', {
    chat_id: chatId,
    text: `🏆 <b>Ilovadagi reyting</b>\n<i>dars progresi + testlar bo‘yicha</i>\n\n${body}\n\n` +
      '<i>To‘liq jadval ilovada: Reyting bo‘limi.</i>',
    parse_mode: 'HTML', reply_markup: kb(chatId),
  });
  logEvt(chatId, 'app_rating', `${list.length} o‘quvchi`);
  if (list.length >= 2) {
    await praiseTop(chatId, list.slice(0, 3).map(([, v]) => ({
      name: v.name, ok: v.points, all: v.done,
    })));
  }
}

async function sendScore(chatId: number, lessonNo = 0, final = false, onlyIds?: string[]) {
  const lesson = lessonNo ? await findLesson(lessonNo) : null;
  let q = sb.from('quiz_answers').select('user_id,name,is_correct').eq('chat_id', chatId).limit(5000);
  if (onlyIds && onlyIds.length) q = q.in('question_id', onlyIds);
  else if (lesson) q = q.eq('lesson_id', lesson.id);
  const { data } = await q;

  const agg = new Map<string, { name: string; ok: number; all: number }>();
  for (const a of data ?? []) {
    const key = String(a.user_id);
    const row = agg.get(key) ?? { name: a.name ?? 'A’zo', ok: 0, all: 0 };
    row.all += 1;
    if (a.is_correct) row.ok += 1;
    row.name = a.name ?? row.name;
    agg.set(key, row);
  }
  const list = [...agg.values()].sort((a, b) => b.ok - a.ok || a.all - b.all).slice(0, 10);
  if (!list.length) {
    await api('sendMessage', { chat_id: chatId, text: 'Hali hech kim test yechmadi. /test bilan boshlaymiz!' });
    return;
  }
  const body = list.map((r, i) =>
    `${i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `${i + 1}.`} ${r.name} — ${r.ok}/${r.all} to‘g‘ri`).join('\n');
  await api('sendMessage', {
    chat_id: chatId,
    text: `🏆 <b>${final ? 'Yakuniy reyting' : 'Natijalar'}</b>${lesson ? ` · ${lesson.title}` : ''}\n\n${body}\n\n` +
      (final ? '<i>Test yakunlandi ✅</i>' : '<i>Davomi bor — /test bilan yana savollar.</i>'),
    parse_mode: 'HTML',
  });
  logEvt(chatId, 'score', `${final ? 'final' : 'on-demand'} · ${list.length} o‘quvchi`);
  if (final && list.length >= 2) await praiseTop(chatId, list);
}

/** dars natijalari tugmasi: bot testidagi ballar + ilovadagi o‘quvchi natijalari */
async function sendLessonResults(chatId: number, arg: string) {
  const rawArg = String(arg ?? '').trim();
  const bm = rawArg.match(/(\d{1,2})\s*[-–—]\s*(\d{1,3})/);
  const bookNo = bm ? Number(bm[1]) : 0;
  const no = bm ? Number(bm[2]) : (parseDarsNo(rawArg) || Number(rawArg.replace(/[^\d]/g, '')) || 0);
  if (!no) {
    await api('sendMessage', { chat_id: chatId, text: 'Dars raqamini yozing. Misol: <code>/dars 3</code>', parse_mode: 'HTML' });
    return;
  }

  /* dars yozuvi (ilova natijalari uchun) */
  let lesson: any = null;
  if (bookNo) {
    const { data } = await sb.from('lessons').select('id,title,order_index')
      .ilike('title', `${bookNo}-kitob · ${no}-dars%`).limit(1);
    lesson = (data ?? [])[0] ?? null;
  } else {
    lesson = await findLesson(no);
  }
  const title = lesson?.title ?? (bookNo ? `${bookNo}-kitob · ${no}-dars` : `${no}-dars`);
  const medal = (i: number) => ['🥇', '🥈', '🥉'][i] ?? `${i + 1}.`;

  /* 1) Telegram testi — shu dars savollariga berilgan javoblar */
  const testIds = await testIdsFor(no, bookNo);
  const tgLines: string[] = [];
  if (testIds.length) {
    const { data: qs } = await sb.from('questions').select('id').in('test_id', testIds).limit(500);
    const qids = (qs ?? []).map((q: any) => String(q.id));
    if (qids.length) {
      let aq = sb.from('quiz_answers').select('user_id,name,is_correct').in('question_id', qids).limit(5000);
      if (chatId < 0) aq = aq.eq('chat_id', chatId); /* guruhda — shu guruhdagilar; shaxsiy chatda — barchasi */
      const { data: ans } = await aq;
      const agg = new Map<string, { name: string; ok: number; all: number }>();
      for (const a of ans ?? []) {
        const key = String(a.user_id);
        const row = agg.get(key) ?? { name: a.name ?? 'A’zo', ok: 0, all: 0 };
        row.all += 1;
        if (a.is_correct) row.ok += 1;
        row.name = a.name ?? row.name;
        agg.set(key, row);
      }
      tgLines.push(...[...agg.values()]
        .sort((x, y) => y.ok - x.ok || x.all - y.all)
        .slice(0, 10)
        .map((r, i) => `${medal(i)} <b>${esc(r.name)}</b> — ${r.ok}/${r.all} to‘g‘ri`));
    }
  }

  /* 2) ilova natijalari — shu dars bo‘yicha to‘plangan ballar */
  const appLines: string[] = [];
  if (lesson?.id) {
    const [{ data: prog }, attsRes] = await Promise.all([
      sb.from('lesson_progress').select('student_id,score,stars').eq('lesson_id', lesson.id).limit(500),
      testIds.length
        ? sb.from('test_attempts').select('student_id,score').in('test_id', testIds).in('status', ['submitted', 'auto_finished']).limit(500)
        : Promise.resolve({ data: [] as any[] }),
    ]);
    const atts = (attsRes as any)?.data ?? [];
    const sids = [...new Set([
      ...((prog ?? []) as any[]).map((r) => String(r.student_id)),
      ...atts.map((a: any) => String(a.student_id)),
    ])];
    const names = new Map<string, string>();
    if (sids.length) {
      const { data: profs } = await sb.from('profiles').select('id,first_name,last_name').in('id', sids).limit(500);
      for (const p of profs ?? []) {
        names.set(String((p as any).id), [p.first_name, p.last_name].filter(Boolean).join(' ') || 'O‘quvchi');
      }
    }
    const agg = new Map<string, number>();
    for (const r of (prog ?? []) as any[]) {
      const sid = String(r.student_id);
      agg.set(sid, (agg.get(sid) ?? 0) + Number(r.score ?? 0) + Number(r.stars ?? 0) * 5);
    }
    for (const a of atts) {
      const sid = String(a.student_id);
      agg.set(sid, (agg.get(sid) ?? 0) + Number(a.score ?? 0));
    }
    appLines.push(...[...agg.entries()]
      .filter(([, v]) => v > 0)
      .sort((x, y) => y[1] - x[1])
      .slice(0, 10)
      .map(([sid, v], i) => `${medal(i)} <b>${esc(names.get(sid) ?? 'O‘quvchi')}</b> — ${v} ball`));
  }

  const parts: string[] = [`🏆 <b>Natijalar</b> · ${esc(title)}`];
  if (tgLines.length) parts.push(`\n📝 <b>Telegram testi</b>\n${tgLines.join('\n')}`);
  if (appLines.length) parts.push(`\n🎓 <b>Ilovadagi ballar</b>\n${appLines.join('\n')}`);
  if (!tgLines.length && !appLines.length) {
    parts.push('\nHali natijalar yo‘q 🌱\nBirinchi bo‘lib shu dars testini yeching — natijangiz shu yerda chiqadi.');
  }
  await api('sendMessage', {
    chat_id: chatId,
    text: `${parts.join('\n')}\n\n<i>Yangi test boshlash uchun «📝 Test» tugmasini bosing.</i>`,
    parse_mode: 'HTML',
    disable_web_page_preview: true,
    reply_markup: kbFor(chatId),
  });
  logEvt(chatId, 'lesson_results', `${title} · tg:${tgLines.length} app:${appLines.length}`);
}

/* ---------------- kim qaysi javobni belgiladi ---------------- */
/** qaysi variantni nechta odam belgiladi — telegram so'rovnomasi ko'rinishida */
async function sendPollBreakdown(chatId: number, questionIds: string[]) {
  const ids = questionIds.slice(0, 5);
  if (!ids.length) return;
  const [{ data: qs }, { data: ans }] = await Promise.all([
    sb.from('questions').select('id,body,options,correct_index').in('id', ids).limit(6),
    sb.from('quiz_answers').select('question_id,choice,is_correct').eq('chat_id', chatId).in('question_id', ids).limit(4000),
  ]);
  const byId = new Map<string, any>((qs ?? []).map((q: any) => [String(q.id), q]));
  const parts: string[] = [];
  for (const qid of ids) {
    const q = byId.get(qid);
    if (!q) continue;
    const picks = (ans ?? []).filter((a: any) => String(a.question_id) === qid && a.choice != null);
    if (!picks.length) continue;
    const total = picks.length;
    const opts: string[] = q.options ?? [];
    const right = Number(q.correct_index ?? 0);
    const rows = opts.map((opt: string, i: number) => {
      const n = picks.filter((p: any) => Number(p.choice) === i).length;
      const pct = Math.round((n / total) * 100);
      const filled = Math.max(0, Math.min(10, Math.round(pct / 10)));
      const bar = '▇'.repeat(filled) + '░'.repeat(10 - filled);
      return `${i === right ? '✅' : '▫️'} ${LETTER[i]}) ${cut(opt, 22)} — <b>${n}</b> kishi (${pct}%)\n<code>${bar}</code>`;
    }).join('\n');
    parts.push(`<b>${cut(String(q.body ?? ''), 90)}</b>\n${rows}`);
  }
  if (!parts.length) return;
  await api('sendMessage', {
    chat_id: chatId,
    text: `🗳 <b>Kim qaysi variantni belgiladi</b>\n\n${parts.join('\n\n')}`,
    parse_mode: 'HTML',
    disable_web_page_preview: true,
  });
  logEvt(chatId, 'poll_breakdown', `${ids.length} savol`);
}

/** eng faol o'quvchilarni maqtash */
async function praiseTop(chatId: number, list: { name: string; ok: number; all: number }[]) {
  if (!list.length) return;
  const top = list.slice(0, 3);
  const lines = top.map((r, i) => `${['🥇', '🥈', '🥉'][i]} <b>${cut(r.name, 26)}</b> — ${r.ok}/${r.all}`);
  await api('sendMessage', {
    chat_id: chatId,
    text:
      `👏 <b>Barakalla!</b>\n\n${lines.join('\n')}\n\n` +
      'Eng faol o‘quvchilar — shunday davom eting! Qolganlar ham peshqadamlar qatoriga qo‘shiling 💪',
    parse_mode: 'HTML',
  });
}

async function sendWho(chatId: number, lessonNo: number) {
  const lesson = lessonNo ? await findLesson(lessonNo) : null;
  let query = sb.from('quiz_answers')
    .select('question_id,user_id,name,is_correct,choice,created_at').eq('chat_id', chatId)
    .order('created_at', { ascending: false }).limit(400);
  if (lesson) query = query.eq('lesson_id', lesson.id);
  const { data: rows } = await query;
  if (!rows?.length) {
    await api('sendMessage', { chat_id: chatId, text: 'Hali javoblar yo‘q. /test bilan boshlang.' });
    return;
  }
  const qids = [...new Set(rows.map((r: any) => String(r.question_id)))].slice(0, 4);
  const { data: qs } = await sb.from('questions')
    .select('id,body,options,correct_index').in('id', qids).limit(8);
  const byQ = new Map<string, any>((qs ?? []).map((q: any) => [String(q.id), q]));

  const lines: string[] = [];
  for (const qid of qids) {
    const q = byQ.get(qid);
    if (!q) continue;
    const picks = rows.filter((r: any) => String(r.question_id) === qid);
    const opts: string[] = q.options ?? [];
    const right = opts[Number(q.correct_index ?? 0)] ?? '';
    const body = picks.slice(0, 12).map((p: any) => {
      const lb = p.choice == null ? '' : `${LETTER[Number(p.choice)] ?? '?'}) ${cut(String(opts[Number(p.choice)] ?? ''), 24)}`;
      return `${p.is_correct ? '✅' : '❌'} ${cut(String(p.name ?? 'A’zo'), 22)}${lb ? ' — ' + lb : ''}`;
    }).join('\n');
    lines.push(`<b>${cut(String(q.body ?? ''), 110)}</b>\n✅ to‘g‘ri: ${cut(right, 40)}\n${body}`);
  }
  await api('sendMessage', {
    chat_id: chatId,
    text:
      `👁 <b>Kim qaysi javobni belgiladi</b>${lesson ? ` · ${lesson.title}` : ''}\n\n` +
      lines.join('\n\n') +
      '\n\n<i>To‘liq tahlil ilovada: dars ostidagi «Kim qaysi javobni belgilagan».</i>',
    parse_mode: 'HTML',
  });
  logEvt(chatId, 'who', `${qids.length} savol`);
}

/* ---------------- /dars N — video dars + qoida + kitobni chatga yuborish ---------------- */
const isYt = (u: string) => /youtu\.be|youtube\.com/i.test(u);

async function sendLesson(chatId: number, arg: string) {
  /* «2-kitob» = 2-kitob; «2-5» = 2-kitob 5-dars; «5» = 1-kitob 5-dars */
  const rawArg = String(arg ?? '').trim();
  let bookNo = 0;
  let no = 0;
  const bookK = rawArg.match(/(\d{1,2})\s*-kitob/i);
  if (bookK) {
    bookNo = Number(bookK[1]);
    const rest = rawArg.replace(/^\d{1,2}\s*-kitob\s*/i, '').trim();
    no = parseDarsNo(rest) || 1;
  } else {
    const bookMatch = rawArg.match(/(\d{1,2})\s*[-–—]\s*(\d{1,3})/);
    if (bookMatch) {
      bookNo = Number(bookMatch[1]);
      no = Number(bookMatch[2]);
    } else {
      no = parseDarsNo(rawArg) || Number(rawArg.replace(/[^\d]/g, '')) || 1;
    }
  }
  const { data: all } = await sb.from('lessons')
    .select('id,title,order_index,video_url,page_url,pdf_url,video_tg').order('order_index').limit(800);
  const rows: any[] = all ?? [];
  const lesson: any = (bookNo
    ? rows.find((l: any) => String(l.title ?? '').replace(/\s+/g, ' ').startsWith(`${bookNo}-kitob · ${no}-dars`))
    : rows.find((l: any) => Number(l.order_index) === no)
      ?? rows.find((l: any) => new RegExp(`^${no}\\s*-\\s*dars`, 'i').test(String(l.title ?? ''))))
    ?? null;
  if (!lesson) {
    await api('sendMessage', {
      chat_id: chatId,
      text: 'Dars topilmadi. Misol: <code>/dars 3</code> yoki <code>/dars 2-5</code> (2-kitob, 5-dars).',
      parse_mode: 'HTML',
    });
    return;
  }
  const lessonRef: any = { id: lesson.id, title: lesson.title, order_index: lesson.order_index };
  const video = String(lesson.video_url ?? '').trim();
  const page = String(lesson.page_url ?? '').trim();
  const fileId = video.startsWith('tg:') ? video.slice(3) : '';
  const isYtUrl = isYt(video);

  /* page_no ni title dan ajratib olish */
  const titleMatch = String(lessonRef.title ?? '').match(/·\s*(\d{1,3})-sahifa/);
  const pageNo = titleMatch ? Number(titleMatch[1]) : 0;
  const head = pageNo ? `📚 ${lessonRef.order_index}-dars · ${pageNo}-sahifa` : `📚 ${lessonRef.order_index}-dars`;

  /* sahifa havolasi — to'g'ridan to'g'ri ochiladi */
  const pageLink = page ? (page.startsWith('tg:') ? `${FN}/tg-file?lesson=${lessonRef.id}&kind=page` : page) : '';
  /* video havolasi */
  const videoUrl = video
    ? (isYtUrl || /^https?:/i.test(video)) ? video : `${FN}/tg-file?lesson=${lessonRef.id}&kind=video`
    : '';
  /* 2 tugma — Sahifa + Test.
     Sahifa bo‘lmasa ham ilovadagi shu dars ochiladi (GitHub havolasi emas —
     t.me/<bot>?startapp=lesson_<id>, Telegram ichida ishlaydi). */
  const titleMatchEarly = String(lessonRef.title ?? '').match(/^(\d{1,2})-kitob · (\d{1,3})-dars/);
  const testArg = titleMatchEarly ? `${titleMatchEarly[1]}-${titleMatchEarly[2]}` : String(lessonRef.order_index);
  const lessonKb = {
    inline_keyboard: [[
      pageLink
        ? { text: '📄 Sahifa', url: pageLink }
        : lessonAppButton(chatId, String(lessonRef.id)),
      { text: '📝 Test', callback_data: `ltest|${testArg}` },
    ]],
  };
  const cap = head;

  /* video tashlash — üç türlü:
     1) tg: file_id → sendVideo (Telegram ichida player)
     2) YouTube URL → sendMessage bilan link (sendVideo ishlamaydi)
     3) boshqa URL → sendVideo (fayl yuklangan bo'lsa) */
  let sentVideo = false;
  if (fileId) {
    const r: any = await api('sendVideo', {
      chat_id: chatId, video: fileId, caption: cap, parse_mode: 'HTML',
      supports_streaming: true, width: 1280, height: 720, reply_markup: lessonKb,
    });
    sentVideo = !!r?.ok;
  } else if (isYtUrl) {
    /* YouTube — Telegram ichida ochish uchun link */
    const r: any = await api('sendMessage', {
      chat_id: chatId,
      text: `${cap}\n\n🎬 <a href="${videoUrl}">Videoni ochish</a>`,
      parse_mode: 'HTML',
      disable_web_page_preview: false,
      reply_markup: lessonKb,
    });
    sentVideo = !!r?.ok;
  } else if (video) {
    /* boshqa URL — sendVideo bilan */
    const r: any = await api('sendVideo', {
      chat_id: chatId, video: videoUrl, caption: cap, parse_mode: 'HTML',
      supports_streaming: true, width: 1280, height: 720, reply_markup: lessonKb,
    });
    sentVideo = !!r?.ok;
  }
  if (!sentVideo) {
    await api('sendMessage', {
      chat_id: chatId,
      text: `${cap}`,
      parse_mode: 'HTML',
      reply_markup: lessonKb,
    });
  }

  logEvt(chatId, 'lesson_pack', `${lessonRef.order_index}-dars${video ? '' : ' (video yo' + String.fromCharCode(0x2018) + 'q)'}`);
}
/** /havolalar — barcha darslarning havolalari (bazadan, bir zumda) */
async function sendAllLinks(chatId: number, arg = '') {
  const { data: all } = await sb.from('lessons')
    .select('id,title,order_index,video_url,page_url').order('order_index').limit(200);
  const rows = (all ?? []) as any[];
  if (!rows.length) {
    await api('sendMessage', { chat_id: chatId, text: 'Darslar topilmadi.' });
    return;
  }
  const only = Number(String(arg).replace(/[^\d]/g, '')) || 0;
  const list = only ? rows.filter((l) => Number(l.order_index) === only) : rows;
  const line = (l: any) => {
    const v = String(l.video_url ?? '').trim();
    const p = String(l.page_url ?? '').trim();
    const vLink = !v ? 'video yo‘q' : (isYt(v) || /^https?:/i.test(v) ? v : `${FN}/tg-file?lesson=${l.id}&kind=video`);
    const pLink = !p ? 'sahifa yo‘q' : (p.startsWith('tg:') ? `${FN}/tg-file?lesson=${l.id}&kind=page` : p);
    return `🎬 <a href="${vLink}">video</a>  ·  📄 <a href="${pLink}">sahifa</a>`;
  };
  const lines2 = list.map((l) => {
    const t = String(l.title ?? '').replace(/^\d+-dars\s*·?\s*/i, '').trim();
    return `<b>${l.order_index}-dars</b>${t ? ` · ${cut(t, 40)}` : ''}\n${line(l)}`;
  });
  await api('sendMessage', {
    chat_id: chatId,
    text: `🔗 <b>Darslar havolalari</b> · ${list.length} ta\n<i>Video va sahifa — har dars uchun bitta qatorda.</i>`,
    parse_mode: 'HTML', disable_web_page_preview: true,
  });
  for (let i = 0; i < lines2.length; i += 24) {
    await api('sendMessage', {
      chat_id: chatId,
      text: lines2.slice(i, i + 24).join('\n\n'),
      parse_mode: 'HTML', disable_web_page_preview: true,
    });
    await sleep(350);
  }
  logEvt(chatId, 'links', `${list.length} dars`);
}

/* ---------------- 109 darsni bazaga yozish (video + sahifa) ---------------- */
const SECTIONS = [
  { from: 1, to: 25, title: '1-kitob · 1–25-darslar' },
  { from: 26, to: 50, title: '1-kitob · 26–50-darslar' },
  { from: 51, to: 75, title: '1-kitob · 51–75-darslar' },
  { from: 76, to: 100, title: '1-kitob · 76–100-darslar' },
  { from: 101, to: 109, title: '1-kitob · 101–109-darslar' },
];

async function seedLessons(): Promise<string> {
  const { data: mods } = await sb.from('modules').select('id,title,order_index').order('order_index');
  const byTitle = new Map<string, string>((mods ?? []).map((m: any) => [String(m.title), String(m.id)]));
  const { data: anyLesson } = await sb.from('lessons').select('module_id').order('order_index').limit(1).maybeSingle();
  const { data: mod0 } = anyLesson?.module_id
    ? await sb.from('modules').select('course_id').eq('id', anyLesson.module_id).maybeSingle()
    : { data: null as any };
  const courseId = (mod0 as any)?.course_id ?? null;

  const ids = new Map<number, string>();
  for (const sec of SECTIONS) {
    let id = byTitle.get(sec.title) ?? '';
    if (!id) {
      const { data: created, error } = await sb.from('modules')
        .insert({ title: sec.title, order_index: sec.from, course_id: courseId })
        .select('id').single();
      if (error) return `modul xatosi: ${cut(String(error.message), 120)}`;
      id = String((created as any).id);
      byTitle.set(sec.title, id);
    }
    for (let n = sec.from; n <= sec.to; n++) ids.set(n, id);
  }

  const { data: existing } = await sb.from('lessons').select('id,order_index').limit(500);
  const have = new Map<number, string>((existing ?? []).map((l: any) => [Number(l.order_index), String(l.id)]));

  let upd = 0;
  let ins = 0;
  for (const l of LESSONS) {
    const patch: any = {
      title: `${l.n}-dars${l.page ? ` · ${l.page}-sahifa` : ''}`,
      video_url: l.video,
      page_url: l.sahifa,
      video_tg: l.tg,
      module_id: ids.get(l.n) ?? null,
      is_published: true,
      duration_min: l.n <= 11 ? 12 : 15,
    };
    const id = have.get(l.n);
    if (id) {
      const { error } = await sb.from('lessons').update(patch).eq('id', id);
      if (!error) upd++;
    } else {
      const { error } = await sb.from('lessons').insert({ ...patch, order_index: l.n });
      if (!error) ins++;
    }
  }
  return `${ins} yangi · ${upd} yangilandi · jami ${LESSONS.length}`;
}

/* ---------------- kitob qoidalaridan test savollari (bir marta) ---------------- */
async function seedRuleQuestions(): Promise<string> {
  const { data: lessons } = await sb.from('lessons').select('id,order_index').order('order_index').limit(200);
  const byNo = new Map<number, string>((lessons ?? []).map((l: any) => [Number(l.order_index), String(l.id)]));
  let added = 0;
  let skipped = 0;
  for (const q of RULE_Q) {
    const lessonId = byNo.get(q.lesson);
    if (!lessonId) { skipped++; continue; }
    const { data: test } = await sb.from('tests').select('id').eq('lesson_id', lessonId).limit(1).maybeSingle();
    if (!test?.id) { skipped++; continue; }
    const { data: dup } = await sb.from('questions').select('id').eq('test_id', test.id).eq('body', q.q).maybeSingle();
    if (dup?.id) { skipped++; continue; }
    const { data: last } = await sb.from('questions').select('order_index')
      .eq('test_id', test.id).order('order_index', { ascending: false }).limit(1).maybeSingle();
    const nextOrder = Number(last?.order_index ?? 0) + 1;
    const { error } = await sb.from('questions').insert({
      test_id: test.id, body: q.q, options: q.options, correct_index: q.correct,
      points: 10, order_index: nextOrder,
    });
    if (!error) added++;
  }
  return `${added} savol qo‘shildi · ${skipped} o‘tkazib yuborildi`;
}

/* ---------------- HTML quiz bankdan 15 savolli testlar (har bo'limga) ----------------
   Manba: frontend/public/seed/quiz-bank.json (ustoz bergan HTML quiz uslubi —
   4 kitob × 12 bo‘lim × 15 savol = 720). Bot uni GitHub'dan o'qiydi va bazaga
   idempotent yozadi: mavjud test/savol takrorlanmaydi. 1-kitob bo'limlari
   tegishli darslarga (lesson_tests) ulanadi; 2-kitob bo'limlari — YouTube
   sinxronida yaratilgan darslarga ulanadi. */
const QUIZ_BANK_URL =
  'https://raw.githubusercontent.com/samandarbek109-ship-it/medic_quiz/main/frontend/public/seed/quiz-bank.json';

async function ensureLessonTestLink(lessonId: string, testId: string): Promise<boolean> {
  try {
    const { data } = await sb.from('lesson_tests').select('*')
      .eq('lesson_id', lessonId).eq('test_id', testId).limit(1).maybeSingle();
    if (data) return false;
    const { error } = await sb.from('lesson_tests').insert({ lesson_id: lessonId, test_id: testId });
    return !error;
  } catch { return false; }
}

async function seedQuizBank(): Promise<string> {
  let bank: any = null;
  try {
    const r = await fetch(QUIZ_BANK_URL, { cache: 'no-store' });
    if (!r.ok) return `quiz-bank yuklanmadi: HTTP ${r.status}`;
    bank = await r.json().catch(() => null);
  } catch (e) { return `quiz-bank yuklanmadi: ${cut(String(e), 120)}`; }
  const books: any[] = bank?.books ?? [];
  if (!books.length) return 'quiz-bank bo‘sh';

  const { data: lessonRows } = await sb.from('lessons').select('id,order_index').limit(600);
  const byOrder = new Map<number, string>(
    (lessonRows ?? []).map((l: any) => [Number(l.order_index), String(l.id)]),
  );

  let testsNew = 0, testsUpd = 0, qAdded = 0, linksAdded = 0, sections = 0;
  for (const book of books) {
    for (const sec of book.sections ?? []) {
      sections += 1;
      const title = cut(`${book.book}-kitob · ${sec.title}`, 200);
      const covers: number[] = (sec.lessons ?? []).map((n: any) => Number(n)).filter((n: number) => !!n);
      const base: any = {
        title, book_no: Number(book.book), section_no: Number(sec.no),
        covers, kind: 'single', is_active: true, duration_sec: 900,
      };
      const { data: existing } = await sb.from('tests').select('id,lesson_id')
        .eq('book_no', base.book_no).eq('section_no', base.section_no).limit(1).maybeSingle();
      let testId: string | null = existing?.id ? String(existing.id) : null;

      if (!testId) {
        const firstLessonId = Number(book.book) === 1 && covers.length ? (byOrder.get(covers[0]) ?? null) : null;
        const { data, error } = await sb.from('tests')
          .insert({ ...base, lesson_id: firstLessonId }).select('id').single();
        if (error || !data) {
          return `test yaratilmadi (${title}): ${cut(String(error?.message ?? 'xato'), 140)} — supabase/migrations/0004 tekshiring`;
        }
        testId = String((data as any).id);
        testsNew += 1;
      } else {
        const patch: any = { ...base };
        if (Number(book.book) === 1 && covers.length && byOrder.get(covers[0])) {
          patch.lesson_id = byOrder.get(covers[0]);
        }
        const { error } = await sb.from('tests').update(patch).eq('id', testId);
        if (error) return `test yangilanmadi (${title}): ${cut(String(error.message), 140)}`;
        testsUpd += 1;
      }

      const { data: qs } = await sb.from('questions')
        .select('body,order_index').eq('test_id', testId).limit(500);
      const have = new Set((qs ?? []).map((q: any) => String(q.body)));
      let nextOrder = (qs ?? []).reduce((m: number, q: any) => Math.max(m, Number(q.order_index ?? 0)), -1) + 1;
      const rows: any[] = [];
      for (const q of sec.questions ?? []) {
        if (!q?.q || have.has(String(q.q))) continue;
        const opts: string[] = (q.opts ?? []).map((o: any) => String(o));
        if (opts.length < 2) continue;
        rows.push({
          test_id: testId, body: String(q.q), options: opts,
          correct_index: Math.max(0, Math.min(Number(q.ans ?? 0), opts.length - 1)),
          points: 1, order_index: nextOrder,
        });
        nextOrder += 1;
        have.add(String(q.q));
      }
      if (rows.length) {
        const { error } = await sb.from('questions').insert(rows);
        if (error) return `savollar yozilmadi (${title}): ${cut(String(error.message), 140)}`;
        qAdded += rows.length;
      }

      if (Number(book.book) === 1) {
        for (const ln of covers) {
          const lid = byOrder.get(ln);
          if (lid && (await ensureLessonTestLink(lid, testId))) linksAdded += 1;
        }
      }
    }
  }
  logEvt(null, 'quizbank_seed', `${sections} bo'lim · ${qAdded} savol · ${linksAdded} bog'lanish`);
  return `${sections} bo‘lim · ${testsNew} yangi test · ${testsUpd} tekshirildi · ${qAdded} savol qo‘shildi · ${linksAdded} bog‘lanish`;
}

/* ---------------- YouTube'dan darslarni avtomatik sinxronlash ----------------
   Ustoz kanalga yangi video yuklagach, cron (tg-youtube-feed yangilanishi bilan)
   shu funksiyani chaqiradi: bazada yo'q, kitob/dars raqami aniq videolar
   lessons jadvaliga qo'shiladi (1-kitob darslari allaqachon bor — o'tkaziladi),
   2-kitob va keyingi kitob darslari shu bo'lim testlariga ulanadi. */
async function syncYouTubeLessons(announce = true): Promise<string> {
  let feed: any = null;
  try {
    const r = await fetch(`${FN}/tg-youtube-feed?refresh=1`, { cache: 'no-store' });
    feed = await r.json().catch(() => null);
  } catch { /* pastda bo'sh qaytamiz */ }
  const videos: any[] = feed?.videos ?? [];
  if (!videos.length) return `youtube feed bo‘sh${feed?.error ? ` (${feed.error})` : ''}`;

  const { data: lessons } = await sb.from('lessons')
    .select('id,title,order_index,video_url').limit(800);
  const rows: any[] = lessons ?? [];
  const byVideo = new Map<string, any>(
    rows.map((l: any) => [String(l.video_url ?? '').trim().toLowerCase(), l]).filter(([k]) => !!k),
  );
  const byOrder = new Map<number, any>(rows.map((l: any) => [Number(l.order_index), l]));
  const byTitle = new Set(rows.map((l: any) => String(l.title ?? '')));
  let maxOrder = rows.reduce((m: number, l: any) => Math.max(m, Number(l.order_index ?? 0)), 0);

  const { data: mods } = await sb.from('modules')
    .select('id,title,order_index,course_id').order('order_index');
  const modByTitle = new Map<string, string>((mods ?? []).map((m: any) => [String(m.title), String(m.id)]));
  let courseId = (mods ?? [])[0]?.course_id ?? null;
  if (!courseId) {
    try {
      const { data: cs } = await sb.from('courses').select('id').limit(1);
      courseId = (cs ?? [])[0]?.id ?? null;
    } catch { /* modul yaratilmasa dars ham yaratilmaydi — keyingi sinxronda qayta uriniladi */ }
  }
  async function moduleFor(book: number, lesson: number): Promise<string | null> {
    const from = Math.floor((lesson - 1) / 10) * 10 + 1;
    const title = `${book}-kitob · ${from}–${from + 9}-darslar`;
    const have = modByTitle.get(title);
    if (have) return have;
    const { data, error } = await sb.from('modules')
      .insert({ title, order_index: book * 10000 + from, course_id: courseId })
      .select('id').single();
    if (error || !data) return null;
    modByTitle.set(title, String((data as any).id));
    return String((data as any).id);
  }

  const sorted = [...videos].sort((a: any, b: any) =>
    (Number(a.book ?? 99) - Number(b.book ?? 99)) ||
    (Number(a.lesson ?? 9999) - Number(b.lesson ?? 9999)) ||
    (Number(a.page ?? 9999) - Number(b.page ?? 9999)));
  let created = 0, existed = 0, skipped = 0;
  const fresh: any[] = [];

  for (const v of sorted) {
    const url = String(v.url ?? '').trim();
    const book = Number(v.book ?? 0);
    const lessonNo = Number(v.lesson ?? 0);
    const page = v.page ? Number(v.page) : 0;
    if (!url || !book || !lessonNo) { skipped += 1; continue; }
    if (byVideo.has(url.toLowerCase())) { existed += 1; continue; }
    if (book === 1 && byOrder.has(lessonNo)) { existed += 1; continue; }
    const title = `${book}-kitob · ${lessonNo}-dars${page ? ` · ${page}-sahifa` : ''}`;
    if (byTitle.has(title)) { existed += 1; continue; }

    const moduleId = await moduleFor(book, lessonNo);
    maxOrder += 1;
    const { data, error } = await sb.from('lessons').insert({
      title, video_url: url, module_id: moduleId, order_index: maxOrder,
      is_published: true, duration_min: 15,
    }).select('id,title').single();
    if (error || !data) { skipped += 1; maxOrder -= 1; continue; }
    created += 1;
    fresh.push({ ...(data as any), url });
    byVideo.set(url.toLowerCase(), data);
    byTitle.add(title);

    try {
      const { data: tests } = await sb.from('tests').select('id')
        .eq('book_no', book).eq('is_active', true).contains('covers', [lessonNo]).limit(1);
      const tid = (tests ?? [])[0]?.id;
      if (tid) await ensureLessonTestLink(String((data as any).id), String(tid));
    } catch { /* test hali seed qilinmagan bo'lishi mumkin — keyingi sinxron ulaydi */ }
  }

  /* Yangi darslar kam bo'lsa — kanallarga qisqa xabar (ko'p bo'lsa jim, sinxron yozuvi kifoya) */
  if (announce && fresh.length && fresh.length <= 3) {
    for (const c of await managedChannels()) {
      for (const f of fresh) {
        await api('sendMessage', {
          chat_id: c.chat_id,
          text: `🆕 <b>Yangi dars chiqdi</b>\n\n${esc(f.title)}\n\nVideo ilovada ham shu dars ichida — qoida, test va fleshkard bilan birga.`,
          parse_mode: 'HTML', disable_web_page_preview: true,
          reply_markup: { inline_keyboard: [[{ text: '🎬 Videoni ochish', url: f.url }]] },
        });
        await sleep(400);
      }
    }
  }

  logEvt(null, 'yt_sync', `yangi ${created} · bor ${existed} · o'tkazildi ${skipped}`);
  return `yangi ${created} dars · bor ${existed} · o‘tkazildi ${skipped}`;
}

async function fullSync(): Promise<string> {
  const a = await seedQuizBank();
  const b = await syncYouTubeLessons();
  return `quizbank: ${a} · youtube: ${b}`;
}

/* ---------------- Reklama-promo: har guruhga qiymat bilan (mini-dars + test) ----------------
   «Qo‘shiling» deb yalinmaydi — avval bugungi so‘z/savolni shu joyning o'zida beradi,
   keyin ilovadagi dars/test/reytingni ko'rsatadi. Bot qo'shilgan har bir chatga
   yuboriladi: qo'shilganda (my_chat_member), /promo bilan va kunlik cron bilan. */
function promoText(lessonsCount: number, questionsCount: number): string {
  const letters = ['A', 'B', 'C', 'D', 'E'];
  const w = BANK_WORDS[pickIdx(BANK_WORDS.length, 21)];
  const t = BANK_TESTS[pickIdx(BANK_TESTS.length, 11)];
  const g = BANK_GRAMMAR[pickIdx(BANK_GRAMMAR.length, 3)];
  return [
    `🌿 <b>1 daqiqada arab tili · ${fmtDate()}</b>`,
    '',
    `<b>${esc(w.ar)}</b> — <b>${esc(w.uz)}</b>`,
    `<i>${esc(w.tr)}</i>`,
    `<i>Misol:</i> ${esc(w.ex)} — ${esc(w.exUz)}`,
    '',
    '🧠 <b>Mini-savol</b>',
    esc(t.q),
    `Javob: <tg-spoiler>${letters[t.a]}) ${esc(t.opts[t.a])}</tg-spoiler>`,
    `<i>${esc(t.why)}</i>`,
    '',
    '📖 <b>Ilovada dars atrofida hammasi bir joyda:</b>',
    `• <b>${lessonsCount}</b> video dars — har birida sahifa va qoida`,
    `• Har darsdan <b>15 test</b> (bazada hozir ${questionsCount} savol)`,
    '• Fleshkard, reyting, jonli dars va AI ustoz',
    '• 🤖 AI ustoz: 🖼 rasm yuboring — tushuntiradi · 🎤 ovoz — eshitadi',
    '• 🎨 <code>/rasm</code> · 📐 <code>/diagramma</code> — chizib beradi',
    `• Bugungi qoida: ${esc(g.title)} — ${esc(g.body)}`,
    '',
    '🎁 Do‘stni taklif qiling (<code>/taklif</code>) — har biri uchun <b>+3 ball</b>!',
    '👇 Birinchi darsni shu yerda ochib ko‘ring — bir daqiqada o‘zingiz baho berasiz.',
  ].join('\n');
}

async function promoCounts(): Promise<{ lc: number; qc: number }> {
  let lc = LESSONS.length;
  let qc = 720;
  try {
    const a: any = await sb.from('lessons').select('id', { count: 'exact', head: true });
    if (typeof a?.count === 'number' && a.count > 0) lc = a.count;
    const b: any = await sb.from('questions').select('id', { count: 'exact', head: true });
    if (typeof b?.count === 'number' && b.count > 0) qc = b.count;
  } catch { /* son aniqlanmasa — taxminiy bazaviy sonlar qoladi */ }
  return { lc, qc };
}

async function sendPromo(chatId: number): Promise<boolean> {
  const { lc, qc } = await promoCounts();
  /* guruh/kanalda — t.me/<bot>?startapp (GitHub havolasi brauzerga chiqadi, web_app rad etiladi) */
  const appBtn = chatId > 0 && APP
    ? { text: '📖 Ilovani ochish', web_app: { url: APP } }
    : { text: '📖 Ilovani ochish', url: appLink() };
  const r: any = await api('sendMessage', {
    chat_id: chatId,
    text: promoText(lc, qc),
    parse_mode: 'HTML',
    disable_web_page_preview: true,
    reply_markup: {
      inline_keyboard: [
        [
          { text: '🎬 1-darsni shu yerda ko‘rish', callback_data: 'dars|1' },
          { text: '📝 Mini-test', callback_data: 'ptest|1' },
        ],
        [
          { text: '🎨 Rasm chizish', callback_data: 'menu|rasm' },
          { text: '📐 Diagramma', callback_data: 'menu|diagramma' },
        ],
        [{ text: '🎁 Do‘stni taklif qilish', callback_data: 'menu|taklif' }, appBtn],
      ],
    },
  });
  logEvt(chatId, 'promo', r?.ok ? 'yuborildi' : cut(String(r?.description ?? 'xato'), 100), !!r?.ok);
  return !!r?.ok;
}

async function promoPostedToday(): Promise<boolean> {
  const d = tgNow();
  const start = new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - 5 * 3600 * 1000,
  ).toISOString();
  try {
    const { data } = await sb.from('bot_events')
      .select('created_at').eq('kind', 'promo_post')
      .gte('created_at', start).limit(1);
    return !!data?.length;
  } catch { return false; }
}

/** barcha guruh+kanallarga promo (force=false bo'lsa kuniga bir marta) */
async function promoBroadcast(force = false): Promise<string> {
  const chats = await myChats();
  if (!chats.length) return 'chat yo‘q';
  if (!force && (await promoPostedToday())) return 'bugun yuborilgan';
  let sent = 0;
  for (const c of chats) {
    if (await sendPromo(Number(c.chat_id))) sent += 1;
    await sleep(450);
  }
  logEvt(null, 'promo_post', `promo ${sent}/${chats.length}`);
  return `${sent}/${chats.length} chatga yuborildi`;
}

/* ---------------- jamoaviy bellashuv (guruhda) ---------------- */
const BATTLE_Q = 5;
const teamOf = (uid: number) => (Math.abs(Number(uid) || 0) % 2 === 0 ? 'A' : 'B');

/** /bellashuv N — shu dars testidan 5 ta savol, jamoalar A/B */
async function battleStart(chatId: number, arg: string) {
  const no = Number(String(arg).replace(/[^\d]/g, '')) || 1;
  const lesson = await findLesson(no);
  if (!lesson) {
    await api('sendMessage', { chat_id: chatId, text: 'Misol: <code>/bellashuv 3</code>', parse_mode: 'HTML' });
    return;
  }
  const { data: test } = await sb.from('tests').select('id').eq('lesson_id', lesson.id).limit(1).maybeSingle();
  const { data: qsRaw } = test?.id
    ? await sb.from('questions').select('id,body,options,correct_index').eq('test_id', test.id).order('order_index').limit(BATTLE_Q)
    : { data: [] as any[] };
  const qs = (qsRaw ?? []) as any[];
  if (!qs.length) {
    await api('sendMessage', { chat_id: chatId, text: `⚔️ ${no}-dars uchun test savollari topilmadi.` });
    return;
  }
  await sb.from('battles').update({ finished_at: new Date().toISOString() })
    .eq('chat_id', chatId).is('finished_at', null);
  const { data: b, error } = await sb.from('battles')
    .insert({ chat_id: chatId, lesson_id: lesson.id, total: qs.length }).select('id').single();
  if (error || !b?.id) {
    await api('sendMessage', { chat_id: chatId, text: `Bellashuv boshlanmadi: ${cut(String(error?.message ?? ''), 120)}` });
    return;
  }
  await api('sendMessage', {
    chat_id: chatId,
    text:
      `⚔️ <b>Jamoaviy bellashuv</b> · ${cut(String(lesson.title ?? ''), 70)}\n\n` +
      `${qs.length} savol. Jamoangiz avtomatik aniqlanadi (A yoki B).\n` +
      `To‘g‘ri javob = 1 ball. So‘rovnomalar pastda — 60 soniya.\n\n` +
      `Natija: /bellashuv natija`,
    parse_mode: 'HTML',
  });
  const pollIds: any[] = [];
  for (let i = 0; i < qs.length; i++) {
    const q = qs[i];
    const opts = (Array.isArray(q.options) ? q.options : []).map(String).slice(0, 10);
    if (opts.length < 2) continue;
    const r: any = await api('sendPoll', {
      chat_id: chatId,
      question: cut(`${i + 1}/${qs.length} · ${String(q.body ?? '')}`, 290),
      options: opts,
      type: 'quiz',
      correct_option_id: Math.max(0, Math.min(opts.length - 1, Number(q.correct_index ?? 0))),
      is_anonymous: false,
      open_period: 60,
    });
    const pid = String(r?.result?.poll_id ?? '');
    if (pid) pollIds.push({ poll_id: pid, qindex: i });
    await sleep(350);
  }
  if (pollIds.length) {
    await sb.from('battle_polls').upsert(pollIds.map((x) => ({ ...x, battle_id: b.id })));
  } else {
    await api('sendMessage', {
      chat_id: chatId,
      text: '⚠️ So‘rovnoma yuborilmadi — botga guruhda «So‘rovnoma yuborish» huquqini bering.',
    });
  }
  logEvt(chatId, 'battle_start', `${no}-dars · ${pollIds.length} savol`);
}

/** poll_answer → ball yozish */
async function battleAnswer(pollId: string, user: any, optionIds: number[]) {
  const uid = Number(user?.id ?? 0);
  if (!uid) return;
  const { data: bp } = await sb.from('battle_polls')
    .select('battle_id,qindex,correct').eq('poll_id', pollId).maybeSingle();
  if (!bp) return;
  const ok = Number((optionIds ?? [])[0] ?? -1) === Number((bp as any).correct ?? 0);
  const name = [user?.first_name, user?.last_name].filter(Boolean).join(' ') || 'A’zo';
  const { data: prev } = await sb.from('battle_answers')
    .select('correct,total').eq('battle_id', (bp as any).battle_id).eq('telegram_id', uid).maybeSingle();
  await sb.from('battle_answers').upsert({
    battle_id: (bp as any).battle_id,
    telegram_id: uid,
    team: teamOf(uid),
    name,
    correct: Number(prev?.correct ?? 0) + (ok ? 1 : 0),
    total: Number(prev?.total ?? 0) + 1,
    answered_at: new Date().toISOString(),
  }, { onConflict: 'battle_id,telegram_id' });
}

/** /bellashuv natija — jamoalar hisobi */
async function battleFinish(chatId: number) {
  const { data: b } = await sb.from('battles').select('id,lesson_id,started_at')
    .eq('chat_id', chatId).is('finished_at', null)
    .order('started_at', { ascending: false }).limit(1).maybeSingle();
  if (!b?.id) {
    await api('sendMessage', { chat_id: chatId, text: 'Hozir faol bellashuv yo‘q. Boshlash: <code>/bellashuv 3</code>', parse_mode: 'HTML' });
    return;
  }
  const { data: ans } = await sb.from('battle_answers')
    .select('telegram_id,name,team,correct,total').eq('battle_id', b.id).limit(500);
  await sb.from('battles').update({ finished_at: new Date().toISOString() }).eq('id', b.id);
  const rows = (ans ?? []) as any[];
  if (!rows.length) {
    await api('sendMessage', { chat_id: chatId, text: '⚔️ Bellashuvda hech kim qatnashmadi.' });
    return;
  }
  const sum = (t: string) => rows.filter((r) => r.team === t).reduce((s, r) => s + Number(r.correct ?? 0), 0);
  const a = sum('A');
  const bb = sum('B');
  const winner = a === bb ? '🤝 Durang!' : a > bb ? '🏆 A jamoasi g‘olib!' : '🏆 B jamoasi g‘olib!';
  const top = [...rows].sort((x, y) => Number(y.correct) - Number(x.correct)).slice(0, 3)
    .map((r, i) => `${['🥇', '🥈', '🥉'][i]} ${cut(String(r.name ?? 'A’zo'), 40)} — ${r.correct} ball (${r.team})`).join('\n');
  await api('sendMessage', {
    chat_id: chatId,
    text:
      `⚔️ <b>Bellashuv natijasi</b>\n\n` +
      `🅰 A jamoa: <b>${a}</b> ball\n🅱 B jamoa: <b>${bb}</b> ball\n\n${winner}\n\n` +
      `<b>Eng faollar</b>\n${top}\n\nYana: <code>/bellashuv 1</code> · Havolalar: <code>/havolalar</code>`,
    parse_mode: 'HTML',
  });
  logEvt(chatId, 'battle_result', `A ${a} : ${bb} B`);
}

/** /holat N — shu darsda qaysi material bor */
async function sendStatus(chatId: number, noRaw: string) {
  const no = Number(String(noRaw).replace(/[^\d]/g, '')) || 0;
  const lesson = await findLesson(no);
  if (!lesson) {
    await api('sendMessage', { chat_id: chatId, text: 'Misol: <code>/holat 3</code>', parse_mode: 'HTML' });
    return;
  }
  const st = await lessonState(lesson.id);
  const m = (ok: boolean, n: string) => `${ok ? '✅' : '⬜️'} ${n}`;
  await api('sendMessage', {
    chat_id: chatId,
    text:
      `📋 <b>${lesson.title}</b>\n\n` +
      `${m(st.video, 'Video')}\n${m(st.page, 'Sahifa')}\n${m(st.note, 'Qoida')}\n${m(st.pdf, 'Kitob')}\n\n` +
      `Yuborish: <code>/dars ${no}</code>`,
    parse_mode: 'HTML',
    reply_markup: kbFor(chatId),
  });
}

/** kitob sahifasi rasmi: rasm bo‘lsa — photo, bo‘lmasa — document sifatida */
async function sendSahifa(chatId: number, page: string, lessonRef: any) {
  /* sahifa ilovadagi kitob beti bo'lsa — o'sha betning rasmi + havolasi */
  const bookNo = Number((page.match(/\/kitob\/(\d{1,2})/) ?? [])[1] ?? 0);
  if (!page.startsWith('tg:') && bookNo) {
    const img = `https://samandarbek109-ship-it.github.io/medic_quiz/book/${String(bookNo).padStart(2, '0')}.jpg`;
    const cap = `📄 <b>Sahifa</b> · ${cut(String(lessonRef.title ?? ''), 70)}\n` +
      `<a href="${page}">Qoida va misollar bilan ochish ↗</a>`;
    const r: any = await api('sendPhoto', { chat_id: chatId, photo: img, caption: cap, parse_mode: 'HTML' });
    if (r?.ok) return true;
    await api('sendMessage', {
      chat_id: chatId, text: cap, parse_mode: 'HTML', disable_web_page_preview: true,
      reply_markup: { inline_keyboard: [[{ text: '📄 Sahifani ochish', url: page }]] },
    });
    return true;
  }
  /* t.me post havolasi (ustozning sahifa kanali) — rasm emas, havola */
  if (/^https?:\/\/t\.me\//i.test(page)) {
    const no = String(lessonRef.order_index ?? '');
    await api('sendMessage', {
      chat_id: chatId,
      text: `📄 <b>Sahifa</b> · ${cut(String(lessonRef.title ?? ''), 70)}`,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
      reply_markup: { inline_keyboard: [[{ text: '📖 Sahifani ochish', url: page }]] },
    });
    logEvt(chatId, 'sahifa_link', `${no}-dars`);
    return true;
  }
  const src = page.startsWith('tg:') ? page.slice(3) : page;
  const link = `${FN}/tg-file?lesson=${lessonRef.id}&kind=page`;
  const cap =
    `📄 <b>Sahifa</b> · ${cut(String(lessonRef.title ?? ''), 70)}\n` +
    `<a href="${link}">kattalashtirib ochish ↗</a>`;
  const r: any = await api('sendPhoto', { chat_id: chatId, photo: src, caption: cap, parse_mode: 'HTML' });
  if (r?.ok) return true;
  const d: any = await api('sendDocument', { chat_id: chatId, document: src, caption: cap, parse_mode: 'HTML' });
  if (d?.ok) return true;
  await api('sendMessage', { chat_id: chatId, text: `📄 Sahifa: ${cut(page, 300)}`, parse_mode: 'HTML' });
  return false;
}

/* ---------------- /video N havola · /kitob N havola — darsga media biriktirish ---------------- */
async function attachMedia(chatId: number, rest: string, prof: any, kind: 'video' | 'pdf') {
  if (!['admin', 'teacher'].includes(String(prof?.role ?? ''))) {
    await api('sendMessage', { chat_id: chatId, text: 'Faqat ustoz/admin media qo‘shadi.' });
    return;
  }
  const m = rest.match(/(\d{1,2})\D+\s*(https?:\/\/\S+)/i);
  if (!m) {
    await api('sendMessage', {
      chat_id: chatId,
      text: kind === 'video'
        ? 'Misol: <code>/video 3 https://youtu.be/XXXX</code>'
        : 'Misol: <code>/kitob 3 https://.../kitob.pdf</code>',
      parse_mode: 'HTML',
    });
    return;
  }
  const no = Number(m[1]);
  const url = m[2];
  const { data: all } = await sb.from('lessons').select('id,title,order_index').order('order_index').limit(200);
  const lesson: any = (all ?? []).find((l: any) => Number(l.order_index) === no) ?? null;
  if (!lesson) {
    await api('sendMessage', { chat_id: chatId, text: 'Bunday dars topilmadi.' });
    return;
  }
  const patch = kind === 'video' ? { video_url: url } : { pdf_url: url };
  const { error } = await sb.from('lessons').update(patch).eq('id', lesson.id);
  if (error) {
    await api('sendMessage', { chat_id: chatId, text: `Saqlanmadi: ${cut(error.message, 120)}` });
    return;
  }
  logEvt(chatId, kind === 'video' ? 'video_set' : 'pdf_set', `${lesson.title} · ${url.slice(0, 60)}`);
  await api('sendMessage', {
    chat_id: chatId,
    text: `✅ <b>${lesson.title}</b> — ${kind === 'video' ? 'video' : 'kitob'} biriktirildi.\nTekshirish: <code>/dars ${no}</code>`,
    parse_mode: 'HTML',
  });
}

/* ---------------- /tuz mavzu 5 — AI test tuzadi va darhol boshlaydi ---------------- */
function extractJson(raw: string | null): any | null {
  if (!raw) return null;
  const s = String(raw).replace(/```json/gi, '```').split('```').join('');
  const start = s.indexOf('{');
  const end = s.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try { return JSON.parse(s.slice(start, end + 1)); } catch { return null; }
}

async function sendQuizFromTest(chatId: number, testId: string, title: string) {
  const busy = await quizLocked(chatId);
  if (busy) {
    logEvt(chatId, 'quiz_busy', 'sendQuizFromTest — chatda test ketmoqda', false);
    return;
  }
  const { data: qs } = await sb.from('questions')
    .select('id,body,options,correct_index,order_index').eq('test_id', testId).order('order_index').limit(20);
  const pool = (qs ?? []).filter((q: any) => Array.isArray(q.options) && q.options.length >= 2);
  if (!pool.length) {
    await api('sendMessage', { chat_id: chatId, text: 'Savollar yaratilmadi — mavzuni aniqroq yozing.' });
    return;
  }
  const { data: insRun } = await sb.from('quiz_runs').insert({
    chat_id: chatId, lesson_no: null, lesson_id: null, question_ids: pool.map((q: any) => q.id),
    status: 'active', test_id: testId, heartbeat_at: new Date().toISOString(),
  }).select('id').maybeSingle();
  const runId = String((insRun as any)?.id ?? '');
  await api('sendMessage', {
    chat_id: chatId,
    text: `📝 <b>${title}</b>\n${pool.length} savol · tugmani bosing, javob darhol tekshiriladi.\nYakunda: /natija · /javoblar`,
    parse_mode: 'HTML',
  });
  let n = 0;
  let stopped = false;
  for (const q of pool) {
    if ((await quizRunStatus(runId)) !== 'active') { stopped = true; break; }
    n += 1;
    await sendQuizButton(chatId, q, `${n}. `);
    await sb.from('quiz_runs').update({ sent_count: n }).eq('id', runId).then(() => {}, () => {});
    if (!(await quizWait(runId, 280))) { stopped = true; break; }
  }
  if (stopped) { logEvt(chatId, 'quiz_stopped', `test ${testId.slice(0, 8)} · ${n}/${pool.length}`); return; }
  await quizUnlock(chatId);
}

async function makeQuiz(chatId: number, fromId: number, rest: string, prof: any) {
  if (!['admin', 'teacher'].includes(String(prof?.role ?? ''))) {
    await api('sendMessage', { chat_id: chatId, text: 'Testni faqat ustoz/admin tuzadi. Mavjud testlar: /test 4 5' });
    return;
  }
  /* «/tuz 3-dars 5» — test AYNAN shu darsga bog'lanadi (sahifa/qoida asosida) */
  const lm = rest.match(/(\d{1,2})\s*[-–]?\s*dars/i);
  let lessonId = '';
  let lessonTitle = '';
  let rest2 = rest;
  if (lm) {
    const les = await findLesson(Number(lm[1]));
    if (les) {
      lessonId = String(les.id);
      lessonTitle = String(les.title ?? '');
      rest2 = rest.replace(lm[0], ' ').trim();
    }
  }
  const m = rest2.match(/(\d{1,2})\s*$/);
  const count = Math.min(Math.max(Number(m?.[1] ?? 5), 1), 10);
  let topic = (m ? rest2.slice(0, m.index) : rest2).trim();
  if (lessonId && !topic) {
    /* mavzu berilmagan — dars sarlavhasi va qoidasidan olamiz */
    const { data: note } = await sb.from('lesson_notes').select('body').eq('lesson_id', lessonId).maybeSingle();
    topic = `${lessonTitle}. ${cut(String(note?.body ?? '').trim(), 900)}`.trim();
  }
  if (!topic) {
    await api('sendMessage', {
      chat_id: chatId,
      text:
        'Misol: <code>/tuz arab alifbosi 5</code> — mavzu + savollar soni.\n' +
        'Darsga bog‘lash: <code>/tuz 3-dars 5</code> (test o‘sha dars ichida ko‘rinadi).',
      parse_mode: 'HTML',
    });
    return;
  }
  await api('sendChatAction', { chat_id: chatId, action: 'typing' });
  const prompt =
    `Test tuzuvchi sifatida faqat JSON qaytar. Mavzu: "${cut(topic, 120)}". ${count} ta savol tuz.\n` +
    'Har savolda 4 variant, faqat bittasi to\'g\'ri. O\'zbek tilida yoz, arabcha so\'zlar bo\'lsa izohi bilan.\n' +
    'Format: {"title":"qisqa nom","questions":[{"q":"savol matni","options":["1-variant","2-variant","3-variant","4-variant"],"a":0}]}\n' +
    'Boshqa hech qanday matn, izoh yoki ``` yozma.';
  const raw = await ai('chat', { telegramId: fromId || chatId, name: 'Ustoz', text: prompt });
  const json = extractJson(raw);
  const items: any[] = Array.isArray(json?.questions) ? json.questions : [];
  if (!items.length) {
    await api('sendMessage', { chat_id: chatId, text: 'AI test tuzolmadi. Mavzuni qisqaroq yozib qayta urinib ko‘ring.' });
    logEvt(chatId, 'quizgen', 'ai empty', false);
    return;
  }
  const title = cut(String(json?.title || `AI test · ${topic}`), 90);
  const { data: test, error } = await sb.from('tests').insert({
    title, covers: [], is_active: true, kind: 'single',
    ...(lessonId ? { lesson_id: lessonId } : {}),
  }).select('id').maybeSingle();
  if (error || !test?.id) {
    await api('sendMessage', { chat_id: chatId, text: 'Test saqlanmadi, keyinroq urinib ko‘ring.' });
    return;
  }
  const rows: any[] = [];
  items.slice(0, count).forEach((it: any, i: number) => {
    const options = (Array.isArray(it?.options) ? it.options : []).map((o: any) => String(o)).slice(0, 4);
    if (options.length < 2) return;
    const a = Number(it?.a);
    rows.push({
      test_id: test.id,
      body: cut(String(it?.q ?? ''), 400),
      options,
      correct_index: Number.isFinite(a) && a >= 0 && a < options.length ? a : 0,
      points: 1,
      order_index: i,
    });
  });
  if (!rows.length) {
    await sb.from('tests').delete().eq('id', test.id);
    await api('sendMessage', { chat_id: chatId, text: 'Savollar noto‘g‘ri keldi, qayta urinib ko‘ring.' });
    return;
  }
  await sb.from('questions').insert(rows);
  if (lessonId) {
    await sb.from('lesson_tests')
      .upsert({ lesson_id: lessonId, test_id: test.id }, { onConflict: 'lesson_id,test_id' })
      .then(() => {}, () => {});
  }
  logEvt(chatId, 'quizgen', `${title} · ${rows.length} savol${lessonId ? ' · darsga bog‘landi' : ''}`);
  await api('sendMessage', {
    chat_id: chatId,
    text:
      `✅ <b>${title}</b> — ${rows.length} savol tayyor.` +
      (lessonId ? `\n📎 <i>Shu dars ichida: ${cut(lessonTitle, 60)}</i>` : ''),
    parse_mode: 'HTML',
  });
  await sendQuizFromTest(chatId, test.id, title);
}

/* ---------------- owner buyruqlari: /admin /stats /users /ban /unban /broadcast /settings /live ---------------- */
async function resolveTarget(msg: any, rest: string): Promise<any | null> {
  const replyId = Number(msg?.reply_to_message?.from?.id ?? 0);
  const raw = rest.trim().replace(/^@/, '');
  if (replyId && !/^\d{4,}$/.test(raw)) return profileOf(replyId);
  if (!raw) return null;
  if (/^\d{4,}$/.test(raw)) return profileOf(Number(raw));
  const { data } = await sb.from('profiles')
    .select('id,telegram_id,first_name,last_name,username,role,is_blocked')
    .ilike('username', raw).limit(1);
  return (data ?? [])[0] ?? null;
}

async function ownerStats(): Promise<string> {
  const head = (t: string, f?: (q: any) => any) => {
    let q = sb.from(t).select('id', { count: 'exact', head: true });
    if (f) q = f(q);
    return q.then((r: any) => Number(r?.count ?? 0), () => 0);
  };
  const [users, students, teachers, admins, blocked, lessons, tests, qs, answers, attempts, chats] = await Promise.all([
    head('profiles'), head('profiles', (q) => q.eq('role', 'student')),
    head('profiles', (q) => q.eq('role', 'teacher')), head('profiles', (q) => q.eq('role', 'admin')),
    head('profiles', (q) => q.eq('is_blocked', true)),
    head('lessons'), head('tests'), head('questions'), head('quiz_answers'), head('test_attempts'),
    head('bot_groups'),
  ]);
  const { data: live } = await sb.from('live_sessions').select('id,title,is_live').eq('is_live', true).limit(3);
  return (
    '📊 <b>Statistika</b>\n\n' +
    `👥 Foydalanuvchi: <b>${users}</b> (o‘quvchi ${students} · ustoz ${teachers} · admin ${admins})\n` +
    `⛔ Bloklangan: ${blocked}\n` +
    `📚 Darslar: ${lessons} · testlar: ${tests} · savollar: ${qs}\n` +
    `✍️ Telegram javoblar: ${answers} · ilova urinishlari: ${attempts}\n` +
    `💬 Bot chatlari: ${chats}\n` +
    `🔴 Efir: ${(live ?? []).length ? (live ?? []).map((l: any) => l.title).join(', ') : 'hozir yo‘q'}`
  );
}

async function ownerUsers(rest: string): Promise<string> {
  let q = sb.from('profiles')
    .select('telegram_id,first_name,last_name,username,role,is_blocked')
    .order('created_at', { ascending: false }).limit(15);
  const term = rest.trim();
  if (term) {
    if (/^\d{4,}$/.test(term)) q = q.eq('telegram_id', Number(term));
    else q = q.or(`first_name.ilike.%${term}%,username.ilike.%${term}%`);
  }
  const { data } = await q;
  if (!data?.length) return 'Topilmadi. Misol: <code>/users Ali</code> yoki <code>/users 123456789</code>';
  const icon = (u: any) => (u.role === 'admin' ? '🛡' : u.role === 'teacher' ? '👨‍🏫' : '🎓');
  return '👥 <b>Foydalanuvchilar</b> (oxirgi 15)\n\n' + (data ?? []).map((u: any) =>
    `${icon(u)} ${[u.first_name, u.last_name].filter(Boolean).join(' ') || 'Nomsiz'}${u.username ? ` (@${u.username})` : ''}` +
    `${u.is_blocked ? ' ⛔' : ''}\n   <code>${u.telegram_id}</code> · ${u.role}`).join('\n');
}

async function ownerBan(msg: any, rest: string, prof: any, ban: boolean): Promise<string> {
  const target = await resolveTarget(msg, rest);
  if (!target) return 'Kimni? Javob qilib <code>/ban</code> yozing yoki <code>/ban 123456789</code>';
  if (String(target.role) === 'admin') return 'Adminni bloklab bo‘lmaydi.';
  await sb.from('profiles').update({ is_blocked: ban, updated_at: new Date().toISOString() })
    .eq('telegram_id', target.telegram_id);
  await sb.from('audit_logs').insert({
    actor_id: prof?.id ?? null, action: ban ? 'user_banned' : 'user_unbanned',
    entity: 'profile', entity_id: String(target.telegram_id), meta: {},
  }).then(() => {}, () => {});
  await api('sendMessage', {
    chat_id: target.telegram_id,
    text: ban
      ? '⛔ Hisobingiz vaqtincha bloklandi. Ustoz bilan bog‘laning: /adminga'
      : '✅ Hisobingiz qayta ochildi. Ilovaga kirishingiz mumkin.',
  }).then(() => {}, () => {});
  const name = [target.first_name, target.last_name].filter(Boolean).join(' ') || target.telegram_id;
  return `${ban ? '⛔ Bloklandi' : '✅ Ochilidi'}: <b>${name}</b>`;
}

async function ownerBroadcast(rest: string): Promise<string> {
  const body = rest.trim();
  if (!body) return 'Misol: <code>/broadcast Ertaga soat 20:00 da jonli dars</code>';
  const { data: users } = await sb.from('profiles')
    .select('telegram_id').eq('is_blocked', false).gt('telegram_id', 0).limit(3000);
  const chats = await myChats();
  let sentU = 0;
  for (const u of users ?? []) {
    const r: any = await api('sendMessage', { chat_id: u.telegram_id, text: body, parse_mode: 'HTML' });
    if (r?.ok) sentU += 1;
    await sleep(35);
  }
  let sentG = 0;
  for (const c of chats) {
    const r: any = await api('sendMessage', { chat_id: c.chat_id, text: body, parse_mode: 'HTML' });
    if (r?.ok) sentG += 1;
    await sleep(35);
  }
  await sb.from('bot_events').insert({ kind: 'broadcast', detail: body.slice(0, 200), ok: true }).then(() => {}, () => {});
  return `📣 <b>Yuborildi</b>\n\n• Shaxsiy chatlar: ${sentU}/${(users ?? []).length}\n• Guruh/kanallar: ${sentG}/${chats.length}`;
}

async function ownerSettings(rest: string): Promise<string> {
  const raw = rest.trim();
  if (raw.includes('=') || raw.includes('|')) {
    const [k, ...tail] = raw.split(/[=|]/);
    const key = k.trim();
    const val = tail.join('|').trim();
    if (!key) return 'Kalit kerak: <code>/settings welcome | Salom!</code>';
    await sb.from('app_settings').upsert({ key, value: val }, { onConflict: 'key' });
    return `✅ <b>${key}</b> = ${cut(val, 200)}`;
  }
  const { data } = await sb.from('app_settings').select('key,value').order('key').limit(30);
  if (!data?.length) return 'Sozlamalar bo‘sh. Misol: <code>/settings welcome | Salom!</code>';
  return '⚙️ <b>Sozlamalar</b>\n\n' + (data ?? []).map((r: any) =>
    `• <code>${r.key}</code> = ${cut(typeof r.value === 'string' ? r.value : JSON.stringify(r.value), 80)}`).join('\n') +
    '\n\nO‘zgartirish: <code>/settings kalit = qiymat</code>';
}

async function ownerLive(rest: string, prof: any): Promise<string> {
  const arg = rest.trim();
  const low = arg.toLowerCase();
  const { data: cur } = await sb.from('live_sessions')
    .select('id,title,is_live,room_url').eq('is_live', true).limit(3);

  if (low.startsWith('tugat') || low.startsWith('stop') || low.startsWith('yop')) {
    if (!cur?.length) return 'Hozir efir yo‘q.';
    let n = 0;
    for (const l of cur) {
      await sb.from('live_sessions').update({ is_live: false }).eq('id', l.id);
      n += 1;
    }
    for (const c of await myChats()) {
      await api('sendMessage', { chat_id: c.chat_id, text: '⏹ <b>Jonli efir tugadi.</b> Keyingi darsda ko‘rishguncha!', parse_mode: 'HTML' });
    }
    logEvt(null, 'live_stop', `${n} session`);
    return `⏹ ${n} ta efir tugatildi.`;
  }

  if (cur?.length && (low === '' || low === 'holat' || low === 'status')) {
    return '🔴 <b>Hozirgi efir</b>\n\n' + cur.map((l: any) => `• ${l.title}`).join('\n');
  }

  const title = arg && low !== 'holat' && low !== 'status' ? cut(arg, 90) : cut(`Jonli dars · ${new Date().toLocaleDateString('uz-UZ')}`, 90);
  const room = `https://meet.jit.si/mq-live-${Date.now().toString(36)}`;
  const { data: groups } = await sb.from('groups').select('id,name').limit(5);
  const groupId = (groups ?? [])[0]?.id ?? null;
  const { data: ins, error } = await sb.from('live_sessions').insert({
    title,
    group_id: groupId,
    starts_at: new Date().toISOString(),
    duration_min: 60,
    provider: 'jitsi',
    room_url: room,
    is_live: true,
  }).select('id').maybeSingle();
  if (error) return `Efir ochilmadi: ${cut(error.message, 160)}`;

  let sent = 0;
  if (groupId) {
    const { data: members } = await sb.from('group_members').select('profiles(telegram_id)').eq('group_id', groupId).limit(2000);
    for (const m of members ?? []) {
      const tid = Number((m as any).profiles?.telegram_id ?? 0);
      if (!tid) continue;
      const r: any = await api('sendMessage', {
        chat_id: tid,
        text: `🔴 <b>Jonli efir boshlandi!</b>\n\n📚 ${title}\n\nIlovaga kirib «Jonli dars» → «Darsga kirish» tugmasini bosing.`,
        parse_mode: 'HTML',
        reply_markup: kb(tid),
      });
      if (r?.ok) sent += 1;
      await sleep(35);
    }
  }
  for (const c of await myChats()) {
    await api('sendMessage', {
      chat_id: c.chat_id,
      text: `🔴 <b>Jonli efir boshlandi!</b>\n\n📚 ${title}\n\n👇 Efirga qo‘shilish uchun ilovani oching:`,
      parse_mode: 'HTML',
      reply_markup: kb(Number(c.chat_id)),
    });
  }
  logEvt(null, 'live_start', `${title}`);
  return `🔴 <b>Efir boshlandi</b>\n\n📚 ${title}\n👥 Xabar: ${sent} o‘quvchi + guruhlar\n\nTugatish: <code>/live tugat</code>`;
}

/** owner buyruqlari — true qaytsa boshqa handler ishlamaydi */
async function ownerCommand(cmd: string, rest: string, msg: any, prof: any): Promise<boolean> {
  const isOwnerCmd = ['/admin', '/stats', '/users', '/ban', '/unban', '/broadcast', '/settings', '/live'].includes(cmd);
  if (!isOwnerCmd) return false;
  const chatId = Number(msg.chat.id);
  if (String(prof?.role ?? '') !== 'admin') {
    await api('sendMessage', { chat_id: chatId, text: '⛔ Bu buyruq faqat platforma egasi (admin) uchun.' });
    logEvt(chatId, 'owner_denied', cmd);
    return true;
  }
  await api('sendChatAction', { chat_id: chatId, action: 'typing' });
  if (cmd === '/admin') {
    await api('sendMessage', {
      chat_id: chatId,
      text: '🛡 <b>Admin panel</b>\n\nDarslar, testlar, o‘quvchilar, to‘lovlar va jonli darslar — hammasi ilovada.',
      parse_mode: 'HTML',
      reply_markup: chatId > 0
        ? { inline_keyboard: [[{ text: '🛡 Admin panelni ochish', web_app: { url: APP } }]] }
        : { inline_keyboard: [[{ text: '🛡 Admin panelni ochish', url: appLink() }]] },
    });
    return true;
  }
  let out = '';
  if (cmd === '/stats') out = await ownerStats();
  else if (cmd === '/users') out = await ownerUsers(rest);
  else if (cmd === '/ban') out = await ownerBan(msg, rest, prof, true);
  else if (cmd === '/unban') out = await ownerBan(msg, rest, prof, false);
  else if (cmd === '/broadcast') out = await ownerBroadcast(rest);
  else if (cmd === '/settings') out = await ownerSettings(rest);
  else if (cmd === '/live') out = await ownerLive(rest, prof);
  await api('sendMessage', { chat_id: chatId, text: cut(out, 3900), parse_mode: 'HTML', disable_web_page_preview: true });
  logEvt(chatId, 'owner_cmd', `${cmd} ${cut(rest, 40)}`);
  return true;
}

/* ---------------- so'rovnoma (tugmali, kanalda ham) ---------------- */
async function runPoll(chatId: number, raw: string, fromId: number) {
  const parts = raw.split('|').map((x) => x.trim()).filter(Boolean);
  const question = cut(parts[0] ?? 'Savol', 250);
  const options = parts.slice(1, 11).map((o) => cut(o, 60));
  if (options.length < 2) {
    await api('sendMessage', {
      chat_id: chatId,
      text: 'Misol: <code>/sorovnoma Bugungi dars foydalimi? | Ha | Yo‘q</code>',
      parse_mode: 'HTML',
    });
    return;
  }
  const { data: run } = await sb.from('tg_polls')
    .insert({ chat_id: chatId, question, options, created_by: fromId || null })
    .select('id').maybeSingle();
  if (!run?.id) {
    await api('sendMessage', { chat_id: chatId, text: 'So‘rovnoma saqlanmadi, keyinroq urinib ko‘ring.' });
    logEvt(chatId, 'poll', 'insert failed', false);
    return;
  }
  const r: any = await api('sendMessage', {
    chat_id: chatId,
    text: `🗳 <b>${question}</b>\n\n<i>Javobni tugmadan tanlang</i>`,
    parse_mode: 'HTML',
    reply_markup: {
      inline_keyboard: options.map((o, i) => [{ text: `${LETTER[i]}) ${o}`, callback_data: `v|${run.id}|${i}` }]),
    },
  });
  logEvt(chatId, 'poll_send', question, !!r?.ok);
}

async function onVote(cq: any, pollId: string, idxRaw: string) {
  const idx = Number(idxRaw);
  const uid = Number(cq.from?.id ?? 0);
  const chatId = Number(cq?.message?.chat?.id ?? 0);
  const name = [cq.from?.first_name, cq.from?.last_name].filter(Boolean).join(' ') || 'A’zo';
  const { data: poll } = await sb.from('tg_polls').select('id,question,options').eq('id', pollId).maybeSingle();
  if (!poll) {
    await api('answerCallbackQuery', { callback_query_id: cq.id, text: 'So‘rovnoma topilmadi', show_alert: true });
    return;
  }
  const { error } = await sb.from('tg_poll_votes')
    .upsert({ poll_id: pollId, chat_id: chatId, user_id: uid, name, choice: idx }, { onConflict: 'poll_id,user_id' });
  const { data: votes } = await sb.from('tg_poll_votes').select('choice').eq('poll_id', pollId);
  const counts = new Map<number, number>();
  for (const v of votes ?? []) counts.set(Number(v.choice), (counts.get(Number(v.choice)) ?? 0) + 1);
  const total = (votes ?? []).length;
  const opts: string[] = poll.options ?? [];
  const best = opts.map((o, i) => `${LETTER[i]}) ${counts.get(i) ?? 0}`).join(' · ');
  await api('answerCallbackQuery', {
    callback_query_id: cq.id,
    text: error ? 'Ovoz saqlanmadi, qayta bosing' : `✅ Ovoz qabul qilindi (${total} ovoz)\n${best}`,
    show_alert: false,
  });
  logEvt(chatId, 'poll_vote', `${name}: ${opts[idx] ?? idx}`, !error);
}

/* ---------------- to'lov cheki ---------------- */
async function handleReceipt(msg: any, chatId: number, who: any, force = false) {
  const photo = Array.isArray(msg.photo) && msg.photo.length ? msg.photo[msg.photo.length - 1] : null;
  const doc = msg.document && /image\//.test(String(msg.document.mime_type ?? '')) ? msg.document : null;
  if (!photo && !doc) return false;
  /* MULTIMODAL: rasm har doim chek emas — chek faqat izohida to‘lov so‘zi bo‘lsa
     yoki «🧾 Bu chek» tugmasi bosilganda (force). Aks holda rasm AI ga tushuntiradi. */
  const RECEIPT_RE = /(chek|ч[её]к|kvitans|receipt|to.?lov|tolov|to.?lash|hisob.?vara|oylik|obuna|pul|so.?m\b|summa)/i;
  if (!force && !doc && !RECEIPT_RE.test(String(msg.caption ?? ''))) return false;

  const caption: string = String(msg.caption ?? '');
  const amount = Number((caption.match(/(\d[\d\s.]{2,})/)?.[1] ?? '').replace(/\D/g, '') || 0);
  const name = [who?.first_name, who?.last_name].filter(Boolean).join(' ') || msg.from?.first_name || 'O‘quvchi';

  const head =
    `🧾 <b>To‘lov cheki</b>\n` +
    `👤 ${name}\n` +
    (msg.from?.username ? `🔗 @${msg.from.username}\n` : '') +
    (amount ? `💰 ${fmtSom(amount)} so‘m\n` : '') +
    (caption ? `📝 ${caption.slice(0, 300)}\n` : '') +
    `🕒 ${new Date().toLocaleString('uz-UZ', { timeZone: 'Asia/Tashkent' })}`;

  const staff = await staffIds();
  await Promise.all(staff.map(async (id) => {
    const copied = await api('copyMessage', { chat_id: id, from_chat_id: chatId, message_id: msg.message_id });
    if (!copied?.ok) {
      if (photo) await api('sendPhoto', { chat_id: id, photo: photo.file_id, caption: head, parse_mode: 'HTML' });
      else if (doc) await api('sendDocument', { chat_id: id, document: doc.file_id, caption: head, parse_mode: 'HTML' });
    }
    await api('sendMessage', {
      chat_id: id, text: head, parse_mode: 'HTML',
      reply_markup: { inline_keyboard: [[{ text: '✅ To‘lovlarni tasdiqlash', web_app: { url: APP } }]] },
    });
  }));
  logEvt(chatId, 'receipt', `${name} · ${amount}`, true);

  try {
    if (who?.id) {
      let receiptPath: string | null = null;
      const fileId = photo?.file_id ?? doc?.file_id;
      if (fileId) {
        const f = await api('getFile', { file_id: fileId });
        const filePath = f?.result?.file_path;
        if (filePath) {
          const bin = await fetch(`https://api.telegram.org/bot${BOT}/${filePath}`);
          if (bin.ok) {
            const bytes = new Uint8Array(await bin.arrayBuffer());
            const ext = filePath.split('.').pop() || 'jpg';
            const path = `receipts/${who.id}/${Date.now()}.${ext}`;
            const up = await sb.storage.from('receipts').upload(path, bytes, {
              contentType: ext === 'png' ? 'image/png' : 'image/jpeg', upsert: true,
            });
            if (!up.error) receiptPath = path;
          }
        }
      }
      await sb.from('payments').insert({
        student_id: who.id, amount_uzs: amount || 0, method: 'telegram',
        receipt_url: receiptPath, status: 'pending', period_days: 30,
      });
    }
  } catch { /* baza yozilmasa ham rasm ustozga bordi */ }

  await api('sendMessage', {
    chat_id: chatId,
    text: '✅ <b>Chekingiz ustozga yuborildi!</b>\n\nTekshirilgach obuna yangilanadi. Holatni ilovadagi «To‘lov» bo‘limida ko‘rishingiz mumkin.',
    parse_mode: 'HTML', reply_markup: kb(chatId),
  });
  return true;
}

/* ---------------- TOPSHIRIQLAR: o'quvchi yuborgan ovoz / rasm / matn ----------------
   O'quvchi shaxsiy chatda botga ovozli xabar, rasm yoki matn yuborsa va izohida
   «topshiriq» (yoki dars raqami bilan «3-topshiriq») deb yozsa — student_submissions
   ga tushadi. Ustoz ilovadagi «Topshiriqlar» bo'limida ko'rib qabul/redo qiladi. */
const SUBMISSION_RE = /(topshiriq|vazifa|uyga\s*ish|homework|mashq\s*topshir)/i;

async function captureSubmission(msg: any, chatId: number, prof: any): Promise<boolean> {
  if (!prof || chatId <= 0) return false;
  const cap = String(msg.caption ?? msg.text ?? '').trim();
  if (!SUBMISSION_RE.test(cap)) return false;

  const voice = msg.voice ?? msg.video_note ?? null;
  const photo = msg.photo && msg.photo.length ? msg.photo[msg.photo.length - 1] : null;
  const vid = msg.video ?? null;
  const doc = msg.document ?? null;
  const fileId = voice?.file_id ?? photo?.file_id ?? vid?.file_id ?? doc?.file_id ?? null;

  let kind: 'voice' | 'photo' | 'video' | 'document' | 'text' = 'text';
  if (voice) kind = 'voice';
  else if (photo) kind = 'photo';
  else if (vid) kind = 'video';
  else if (doc) kind = 'document';

  const noM = cap.match(/(\d{1,3})\s*[-–]?\s*(?:dars)?\s*(?:topshiriq|vazifa|mashq)/i)
    ?? cap.match(/(?:topshiriq|vazifa|mashq)\s*[-–]?\s*(\d{1,3})/i);
  const no = noM ? Number(noM[1]) : 0;
  const lesson = no ? await findLesson(no) : null;

  /* matn qismi: «topshiriq» so'zini olib tashlaymiz */
  const body = cap.replace(/^[\s\S]*?(topshiriq|vazifa|uyga\s*ish|homework|mashq\s*topshir)[:\-–—]?\s*/i, '').trim() || null;

  /* faylni bazaga (receipts bucket) yuklaymiz — ustoz ilovadan ko'rishi uchun */
  let fileUrl: string | null = null;
  if (fileId) {
    try {
      const f: any = await api('getFile', { file_id: fileId });
      const fp = String(f?.result?.file_path ?? '');
      if (fp) {
        const bin = await fetch(`https://api.telegram.org/bot${BOT}/${fp}`);
        if (bin.ok) {
          const bytes = new Uint8Array(await bin.arrayBuffer());
          const ext = fp.split('.').pop() || 'bin';
          const path = `submissions/${prof.id}/${Date.now()}.${ext}`;
          const up = await sb.storage.from('receipts').upload(path, bytes, {
            contentType: msg.voice?.mime_type ?? msg.video?.mime_type ?? (kind === 'photo' ? 'image/jpeg' : 'application/octet-stream'),
            upsert: true,
          });
          if (!up.error) {
            const sg: any = await sb.storage.from('receipts').createSignedUrl(path, 60 * 60 * 24 * 365);
            fileUrl = sg?.data?.signedUrl ?? null;
          }
        }
      }
    } catch { /* fayl bo'lmasa ham matn saqlanadi */ }
  }

  const { error } = await sb.from('student_submissions').insert({
    chat_id: chatId,
    user_id: Number(prof.telegram_id ?? 0) || null,
    profile_id: prof.id,
    lesson_id: lesson?.id ?? null,
    kind,
    file_id: fileId,
    file_url: fileUrl,
    caption: cap.slice(0, 900),
    text: kind === 'text' ? body : (body ?? null),
    status: 'pending',
  });
  if (error) {
    logEvt(chatId, 'submission_fail', error.message, false);
    await api('sendMessage', { chat_id: chatId, text: `⚠️ Topshiriqni saqlab bo‘lmadi: ${cut(error.message, 140)}` });
    return true;
  }
  logEvt(chatId, 'submission', `${kind}${lesson ? ` · ${lesson.title}` : ''}`);
  await api('sendMessage', {
    chat_id: chatId,
    text:
      `✅ <b>Topshiriq qabul qilindi</b>${lesson ? ` · ${cut(String(lesson.title), 60)}` : ''}\n\n` +
      'Ustoz tekshirib, qabul qiladi yoki qayta ishlashga yuboradi — javob shu chatga keladi.\n' +
      '<i>Yana yuborish uchun ovoz/rasm izohiga «topshiriq» deb yozing.</i>',
    parse_mode: 'HTML',
  });
  return true;
}

/** /topshiriqim — o'quvchiga oxirgi topshiriqlari holati */
async function mySubmissions(chatId: number, prof: any) {
  if (!prof?.id) return;
  const { data } = await sb.from('student_submissions')
    .select('id,kind,status,review_note,created_at')
    .eq('profile_id', prof.id).order('created_at', { ascending: false }).limit(10);
  const rows = data ?? [];
  if (!rows.length) {
    await api('sendMessage', {
      chat_id: chatId,
      text: 'Hali topshiriq yubormagansiz.\n\nOvoz yoki rasm yuborib izohiga <code>topshiriq</code> deb yozing — ustoz tekshiradi.',
      parse_mode: 'HTML',
    });
    return;
  }
  const body = rows.map((r: any) => {
    const d = new Date(r.created_at).toLocaleDateString('uz-UZ', { day: '2-digit', month: '2-digit' });
    const st = r.status === 'accepted' ? '✅ qabul' : r.status === 'redo' ? '↺ qayta ishlash' : '⏳ kutilmoqda';
    const k = r.kind === 'voice' ? '🎤 ovoz' : r.kind === 'photo' ? '🖼 rasm' : r.kind === 'video' ? '🎬 video' : '✍️ matn';
    return `${st} · ${k} · ${d}${r.review_note ? `\n   💬 ${cut(String(r.review_note), 120)}` : ''}`;
  }).join('\n');
  await api('sendMessage', { chat_id: chatId, text: `📥 <b>Topshiriqlaringiz</b>\n\n${body}`, parse_mode: 'HTML' });
}

/* ---------------- «NIMALAR QILA OLASAN» — ikonkali tugmalar menyusi ----------------
   Matn yozish o'rniga bosiladigan tugmalar: dars, test, reyting, savol, topshiriq, AI.
   Har tugma callback orqali mos amalni ishga tushiradi (menu|<amal>). */
async function sendMenu(chatId: number, isStaff: boolean, privateChat = true) {
  const rows: { text: string; callback_data: string }[][][] = [];
  if (privateChat) {
    rows.push([
      [{ text: '📚 Dars 1', callback_data: 'dars|1' }, { text: '📝 Test', callback_data: 'ptest|1' }],
      [{ text: '🏆 Reyting', callback_data: 'menu|reyting' }, { text: '📥 Topshiriqlarim', callback_data: 'menu|topshiriq' }],
      [{ text: '❓ Savol berish', callback_data: 'menu|savol' }, { text: '🤖 AI ustoz', callback_data: 'menu|ai' }],
      [{ text: '🎨 Rasm chizish', callback_data: 'menu|rasm' }, { text: '📐 Diagramma', callback_data: 'menu|diagramma' }],
      [{ text: '🎁 Do‘stni taklif qilish', callback_data: 'menu|taklif' }, { text: '📖 Kitob · 23 qoida', callback_data: 'menu|kitob' }],
    ]);
  } else {
    rows.push([
      [{ text: '📚 1-dars', callback_data: 'dars|1' }, { text: '📝 Test boshlash', callback_data: 'menu|test' }],
      [{ text: '🏆 Reyting', callback_data: 'menu|reyting' }, { text: '📄 Qoida', callback_data: 'menu|qoida' }],
    ]);
  }
  if (isStaff) {
    rows.push([
      [{ text: '📋 Guruhlar', callback_data: 'menu|guruhlar' }, { text: '📊 Natijalar', callback_data: 'menu|natija' }],
      [{ text: '🗂 Savollar', callback_data: 'menu|savollar' }],
    ]);
  }
  const kbMenu: any = {
    inline_keyboard: [
      ...rows.flat(),
      [{ text: '📖 Ilovani ochish', ...(privateChat && APP ? { web_app: { url: APP } } : { url: appLink() }) }],
    ],
  };
  await api('sendMessage', {
    chat_id: chatId,
    text:
      '🎛 <b>Nimalar qila olaman?</b>\n\n' +
      'Quyidagi tugmalardan birini bosing — kerakli narsa darhol ochiladi.\n' +
      '<i>Yoki buyruq yozing: /dars 3 · /test 4 5 · /reyting</i>',
    parse_mode: 'HTML',
    reply_markup: kbMenu,
  });
  logEvt(chatId, 'menu', 'ikonkali menyu');
}

/* ---------------- yordam / diagnostika ---------------- */
const HELP = (admin: boolean) =>
  '🤖 <b>Edupoint · Arab tili</b>\n\n' +
  '<b>Darslar</b>\n' +
  '/dars 3 — dars ochish (video + sahifa)\n' +
  '/qoida 4 — qoidalar\n' +
  '/havolalar — barcha dars havolalari\n' +
  '/holat 3 — dars holati\n' +
  '/ochirish 3 — darsni o‘chirish (ustoz)\n\n' +
  '<b>Testlar</b>\n' +
  '/test 4 5 — 4-darsdan 5 savol\n' +
  '/test — interaktiv test\n' +
  '/toxtat — testni to‘xtatish (natija darhol chiqadi)\n' +
  '/davom — to‘xtatilgan testni davom ettirish\n' +
  '/natija — test natijalari\n' +
  '/reyting — guruh reytingi\n' +
  '/javoblar — javoblar tahlili\n\n' +
  '<b>Savol va topshiriq</b>\n' +
  '/savol — ustozga savol yozish\n' +
  '/topshiriqim — topshiriqlarim holati\n' +
  'Ovoz/rasm yuborib izohiga <code>topshiriq</code> yozing\n\n' +
  '/yordam — tugmali menyu\n\n' +
  '<b>AI · multimodal</b>\n' +
  '/ai savol — AI dan javob\n' +
  '🖼 Rasm yuboring — rasmni ko‘rib tushuntiradi\n' +
  '🎤 Ovoz yuboring — eshitib, yozib, javob beradi\n' +
  '🎨 /rasm olma daraxti — rasm chizadi\n' +
  '📐 /diagramma izofa — diagramma tuzadi\n' +
  '/tuz mavzu 5 — AI test tuzish\n\n' +
  '<b>🎁 Taklif</b>\n' +
  '/taklif — shaxsiy havola · har do‘st uchun +3 ball\n\n' +
  '<b>Guruh</b>\n' +
  '/kanallar — kanallar\n' +
  '/post 1 | matn — kanalga post\n' +
  '/kunlik — kunlik dars\n' +
  '/promo — mini-dars\n' +
  '/adminga matn — ustozga xabar\n\n' +
  '<b>Material</b>\n' +
  'Video/rasm yuborib izohda <code>3-dars</code> yozing.\n' +
  'Matn: <code>3-dars qoida: …</code>' +

  (admin
    ? '\n<b>Egasi uchun</b>\n' +
      '/admin — admin panelni ochish\n' +
      '/stats — statistika\n' +
      '/users Ali — foydalanuvchi qidirish\n' +
      '/ban · /unban — bloklash / ochish\n' +
      '/broadcast matn — hammani xabardor qilish\n' +
      '/settings — sozlamalar\n' +
      '/live [nom] — jonli efir · /live tugat\n' +
      '/elon nom | matn — e’lon\n' +
      '/yangila — YouTube darslari va 15 testlik bankni sinxronlash\n' +
      '/promo hammasi — barcha guruhlarga promo\n' +
      '/vaqt — test vaqtlari ro‘yxati · /vaqt 3 40 — 3-testga 40 soniya\n' +
      '/savollar — kutilayotgan savollar · /javob <id> matn — javob yozish\n' +
      '/debug — diagnostika\n'
    : '');

async function debugInfo(chatId: number, fromId: number, chatType: string): Promise<string> {
  const me: any = await api('getMe', {});
  const member: any = await api('getChatMember', { chat_id: chatId, user_id: fromId });
  const botMember: any = await api('getChatMember', { chat_id: chatId, user_id: me?.result?.id ?? 0 });
  const hook: any = await api('getWebhookInfo', {});
  const row = await chatRow(chatId);
  const prof = await profileOf(fromId);
  const { count } = await sb.from('quiz_answers').select('id', { count: 'exact', head: true }).eq('chat_id', chatId);

  /* guruh ma'lumotlari — Telegram API'dan */
  let groupInfo = '';
  if (chatType === 'group' || chatType === 'supergroup') {
    const chat: any = await api('getChat', { chat_id: chatId });
    const chatData = chat?.result ?? {};
    const total = Number(chatData?.message_count ?? 0);
    const members = Number(chatData?.members_count ?? 0);
    groupInfo = `\n📨 Guruh: ${chatData?.title ?? 'nomi yo‘q'} · ${members} a'zo · ${total} xabar`;
  }

  return (
    `🩺 <b>Diagnostika</b>\n\n` +
    `👤 Siz: ${prof?.role ?? 'profil yo‘q'} · Telegram: ${member?.result?.status ?? '?'}\n` +
    `🤖 Bot: ${me?.result?.username ?? '?'} · bu chatda: ${botMember?.result?.status ?? '?'}\n` +
    `💬 Chat: ${chatType} · ${row?.title ?? 'bazada yo‘q'} (${row?.kind ?? '—'})${groupInfo}\n` +
    `🔐 Maxfiylik (guruhlarda hamma xabarni ko‘rish): ${me?.result?.can_read_all_group_messages ? 'ochiq' : 'yopiq (buyruqlar baribir keladi)'}\n` +
    `🔗 Webhook: ${hook?.result?.url ? 'o‘rnatilgan' : 'YO‘Q'}\n` +
    `⏳ Navbatda: ${hook?.result?.pending_update_count ?? 0}\n` +
    `📎 allowed_updates: ${(hook?.result?.allowed_updates ?? []).join(', ') || '—'}\n` +
    `❗ Oxirgi xato: ${hook?.result?.last_error_message ?? '—'}\n` +
    `📝 Bu chatda yechilgan test javoblari: ${count ?? 0}`
  );
}

/* ---------------- kanallarni boshqarish: post, kunlik kontent, audio kitoblar ---------------- */

/** inline tugma: kanal/guruhda web_app ishlamaydi — t.me/<bot>?startapp ishlatiladi
    (u Mini App'ni shu chatning o‘zida ochadi; GitHub havolasi brauzerga chiqarib yuboradi) */
const kbFor = (chatId: number) => kb(chatId);

const BRAND_FOOT = '\n\n🌿 <i>Edupoint · Arab tili</i>';

/** matnni chiroyli ko'rinishga keltiradi (birinchi qator — sarlavha) */
function beautify(t: string): string {
  const s = String(t ?? '').trim();
  if (!s) return '';
  if (/<(b|i|u|s|code|pre|a|tg-spoiler)[\s>]/i.test(s)) return s;
  const lines = s.split('\n');
  const first = lines[0].trim();
  const rest = lines.slice(1).join('\n').trim();
  return rest ? `<b>${first}</b>\n\n${rest}` : `<b>${first}</b>`;
}

async function managedChannels(): Promise<any[]> {
  const { data } = await sb.from('bot_groups').select('chat_id,title,kind').eq('kind', 'channel').order('created_at');
  return data ?? [];
}

async function sendChannelList(chatId: number) {
  const chs = await managedChannels();
  if (!chs.length) {
    await api('sendMessage', {
      chat_id: chatId,
      text:
        '📢 <b>Hozircha kanal yo‘q</b>\n\n' +
        'Botni kanalingizga <b>admin</b> qilib qo‘shing — shundan keyin u shu yerda ko‘rinadi va\n' +
        '<code>/post</code>, <code>/kunlik</code>, <code>/audio</code> bilan boshqaraman.',
      parse_mode: 'HTML',
    });
    return;
  }
  const body = chs.map((c: any, i: number) => `${i + 1}. 📢 <b>${c.title}</b>`).join('\n');
  await api('sendMessage', {
    chat_id: chatId,
    text:
      `📋 <b>Bot boshqarayotgan kanallar</b>\n\n${body}\n\n` +
      '✍️ Post: <code>/post 1 | matn</code>\n' +
      '🖼 Rasm bilan: rasmga izoh yozib <code>/post 1 | matn</code>\n' +
      '📘 Kunlik dars: <code>/kunlik</code>\n' +
      '🧠 Kunlik savol: <code>/kunlik savol</code>\n' +
      '🎧 Audio kitoblar: <code>/audio</code>',
    parse_mode: 'HTML',
  });
}

/** /post [n] | matn — kanalga chiroyli post joylash */
async function publishPost(chatId: number, rest: string, prof: any, msg?: any) {
  const isStaff = ['admin', 'teacher'].includes(String(prof?.role ?? ''));
  const chs = await managedChannels();
  if (!chs.length) {
    await api('sendMessage', {
      chat_id: chatId,
      text: '📢 Kanal topilmadi. Botni kanalingizga admin qilib qo‘shing.',
      parse_mode: 'HTML',
    });
    return;
  }
  if (!isStaff) {
    await api('sendMessage', { chat_id: chatId, text: 'Postni faqat ustoz/admin joylaydi.' });
    return;
  }
  const body = String(rest ?? '').trim();
  if (!body) {
    await api('sendMessage', {
      chat_id: chatId,
      text:
        'Misol:\n<code>/post 1 | Bugun yangi audio kitob: Al-Ajurrumiyya 1-qism</code>\n' +
        '<code>/post barcha | Ertaga soat 20:00 da jonli dars</code>\n' +
        'Rasm bilan: rasmni yuboring, izohiga <code>/post 1 | matn</code> deb yozing.',
      parse_mode: 'HTML',
    });
    return;
  }

  const all = /^barcha\b/i.test(body);
  const m = body.match(/^(\d{1,2})\s*[|:]\s*([\s\S]+)$/);
  const text = beautify(m ? m[2] : body.replace(/^(barcha\s*[|:]?\s*)/i, '').replace(/^\|/, '').trim());
  if (!text) { await api('sendMessage', { chat_id: chatId, text: 'Matn bo‘sh.' }); return; }

  const here = chs.find((c: any) => Number(c.chat_id) === Number(chatId));
  const targets = all ? chs : [m ? (chs[Number(m[1]) - 1] ?? chs[0]) : (here ?? chs[0])];

  const photo = msg?.photo?.[msg.photo.length - 1]?.file_id;
  let sent = 0;
  const names: string[] = [];
  for (const c of targets) {
    const payload: any = {
      chat_id: c.chat_id,
      text: `${photo ? '' : text}${photo ? '' : BRAND_FOOT}`,
      parse_mode: 'HTML',
      disable_web_page_preview: false,
      reply_markup: kbFor(Number(c.chat_id)),
    };
    const r: any = photo
      ? await api('sendPhoto', {
          chat_id: c.chat_id,
          photo,
          caption: cut(`${text}${BRAND_FOOT}`, 1000),
          parse_mode: 'HTML',
          reply_markup: kbFor(Number(c.chat_id)),
        })
      : await api('sendMessage', payload);
    if (r?.ok) { sent += 1; names.push(c.title); }
    await sleep(400);
  }
  logEvt(chatId, 'channel_post_out', `${sent}/${targets.length} · ${cut(text, 60)}`);
  await api('sendMessage', {
    chat_id: chatId,
    text: sent
      ? `✅ Joylandi: ${names.map((n) => `<b>${n}</b>`).join(', ')}`
      : '❌ Joylanmadi — bot kanalda admin ekanini tekshiring (/debug).',
    parse_mode: 'HTML',
  });
}

/** /yoz mavzu — AI kanal uchun chiroyli post yozadi va joylaydi */
async function writeAndPost(chatId: number, topic: string, prof: any) {
  const isStaff = ['admin', 'teacher'].includes(String(prof?.role ?? ''));
  const t = String(topic ?? '').trim();
  if (!isStaff) {
    await api('sendMessage', { chat_id: chatId, text: 'Postni faqat ustoz/admin yozdiradi.' });
    return;
  }
  if (!t) {
    await api('sendMessage', {
      chat_id: chatId,
      text: 'Misol: <code>/yoz Al-Ajurrumiyya 1-qism taqdimoti</code>\nAI post yozadi va kanalga joylaydi.',
      parse_mode: 'HTML',
    });
    return;
  }
  await api('sendChatAction', { chat_id: chatId, action: 'typing' });
  const draft = await ai('chat', {
    telegramId: 0,
    name: 'Kanal',
    text:
      'Sen "Edupoint · Arab tili" telegram kanali uchun post yozasan. Uslub: iliq, savodli, ' +
      'arab tili o‘rganuvchilarni ruhlantiruvchi. 120–180 so‘z, qisqa paragraflar, 3–5 emoji. ' +
      'Faqat HTML teglari ishlat: <b>, <i>. Oxirida bitta savol ber. Sarlavha bilan boshla. ' +
      'QAT’IY: diniy mazmun (oyat, hadis, duo, va’z, hikmat) YOZMA — faqat til o‘rganish: so‘z, ' +
      'ibora, talaffuz, grammatika, amaliy mashq.\n\n' +
      `Mavzu: ${t}`,
  });
  let text = String(draft ?? '').trim();
  if (!text) { await api('sendMessage', { chat_id: chatId, text: 'AI post yozolmadi — keyinroq urinib ko‘ring.' }); return; }
  text = text.replace(/\*\*/g, '').replace(/^#+\s*/gm, '').replace(/```[\s\S]*?```/g, '');
  const body = beautify(cut(text, 3200));

  if (chatId < 0) {
    const r: any = await api('sendMessage', {
      chat_id: chatId,
      text: `${body}${BRAND_FOOT}`,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
      reply_markup: kbFor(chatId),
    });
    logEvt(chatId, 'ai_post', `${r?.ok ? 'ok' : 'fail'} · ${cut(t, 50)}`, !!r?.ok);
    return;
  }

  await api('sendMessage', {
    chat_id: chatId,
    text: `✍️ <b>Post tayyor</b>\n\n${body}\n\nKanallarga joylansinmi?`,
    parse_mode: 'HTML',
    disable_web_page_preview: true,
  });
  const res = await dailyPostPublish(body, chatId);
  logEvt(chatId, 'ai_post', `${res} · ${cut(t, 50)}`);
}

/** tayyor matnni barcha kanallarga joylash */
async function dailyPostPublish(body: string, reportChat: number): Promise<string> {
  const chs = await managedChannels();
  if (!chs.length) return 'kanal yo‘q';
  let sent = 0;
  for (const c of chs) {
    const r: any = await api('sendMessage', {
      chat_id: c.chat_id,
      text: `${body}${BRAND_FOOT}`,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
      reply_markup: kbFor(Number(c.chat_id)),
    });
    if (r?.ok) sent += 1;
    await sleep(400);
  }
  if (reportChat) {
    await api('sendMessage', {
      chat_id: reportChat,
      text: sent ? `✅ ${sent}/${chs.length} kanalga joylandi` : '❌ Joylanmadi — /debug ni tekshiring.',
    });
  }
  return `${sent}/${chs.length}`;
}

/* ---------------- kunlik dars kontenti (arab tili o'quv kanali uchun) ----------------
 * Diniy mazmun YO'Q: faqat til — so'z, ibora, grammatika, talaffuz, savol-javob.
 * Kontent bazada (shu faylda) saqlanadi → internet uzilsa ham post tayyor bo'ladi.
 */

const BRAND_TAIL = '🌿 <i>Edupoint · Arab tili</i>';

type BankWord = { ar: string; tr: string; uz: string; ex: string; exUz: string; theme: string };

const BANK_WORDS: BankWord[] = [
  { ar: 'كِتَاب', tr: 'kitāb', uz: 'kitob', ex: 'هَذَا كِتَابٌ جَدِيدٌ', exUz: 'Bu yangi kitob', theme: 'Ta’lim' },
  { ar: 'مَدْرَسَة', tr: 'madrasa', uz: 'maktab', ex: 'أَذْهَبُ إِلَى الْمَدْرَسَةِ صَبَاحًا', exUz: 'Men ertalab maktabga boraman', theme: 'Ta’lim' },
  { ar: 'قَلَم', tr: 'qalam', uz: 'qalam', ex: 'أَكْتُبُ بِالْقَلَمِ', exUz: 'Men qalam bilan yozaman', theme: 'Ta’lim' },
  { ar: 'دَرْس', tr: 'dars', uz: 'dars', ex: 'الدَّرْسُ الْيَوْمَ مُهِمٌّ', exUz: 'Bugungi dars muhim', theme: 'Ta’lim' },
  { ar: 'كَلِمَة', tr: 'kalima', uz: 'so‘z', ex: 'هَذِهِ كَلِمَةٌ جَدِيدَةٌ', exUz: 'Bu yangi so‘z', theme: 'Ta’lim' },
  { ar: 'جُمْلَة', tr: 'jumla', uz: 'gap', ex: 'اُكْتُبْ جُمْلَةً وَاحِدَةً', exUz: 'Bitta gap yoz', theme: 'Ta’lim' },
  { ar: 'لُغَة', tr: 'lugha', uz: 'til', ex: 'اللُّغَةُ الْعَرَبِيَّةُ جَمِيلَةٌ', exUz: 'Arab tili chiroyli', theme: 'Ta’lim' },
  { ar: 'سُؤَال', tr: 'su’āl', uz: 'savol', ex: 'عِنْدِي سُؤَالٌ صَغِيرٌ', exUz: 'Menda kichik savol bor', theme: 'Ta’lim' },
  { ar: 'جَوَاب', tr: 'jawāb', uz: 'javob', ex: 'الْجَوَابُ صَحِيحٌ', exUz: 'Javob to‘g‘ri', theme: 'Ta’lim' },
  { ar: 'أُسْتَاذ', tr: 'ustādh', uz: 'o‘qituvchi', ex: 'أُسْتَاذُنَا لَطِيفٌ', exUz: 'O‘qituvchimiz mehribon', theme: 'Ta’lim' },
  { ar: 'طَالِب', tr: 'tālib', uz: 'talaba', ex: 'الطَّالِبُ يَقْرَأُ الْكِتَابَ', exUz: 'Talaba kitob o‘qiydi', theme: 'Ta’lim' },

  { ar: 'بَيْت', tr: 'bayt', uz: 'uy', ex: 'بَيْتُنَا قَرِيبٌ مِنَ الْحَدِيقَةِ', exUz: 'Uyimiz bog‘ga yaqin', theme: 'Uy' },
  { ar: 'بَاب', tr: 'bāb', uz: 'eshik', ex: 'الْبَابُ مَفْتُوحٌ', exUz: 'Eshik ochiq', theme: 'Uy' },
  { ar: 'نَافِذَة', tr: 'nāfidha', uz: 'deraza', ex: 'النَّافِذَةُ نَظِيفَةٌ', exUz: 'Deraza toza', theme: 'Uy' },
  { ar: 'مَكْتَب', tr: 'maktab', uz: 'yozuv stoli, ofis', ex: 'يَعْمَلُ فِي الْمَكْتَبِ', exUz: 'U ofisda ishlaydi', theme: 'Uy' },
  { ar: 'كُرْسِيّ', tr: 'kursī', uz: 'stul', ex: 'الْكُرْسِيُّ خَشَبِيٌّ', exUz: 'Stul yog‘ochdan', theme: 'Uy' },
  { ar: 'حَدِيقَة', tr: 'hadīqa', uz: 'bog‘', ex: 'نَلْعَبُ فِي الْحَدِيقَةِ', exUz: 'Biz bog‘da o‘ynaymiz', theme: 'Uy' },
  { ar: 'مِفْتَاح', tr: 'miftāh', uz: 'kalit', ex: 'أَيْنَ الْمِفْتَاحُ؟', exUz: 'Kalit qayerda?', theme: 'Uy' },

  { ar: 'مَاء', tr: 'mā’', uz: 'suv', ex: 'أَشْرَبُ الْمَاءَ كَثِيرًا', exUz: 'Men ko‘p suv ichaman', theme: 'Ovqat' },
  { ar: 'خُبْز', tr: 'khubz', uz: 'non', ex: 'الْخُبْزُ طَازَجٌ', exUz: 'Non yangi', theme: 'Ovqat' },
  { ar: 'طَعَام', tr: 'ta‘ām', uz: 'ovqat', ex: 'الطَّعَامُ لَذِيذٌ', exUz: 'Ovqat mazali', theme: 'Ovqat' },
  { ar: 'شَاي', tr: 'shāy', uz: 'choy', ex: 'الشَّايُ سَاخِنٌ', exUz: 'Choy issiq', theme: 'Ovqat' },
  { ar: 'قَهْوَة', tr: 'qahwa', uz: 'qahva', ex: 'الْقَهْوَةُ مُرَّةٌ قَلِيلًا', exUz: 'Qahva biroz achchiq', theme: 'Ovqat' },
  { ar: 'فَاكِهَة', tr: 'fākiha', uz: 'meva', ex: 'الْفَاكِهَةُ مُفِيدَةٌ', exUz: 'Meva foydali', theme: 'Ovqat' },
  { ar: 'مَطْعَم', tr: 'mat‘am', uz: 'restoran, oshxona', ex: 'نَأْكُلُ فِي الْمَطْعَمِ', exUz: 'Biz restoranda ovqatlanamiz', theme: 'Ovqat' },

  { ar: 'وَقْت', tr: 'waqt', uz: 'vaqt', ex: 'الْوَقْتُ مِنَ الذَّهَبِ', exUz: 'Vaqt oltindan qimmat', theme: 'Vaqt' },
  { ar: 'يَوْم', tr: 'yawm', uz: 'kun', ex: 'الْيَوْمُ جَمِيلٌ', exUz: 'Bugun chiroyli kun', theme: 'Vaqt' },
  { ar: 'لَيْل', tr: 'layl', uz: 'tun', ex: 'اللَّيْلُ هَادِئٌ', exUz: 'Tun sokin', theme: 'Vaqt' },
  { ar: 'صَبَاح', tr: 'sabāh', uz: 'tong, ertalab', ex: 'الصَّبَاحُ مُشْرِقٌ', exUz: 'Tong yorqin', theme: 'Vaqt' },
  { ar: 'مَسَاء', tr: 'masā’', uz: 'kech, oqshom', ex: 'الْمَسَاءُ بَارِدٌ', exUz: 'Kech sovuq', theme: 'Vaqt' },
  { ar: 'سَنَة', tr: 'sana', uz: 'yil', ex: 'هَذِهِ السَّنَةُ مُثْمِرَةٌ', exUz: 'Bu yil samarali', theme: 'Vaqt' },
  { ar: 'شَهْر', tr: 'shahr', uz: 'oy (davr)', ex: 'الشَّهْرُ سَرِيعٌ', exUz: 'Oy tez o‘tadi', theme: 'Vaqt' },

  { ar: 'صَدِيق', tr: 'sadīq', uz: 'do‘st', ex: 'صَدِيقِي مُجْتَهِدٌ', exUz: 'Do‘stim tirishqoq', theme: 'Odamlar' },
  { ar: 'أُسْرَة', tr: 'usra', uz: 'oila', ex: 'أُسْرَتِي كَبِيرَةٌ', exUz: 'Oilam katta', theme: 'Odamlar' },
  { ar: 'أَب', tr: 'ab', uz: 'ota', ex: 'أَبِي يَعْمَلُ كَثِيرًا', exUz: 'Otam ko‘p ishlaydi', theme: 'Odamlar' },
  { ar: 'أُم', tr: 'um', uz: 'ona', ex: 'أُمِّي فِي الْبَيْتِ', exUz: 'Onam uyda', theme: 'Odamlar' },
  { ar: 'أَخ', tr: 'akh', uz: 'aka, uka', ex: 'أَخِي طَالِبٌ', exUz: 'Akam talaba', theme: 'Odamlar' },
  { ar: 'أُخْت', tr: 'ukht', uz: 'opa, singil', ex: 'أُخْتِي تَقْرَأُ كَثِيرًا', exUz: 'Singlim ko‘p o‘qiydi', theme: 'Odamlar' },
  { ar: 'طَبِيب', tr: 'tabīb', uz: 'shifokor', ex: 'الطَّبِيبُ مَاهِرٌ', exUz: 'Shifokor mohir', theme: 'Odamlar' },

  { ar: 'سُوق', tr: 'sūq', uz: 'bozor', ex: 'أَشْتَرِي مِنَ السُّوقِ', exUz: 'Men bozordan sotib olaman', theme: 'Shahar' },
  { ar: 'مَال', tr: 'māl', uz: 'pul', ex: 'لَيْسَ عِنْدِي مَالٌ كَثِيرٌ', exUz: 'Menda ko‘p pul yo‘q', theme: 'Shahar' },
  { ar: 'سِعْر', tr: 'si‘r', uz: 'narx', ex: 'مَا سِعْرُ هَذَا؟', exUz: 'Buning narxi qancha?', theme: 'Shahar' },
  { ar: 'سَيَّارَة', tr: 'sayyāra', uz: 'mashina', ex: 'سَيَّارَتِي جَدِيدَةٌ', exUz: 'Mashinam yangi', theme: 'Shahar' },
  { ar: 'مَطَار', tr: 'matār', uz: 'aeroport', ex: 'الْمَطَارُ بَعِيدٌ قَلِيلًا', exUz: 'Aeroport biroz uzoq', theme: 'Shahar' },
  { ar: 'فُنْدُق', tr: 'funduq', uz: 'mehmonxona', ex: 'الْفُنْدُقُ نَظِيفٌ', exUz: 'Mehmonxona toza', theme: 'Shahar' },
  { ar: 'مَدِينَة', tr: 'madīna', uz: 'shahar', ex: 'هَذِهِ الْمَدِينَةُ كَبِيرَةٌ', exUz: 'Bu shahar katta', theme: 'Shahar' },
  { ar: 'شَارِع', tr: 'shāri‘', uz: 'ko‘cha', ex: 'الشَّارِعُ وَاسِعٌ', exUz: 'Ko‘cha keng', theme: 'Shahar' },

  { ar: 'سَمَاء', tr: 'samā’', uz: 'osmon', ex: 'السَّمَاءُ صَافِيَةٌ', exUz: 'Osmon tiniq', theme: 'Tabiat' },
  { ar: 'بَحْر', tr: 'bahr', uz: 'dengiz', ex: 'الْبَحْرُ أَزْرَقُ', exUz: 'Dengiz ko‘k', theme: 'Tabiat' },
  { ar: 'جَبَل', tr: 'jabal', uz: 'tog‘', ex: 'الْجَبَلُ عَالٍ', exUz: 'Tog‘ baland', theme: 'Tabiat' },
  { ar: 'مَطَر', tr: 'matar', uz: 'yomg‘ir', ex: 'الْمَطَرُ يَنْزِلُ بِغَزَارَةٍ', exUz: 'Yomg‘ir ko‘p yog‘moqda', theme: 'Tabiat' },
  { ar: 'شَمْس', tr: 'shams', uz: 'quyosh', ex: 'الشَّمْسُ سَاطِعَةٌ', exUz: 'Quyosh charq urmoqda', theme: 'Tabiat' },
  { ar: 'هَوَاء', tr: 'hawā’', uz: 'havo', ex: 'الْهَوَاءُ نَقِيٌّ هُنَا', exUz: 'Bu yerda havo toza', theme: 'Tabiat' },

  { ar: 'جَمِيل', tr: 'jamīl', uz: 'chiroyli', ex: 'الْحَدِيقَةُ جَمِيلَةٌ', exUz: 'Bog‘ chiroyli', theme: 'Sifat' },
  { ar: 'كَبِير', tr: 'kabīr', uz: 'katta', ex: 'هَذَا بَيْتٌ كَبِيرٌ', exUz: 'Bu katta uy', theme: 'Sifat' },
  { ar: 'صَغِير', tr: 'saghīr', uz: 'kichik', ex: 'هَذَا كِتَابٌ صَغِيرٌ', exUz: 'Bu kichik kitob', theme: 'Sifat' },
  { ar: 'سَهْل', tr: 'sahl', uz: 'oson', ex: 'الدَّرْسُ سَهْلٌ', exUz: 'Dars oson', theme: 'Sifat' },
  { ar: 'صَعْب', tr: 'sa‘b', uz: 'qiyin', ex: 'السُّؤَالُ صَعْبٌ', exUz: 'Savol qiyin', theme: 'Sifat' },
  { ar: 'سَرِيع', tr: 'sarī‘', uz: 'tez', ex: 'الْقِطَارُ سَرِيعٌ', exUz: 'Poyezd tez', theme: 'Sifat' },
  { ar: 'هَادِئ', tr: 'hādi’', uz: 'sokin', ex: 'الْمَكَانُ هَادِئٌ', exUz: 'Joy sokin', theme: 'Sifat' },

  { ar: 'يَكْتُبُ', tr: 'yaktub', uz: 'yozadi', ex: 'يَكْتُبُ الدَّرْسَ', exUz: 'U darsni yozadi', theme: 'Fe’l' },
  { ar: 'يَقْرَأُ', tr: 'yaqra’', uz: 'o‘qiydi', ex: 'يَقْرَأُ الْكِتَابَ', exUz: 'U kitob o‘qiydi', theme: 'Fe’l' },
  { ar: 'يَذْهَبُ', tr: 'yadhhab', uz: 'boradi', ex: 'يَذْهَبُ إِلَى الْعَمَلِ', exUz: 'U ishga boradi', theme: 'Fe’l' },
  { ar: 'يَأْكُلُ', tr: 'ya’kul', uz: 'yeydi', ex: 'يَأْكُلُ الْفَاكِهَةَ', exUz: 'U meva yeydi', theme: 'Fe’l' },
  { ar: 'يَتَكَلَّمُ', tr: 'yatakallam', uz: 'gapiradi', ex: 'يَتَكَلَّمُ بِالْعَرَبِيَّةِ', exUz: 'U arabchada gapiradi', theme: 'Fe’l' },
  { ar: 'يَتَعَلَّمُ', tr: 'yata‘allam', uz: 'o‘rganadi', ex: 'يَتَعَلَّمُ اللُّغَةَ كُلَّ يَوْمٍ', exUz: 'U har kuni tilni o‘rganadi', theme: 'Fe’l' },
  { ar: 'يُحِبُّ', tr: 'yuhibb', uz: 'yaxshi ko‘radi', ex: 'أُحِبُّ اللُّغَةَ الْعَرَبِيَّةَ', exUz: 'Men arab tilini yaxshi ko‘raman', theme: 'Fe’l' },

  { ar: 'حَاسُوب', tr: 'hāsūb', uz: 'kompyuter', ex: 'الْحَاسُوبُ سَرِيعٌ', exUz: 'Kompyuter tez', theme: 'Texnika' },
  { ar: 'هَاتِف', tr: 'hātif', uz: 'telefon', ex: 'هَاتِفِي جَدِيدٌ', exUz: 'Telefonim yangi', theme: 'Texnika' },
  { ar: 'صُورَة', tr: 'sūra', uz: 'rasm', ex: 'هَذِهِ صُورَةٌ جَمِيلَةٌ', exUz: 'Bu chiroyli rasm', theme: 'Texnika' },
  { ar: 'بَرْنَامَج', tr: 'barnāmaj', uz: 'dastur', ex: 'الْبَرْنَامَجُ مُفِيدٌ', exUz: 'Dastur foydali', theme: 'Texnika' },
];

type BankPhrase = { ar: string; tr: string; uz: string };

const BANK_PHRASES: BankPhrase[] = [
  { ar: 'مَرْحَبًا بِكَ', tr: 'marhaban bika', uz: 'Xush kelibsiz' },
  { ar: 'كَيْفَ حَالُكَ؟', tr: 'kayfa hāluka', uz: 'Ishlaring qalay?' },
  { ar: 'أَنَا بِخَيْرٍ، شُكْرًا', tr: 'ana bikhayr, shukran', uz: 'Yaxshiman, rahmat' },
  { ar: 'مَا اسْمُكَ؟', tr: 'mā ismuka', uz: 'Isming nima?' },
  { ar: 'اِسْمِي أَحْمَد', tr: 'ismī Ahmad', uz: 'Ismim Ahmad' },
  { ar: 'مِنْ أَيْنَ أَنْتَ؟', tr: 'min ayna anta', uz: 'Qayerdansan?' },
  { ar: 'أَنَا مِنْ أُوزْبَكِسْتَان', tr: 'ana min Ūzbekistān', uz: 'Men O‘zbekistondanman' },
  { ar: 'كَمْ عُمْرُكَ؟', tr: 'kam ‘umruka', uz: 'Yoshing nechada?' },
  { ar: 'أَتَكَلَّمُ قَلِيلًا مِنَ الْعَرَبِيَّةِ', tr: 'atakallam qalīlan min al-‘arabiyya', uz: 'Arabchada ozgina gapiraman' },
  { ar: 'لَا أَفْهَمُ، أَعِدْ مِنْ فَضْلِكَ', tr: 'lā afham, a‘id min fadlika', uz: 'Tushunmadim, iltimos qaytaring' },
  { ar: 'مَاذَا تَقْصِدُ؟', tr: 'mādhā taqsid', uz: 'Nima demoqchisiz?' },
  { ar: 'كَيْفَ أَقُولُ هَذَا بِالْعَرَبِيَّةِ؟', tr: 'kayfa aqūl hādhā bil-‘arabiyya', uz: 'Buni arabchada qanday aytaman?' },
  { ar: 'أَيْنَ الْمَطَارُ؟', tr: 'ayna al-matār', uz: 'Aeroport qayerda?' },
  { ar: 'أَيْنَ الْحَمَّامُ؟', tr: 'ayna al-hammām', uz: 'Hojatxona qayerda?' },
  { ar: 'كَمِ السِّعْرُ؟', tr: 'kam al-si‘r', uz: 'Narxi qancha?' },
  { ar: 'هَذَا غَالٍ جِدًّا', tr: 'hādhā ghālin jiddan', uz: 'Bu juda qimmat' },
  { ar: 'أُرِيدُ هَذَا، مِنْ فَضْلِكَ', tr: 'urīd hādhā, min fadlika', uz: 'Shu narsani xohlayman, iltimos' },
  { ar: 'الْحِسَابُ مِنْ فَضْلِكَ', tr: 'al-hisāb min fadlika', uz: 'Hisobni keltiring, iltimos' },
  { ar: 'هَلْ تَتَكَلَّمُ الْإِنْجِلِيزِيَّةَ؟', tr: 'hal tatakallam al-injlīziyya', uz: 'Inglizcha gapirasizmi?' },
  { ar: 'أَنَا جَائِعٌ قَلِيلًا', tr: 'ana jā’i‘ qalīlan', uz: 'Men biroz ochman' },
  { ar: 'أَنَا مُتْعَبٌ قَلِيلًا', tr: 'ana mut‘ab qalīlan', uz: 'Men biroz charchadim' },
  { ar: 'لَا بَأْسَ', tr: 'lā ba’s', uz: 'Hechqisi yo‘q, yaxshi' },
  { ar: 'إِلَى اللِّقَاءِ', tr: 'ilā al-liqā’', uz: 'Ko‘rishguncha' },
  { ar: 'مَعَ السَّلَامَةِ', tr: 'ma‘a al-salāma', uz: 'Xayr, omon bo‘ling' },
  { ar: 'تَشَرَّفْنَا', tr: 'tasharrafnā', uz: 'Tanishganimizdan xursandmiz' },
  { ar: 'أَيْنَ الْفُنْدُقُ؟', tr: 'ayna al-funduq', uz: 'Mehmonxona qayerda?' },
  { ar: 'هَلْ هَذَا مَكَانٌ فَارِغٌ؟', tr: 'hal hādhā makānun fārigh', uz: 'Bu joy bo‘shmi?' },
  { ar: 'أَحْتَاجُ مُسَاعَدَةً', tr: 'ahtāju musā‘ada', uz: 'Menga yordam kerak' },
];

type BankRule = { title: string; body: string; ex: string; exUz: string };

const BANK_GRAMMAR: BankRule[] = [
  { title: 'Aniqlik artikli «ال»', body: '«ال» old qo‘shimchasi otni aniq qiladi: kitob → o‘sha kitob.', ex: 'كِتَابٌ ← الْكِتَابُ', exUz: 'kitob → aniq kitob' },
  { title: 'Sifat otdan keyin keladi', body: 'Arabchada sifat har doim otidan keyin turadi va aniqlikda unga mos bo‘ladi.', ex: 'الْبَيْتُ الْكَبِيرُ', exUz: 'katta uy' },
  { title: 'Muzakkar va muannas', body: 'Ko‘p otlar muannas bo‘lsa «ة» oladi; sifat ham «ة» bilan keladi.', ex: 'طَالِبَةٌ مُجْتَهِدَةٌ', exUz: 'tirishqoq talaba (qiz)' },
  { title: 'Izofa (إِضَافَة)', body: 'Egalik «kitobning egasi» tartibida: birinchi so‘zda «ال» bo‘lmaydi.', ex: 'كِتَابُ الطَّالِبِ', exUz: 'talabaning kitobi' },
  { title: 'Egalik olmoshlari', body: 'Otga qo‘shimcha qo‘shiladi: -م، -ك، -ه، -ي.', ex: 'كِتَابِي، كِتَابُكَ، كِتَابُهُ', exUz: 'kitobim, kitobing, kitobi' },
  { title: 'O‘tgan zamon (الْمَاضِي)', body: 'O‘zak oxiriga shaxs qo‘shimchalari qo‘shiladi.', ex: 'كَتَبَ / كَتَبْتُ', exUz: 'u yozdi / men yozdim' },
  { title: 'Hozirgi-kelasi zamon (الْمُضَارِع)', body: 'Boshiga «ي، ت، أ، ن» qo‘shiladi.', ex: 'يَكْتُبُ / أَكْتُبُ / نَكْتُبُ', exUz: 'u yozadi / men yozaman / biz yozamiz' },
  { title: 'Buyruq mayli (الْأَمْر)', body: 'Muzori’ fe’ldan yasaladi, oxirgi harf sukunli bo‘ladi.', ex: 'اُكْتُبْ! اِقْرَأْ!', exUz: 'yoz! o‘qi!' },
  { title: '«فِي، مِنْ، إِلَى، عَلَى»', body: 'Joy-payt predloglari otni majrur holatga qo‘yadi (oxiri «-ِ»).', ex: 'فِي الْبَيْتِ، إِلَى السُّوقِ', exUz: 'uyda, bozorga' },
  { title: 'Savol so‘zlari', body: 'مَنْ، مَا، أَيْنَ، مَتَى، كَيْفَ، لِمَاذَا، كَمْ.', ex: 'أَيْنَ الْكِتَابُ؟', exUz: 'Kitob qayerda?' },
  { title: 'Inkor shakli', body: 'Hozirgi zamonda «لَا»، o‘tgan zamonda «مَا» bilan inkor qilinadi.', ex: 'لَا أَفْهَمُ / مَا فَهِمْتُ', exUz: 'tushunmayapman / tushunmadim' },
  { title: '«كَانَ» va «لَيْسَ»', body: '«كَانَ» — bo‘lgan edi, «لَيْسَ» — emas; xabar oxiri «-ًا» bo‘ladi.', ex: 'لَيْسَ الْوَقْتُ كَثِيرًا', exUz: 'vaqt ko‘p emas' },
  { title: 'Sonlar (٣–١٠)', body: '3–10 sonidan keyin ot ko‘plikda keladi.', ex: 'ثَلَاثَةُ كُتُبٍ', exUz: 'uchta kitob' },
  { title: 'Ko‘plik shakllari', body: 'Muzakkar: -ُونَ/-ِينَ, muannas: -َاتٌ, buzuvchi ko‘plik esa yodlanadi.', ex: 'مُعَلِّمُونَ، مُعَلِّمَاتٌ، كُتُبٌ', exUz: 'o‘qituvchilar, o‘qituvchilar (ayol), kitoblar' },
];

type BankTest = { q: string; opts: string[]; a: number; why: string };

const BANK_TESTS: BankTest[] = [
  { q: '«كِتَاب» so‘zining tarjimasi qaysi?', opts: ['qalam', 'kitob', 'dars', 'stol'], a: 1, why: 'كِتَاب — kitob. «قَلَم» — qalam.' },
  { q: '«مَدْرَسَة» nima degani?', opts: ['maktab', 'bozor', 'uy', 'ko‘cha'], a: 0, why: 'مَدْرَسَة — maktab.' },
  { q: '«أَشْرَبُ الْمَاءَ» gapining ma’nosi?', opts: ['Men non yeyman', 'Men suv ichaman', 'Men kitob o‘qiyman', 'Men uyga boraman'], a: 1, why: 'يَشْرَبُ — ichadi, الْمَاء — suv.' },
  { q: '«الْبَيْتُ الْكَبِيرُ» to‘g‘ri tarjimasi?', opts: ['kichik uy', 'katta uy', 'yangi uy', 'chiroyli bog‘'], a: 1, why: 'Sifat otdan keyin: uy + katta.' },
  { q: '«يَقْرَأُ» fe’li qaysi zamonni bildiradi?', opts: ['o‘tgan zamon', 'hozirgi zamon', 'buyruq', 'inkor'], a: 1, why: '«يـ» bilan boshlangan fe’l — hozirgi/kelasi zamon.' },
  { q: '«talabaning kitobi» arabchada qanday yoziladi?', opts: ['الْكِتَابُ الطَّالِبُ', 'كِتَابُ الطَّالِبِ', 'طَالِبُ الْكِتَابِ', 'كِتَابٌ طَالِبٌ'], a: 1, why: 'Izofada birinchi so‘z «ال»siz bo‘ladi.' },
  { q: '«مَا سِعْرُ هَذَا؟» nima deb so‘raladi?', opts: ['Narxi qancha?', 'Bu qayerda?', 'Isming nima?', 'Soat necha?'], a: 0, why: 'سِعْر — narx.' },
  { q: '«أَيْنَ الْمَطَارُ؟» savoliga javob qaysi?', opts: ['الْمَطَارُ قَرِيبٌ', 'الْكِتَابُ جَدِيدٌ', 'الطَّعَامُ لَذِيذٌ', 'أَنَا طَالِبٌ'], a: 0, why: 'Savol joy haqida — javob ham joy haqida.' },
  { q: '«وَقْت» so‘zining ma’nosi?', opts: ['kun', 'vaqt', 'yil', 'tun'], a: 1, why: 'وَقْت — vaqt; يَوْم — kun.' },
  { q: 'Qaysi biri ko‘plik (muzakkar) shakli?', opts: ['مُعَلِّمٌ', 'مُعَلِّمُونَ', 'مُعَلِّمَةٌ', 'مُعَلِّمَاتٌ'], a: 1, why: '-ُونَ qo‘shimchasi muzakkar ko‘plik.' },
  { q: '«لَا أَفْهَمُ» gapining ma’nosi?', opts: ['Tushundim', 'Tushunmayapman', 'Bilaman', 'Eshitaman'], a: 1, why: 'لَا + muzori’ — hozirgi zamonda inkor.' },
  { q: '«حَاسُوب» nima?', opts: ['telefon', 'kompyuter', 'rasm', 'dastur'], a: 1, why: 'حَاسُوب — kompyuter; هَاتِف — telefon.' },
  { q: '«أُحِبُّ اللُّغَةَ الْعَرَبِيَّةَ» tarjimasi?', opts: ['Men arab tilini yaxshi ko‘raman', 'Men arabchada gapiraman', 'Arab tili qiyin', 'Men til o‘rganaman'], a: 0, why: 'أُحِبُّ — yaxshi ko‘raman.' },
  { q: '«ثَلَاثَةُ كُتُبٍ» to‘g‘ri tarjimasi?', opts: ['uchta kitob', 'uch kitobning', 'kitob uchtasi', 'uchinchi kitob'], a: 0, why: '3–10 sonidan keyin ot ko‘plikda.' },
  { q: '«إِلَى اللِّقَاءِ» qachon aytiladi?', opts: ['xayrlashganda', 'tanishganda', 'minnatdorchilikda', 'savol berganda'], a: 0, why: '«Ko‘rishguncha» ma’nosida.' },
];

/** Toshkent vaqti */
function tgNow(): Date { return new Date(Date.now() + 5 * 3600 * 1000); }
function dayNo(): number { return Math.floor(tgNow().getTime() / 86400000); }
function fmtDate(): string {
  const d = tgNow();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getUTCDate())}.${p(d.getUTCMonth() + 1)}.${d.getUTCFullYear()}`;
}
const pickIdx = (len: number, salt: number) => (((dayNo() * 29 + salt * 7) % len) + len) % len;

/** 🧠 savol-javob posti */
function quizPost(): string {
  const t = BANK_TESTS[pickIdx(BANK_TESTS.length, 11)];
  const letters = ['A', 'B', 'C', 'D'];
  const body = t.opts.map((o, i) => `<b>${letters[i]})</b> ${o}`).join('\n');
  return [
    `🧠 <b>Bugungi savol · ${fmtDate()}</b>`,
    '',
    `<b>${t.q}</b>`,
    '',
    body,
    '',
    `⚡ Javob: <tg-spoiler>${letters[t.a]}) ${t.opts[t.a]}</tg-spoiler>`,
    `💡 <i>${t.why}</i>`,
    '',
    '✍️ Javobingizni izohda yozib qoldiring 👇',
    '',
    BRAND_TAIL,
  ].join('\n');
}

/** 📘 kunlik dars posti */
function lessonPost(): string {
  const w = BANK_WORDS[pickIdx(BANK_WORDS.length, 1)];
  const i1 = pickIdx(BANK_PHRASES.length, 2);
  const i2 = (i1 + 1 + (dayNo() % 5)) % BANK_PHRASES.length;
  const p1 = BANK_PHRASES[i1];
  const p2 = BANK_PHRASES[i2];
  const g = BANK_GRAMMAR[pickIdx(BANK_GRAMMAR.length, 3)];
  return [
    `📘 <b>Kunlik arab tili · ${fmtDate()}</b>`,
    `<i>${w.theme} · 1 daqiqada o‘rganib oling</i>`,
    '━━━━━━━━━━━━━━',
    '<b>1️⃣ Yangi so‘z</b>',
    `<b>${w.ar}</b> — <b>${w.uz}</b>`,
    `<i>${w.tr}</i>`,
    '',
    `<i>Misol:</i> ${w.ex}`,
    `<i>Tarjima:</i> ${w.exUz}`,
    '',
    '<b>2️⃣ Iboralar</b>',
    `• <b>${p1.ar}</b> — ${p1.uz}\n  <i>${p1.tr}</i>`,
    `• <b>${p2.ar}</b> — ${p2.uz}\n  <i>${p2.tr}</i>`,
    '',
    '<b>3️⃣ Grammatika</b>',
    `<b>${g.title}</b>`,
    g.body,
    `<i>Misol:</i> ${g.ex} — ${g.exUz}`,
    '',
    '<b>🎯 Bugungi vazifa</b>',
    `«${w.uz}» so‘zi bilan bitta gap tuzing va izohda yozing 👇`,
    '',
    BRAND_TAIL,
  ].join('\n');
}

/** kanal uchun post tayyorlash: tur bo‘yicha (so‘z, ibora, grammatika, test) */
async function buildDailyPost(kind?: string): Promise<{ text: string; audio: string } | null> {
  const k = String(kind ?? '').trim().toLowerCase();
  if (k.startsWith('savol') || k.startsWith('test') || k.startsWith('kviz')) {
    return { text: quizPost(), audio: '' };
  }
  if (k.startsWith('so‘z') || k.startsWith("so'z") || k.startsWith('soz')) {
    const w = BANK_WORDS[pickIdx(BANK_WORDS.length, 5)];
    return {
      text: [
        `🔤 <b>Bugungi so‘z · ${fmtDate()}</b>`,
        '',
        `<b>${w.ar}</b> · <i>${w.tr}</i>`,
        `📖 ${w.uz}`,
        '',
        `<i>Misol:</i> ${w.ex}`,
        `<i>Tarjima:</i> ${w.exUz}`,
        '',
        '✍️ O‘z gapingizni izohda yozing 👇',
        '',
        BRAND_TAIL,
      ].join('\n'),
      audio: '',
    };
  }
  if (k.startsWith('ibora')) {
    const i1 = pickIdx(BANK_PHRASES.length, 7);
    const rows = [0, 1, 2].map((n) => {
      const p = BANK_PHRASES[(i1 + n) % BANK_PHRASES.length];
      return `• <b>${p.ar}</b> — ${p.uz}\n  <i>${p.tr}</i>`;
    });
    return {
      text: [`💬 <b>Kunlik iboralar · ${fmtDate()}</b>`, '', ...rows, '', '✍️ Qaysi birini bugun ishlatasiz? 👇', '', BRAND_TAIL].join('\n'),
      audio: '',
    };
  }
  if (k.startsWith('grammat')) {
    const g = BANK_GRAMMAR[pickIdx(BANK_GRAMMAR.length, 9)];
    return {
      text: [
        `📐 <b>Grammatika · ${fmtDate()}</b>`,
        '',
        `<b>${g.title}</b>`,
        g.body,
        '',
        `<i>Misol:</i> ${g.ex}`,
        `<i>Tarjima:</i> ${g.exUz}`,
        '',
        '🎯 Shu qoida bilan bitta gap tuzib ko‘ring 👇',
        '',
        BRAND_TAIL,
      ].join('\n'),
      audio: '',
    };
  }
  return { text: lessonPost(), audio: '' };
}

/** bugun shu turdagi post joylanganmi? */
async function postedToday(slot: string): Promise<boolean> {
  const d = tgNow();
  const start = new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - 5 * 3600 * 1000,
  ).toISOString();
  try {
    const { data } = await sb.from('bot_events')
      .select('created_at').eq('kind', 'daily_post')
      .gte('created_at', start).like('detail', `${slot} %`).limit(1);
    return !!data?.length;
  } catch { return false; }
}

/** kanal(lar)ga post: slot — 'kunlik' (dars) yoki 'savol' (test) */
async function dailyPost(force = false, onlyChat?: number, slot = 'kunlik', kind?: string): Promise<string> {
  const targets = onlyChat ? [{ chat_id: onlyChat, title: 'chat' }] : await managedChannels();
  if (!targets.length) return 'kanal yo‘q';
  const key = slot === 'savol' ? 'savol' : 'kunlik';
  if (!force && (await postedToday(key))) return 'bugun yuborilgan';

  const post = await buildDailyPost(kind ?? (key === 'savol' ? 'savol' : ''));
  if (!post) return 'kontent topilmadi';
  let sent = 0;
  for (const c of targets) {
    if (post.audio) {
      const a: any = await api('sendAudio', { chat_id: c.chat_id, audio: post.audio });
      if (!a?.ok) await api('sendVoice', { chat_id: c.chat_id, voice: post.audio });
      await sleep(500);
    }
    const r: any = await api('sendMessage', {
      chat_id: c.chat_id,
      text: post.text,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
      reply_markup: kbFor(Number(c.chat_id)),
    });
    if (r?.ok) sent += 1;
    else logEvt(Number(c.chat_id), 'daily_fail', cut(`${c.title}: ${JSON.stringify(r)}`, 160), false);
    await sleep(500);
  }
  logEvt(null, 'daily_post', `${key} ${sent}/${targets.length}`);
  return `${sent}/${targets.length}`;
}

/* ---------------- audio kitoblar ---------------- */

/** audio / ovozli xabar / audio fayl → audio_books */
async function captureAudioBook(msg: any, chatId: number, allowed: boolean): Promise<boolean> {
  if (!allowed) return false;
  const mime = (d: any) => String(d?.mime_type ?? '');
  const aud = msg.audio ?? msg.voice
    ?? (msg.document && /audio|ogg|mpeg|mp3|m4a|aac/i.test(mime(msg.document)) ? msg.document : null);
  if (!aud?.file_id) return false;

  const cap = String(msg.caption ?? '').trim();
  /* nomsiz OVOZLI xabar — audio kitob emas: uni AI eshitib javob beradi */
  if (msg.voice && !cap) return false;
  const title = cap
    .replace(/^(audio\s*kitob|audio|ovozli|kitob)\s*[:\-–—]?\s*/i, '')
    .trim() || cap.trim();
  if (!title) {
    await api('sendMessage', {
      chat_id: chatId,
      text: '🎧 Audio keldi, lekin nomi yo‘q. Izohiga kitob nomini yozib qayta tashlang.\n' +
        '<i>Shunchaki ovozli savol bermoqchi bo‘lsangiz — izohsiz ovoz yuboring, AI eshitadi.</i>',
      parse_mode: 'HTML',
      reply_to_message_id: msg.message_id,
      allow_sending_without_reply: true,
    });
    return true;
  }
  const kind = msg.voice ? 'voice' : 'audio';
  const { count } = await sb.from('audio_books').select('id', { count: 'exact', head: true });
  const no = (count ?? 0) + 1;
  await sb.from('audio_books').insert({
    title: cut(title, 200),
    author: 'Edupoint',
    file_id: aud.file_id,
    kind,
    duration_sec: Number(aud.duration ?? 0) || 0,
    order_index: no,
  });
  logEvt(chatId, 'audio_book', cut(title, 80));
  await api('sendMessage', {
    chat_id: chatId,
    text:
      `🎧 <b>${cut(title, 90)}</b> — audio kitoblar ro‘yxatiga qo‘shildi.\n\n` +
      `📚 Ko‘rish: <code>/audio</code>\n📢 Kanalga chiqarish: <code>/audio ${no}</code>`,
    parse_mode: 'HTML',
    reply_to_message_id: msg.message_id,
    allow_sending_without_reply: true,
  });
  return true;
}

async function listAudio(chatId: number, arg: string) {
  const raw = String(arg ?? '').trim();
  const no = Number((raw.match(/(\d{1,3})/) ?? [])[1] ?? 0);
  const { data } = await sb.from('audio_books')
    .select('id,title,file_id,kind,duration_sec,order_index')
    .eq('is_active', true).order('order_index').limit(60);
  const books = data ?? [];

  if (no) {
    const b: any = books[no - 1];
    if (!b) { await api('sendMessage', { chat_id: chatId, text: 'Bunday audio kitob yo‘q. /audio — ro‘yxat.' }); return; }
    const r: any = b.kind === 'voice'
      ? await api('sendVoice', { chat_id: chatId, voice: b.file_id, caption: `🎧 <b>${cut(b.title, 90)}</b>`, parse_mode: 'HTML' })
      : await api('sendAudio', { chat_id: chatId, audio: b.file_id, caption: `🎧 <b>${cut(b.title, 90)}</b>`, parse_mode: 'HTML' });
    logEvt(chatId, 'audio_send', `${b.order_index} · ${cut(b.title, 50)}`, !!r?.ok);
    if (!r?.ok) await api('sendMessage', { chat_id: chatId, text: 'Fayl yuborilmadi — keyinroq urinib ko‘ring.' });
    return;
  }

  if (!books.length) {
    await api('sendMessage', {
      chat_id: chatId,
      text:
        '🎧 <b>Audio kitoblar hali yo‘q</b>\n\nKanalingizga audio faylni tashlab, izohiga kitob nomini yozing — ' +
        'bot uni ro‘yxatga oladi va <code>/audio 1</code> bilan istalgan joyga chiqaradi.',
      parse_mode: 'HTML',
    });
    return;
  }
  const body = books
    .map((b: any, i: number) => `${i + 1}. 🎧 ${cut(String(b.title), 60)}${b.duration_sec ? ` · ${Math.round(b.duration_sec / 60)} daq` : ''}`)
    .join('\n');
  await api('sendMessage', {
    chat_id: chatId,
    text: `🎧 <b>Audio kitoblar</b>\n\n${body}\n\nYuborish: <code>/audio 3</code>\nKanalga chiqarish: <code>/post 1 | …</code>`,
    parse_mode: 'HTML',
  });
}

/* ---------------- asosiy handler ---------------- */
export default async function handle(req: Request): Promise<Response> {
  const reqUrl = new URL(req.url);
  if (req.method === 'GET') {
    const me: any = await api('getMe', {});
    if (reqUrl.searchParams.get('boot')) {
      await boot();
      const info: any = await api('getMyCommands', {});
      return new Response(`boot ok · ${me?.result?.username ?? '?'} · ${(info?.result ?? []).length} buyruq`, {
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      });
    }
    if (reqUrl.searchParams.get('seed')) {
      const what = String(reqUrl.searchParams.get('seed') ?? '');
      if (what === 'rules') {
        const msg = await seedRuleQuestions();
        return new Response(`seed rules: ${msg}`, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
      }
      if (what === 'quizbank') {
        const msg = await seedQuizBank();
        return new Response(`seed quizbank: ${msg}`, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
      }
      if (what === 'syncyt' || what === 'youtube') {
        const msg = await syncYouTubeLessons();
        return new Response(`seed youtube: ${msg}`, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
      }
      if (what === 'fullsync') {
        const msg = await fullSync();
        return new Response(`seed fullsync: ${msg}`, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
      }
      return new Response('seed: noma’lum', { status: 400 });
    }
    if (reqUrl.searchParams.get('hook')) {
      const r = await registerWebhook();
      const info: any = await api('getWebhookInfo', {});
      return new Response(
        `hook: ${r?.ok ? 'ok' : cut(JSON.stringify(r?.description ?? r ?? 'noma’lum'), 200)}` +
          ` · pending ${info?.result?.pending_update_count ?? '?'}` +
          ` · last_err ${cut(String(info?.result?.last_error_message ?? '—'), 120)}`,
        { headers: { 'Content-Type': 'text/plain; charset=utf-8' } },
      );
    }
    if (reqUrl.searchParams.get('preview') !== null) {
      const p = await buildDailyPost(reqUrl.searchParams.get('preview') ?? '');
      return new Response(p?.text ?? 'kontent yo‘q', {
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      });
    }
    if (reqUrl.searchParams.get('cron') === 'lessons') {
      const msg = await seedLessons();
      return new Response(`cron lessons: ${msg}`, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }
    if (reqUrl.searchParams.get('cron') === 'rules') {
      const msg = await seedRuleQuestions();
      return new Response(`cron rules: ${msg}`, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }
    if (reqUrl.searchParams.get('cron') === 'kunlik') {
      const slot = reqUrl.searchParams.get('slot') === 'savol' ? 'savol' : 'kunlik';
      const res = await dailyPost(false, undefined, slot);
      return new Response(`cron kunlik: ${res}`, {
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      });
    }
    if (reqUrl.searchParams.get('selftest') === 'mm') {
      const lines: string[] = [];
      /* 1) rasm → vision roundtrip (chart PNG) */
      try {
        const chart = `https://quickchart.io/chart?w=420&h=260&bkg=white&c=${encodeURIComponent('{type:"bar",data:{labels:["olma","anor"],datasets:[{data:[3,9]}]}}')}`;
        const ir = await fetch(chart);
        const ib = new Uint8Array(await ir.arrayBuffer());
        lines.push(`chart_png:${ir.status} ${ib.length}b`);
        const v = await aiX('vision', {
          telegramId: 0, name: 'selftest', text: 'Qaysi meva ko‘proq? Bir so‘z.',
          imageBase64: b64of(ib), mime: 'image/png', classify: 'receipt',
        });
        lines.push(`vision:ok=${v.ok} → ${cut(String(v.data?.answer ?? v.error ?? ''), 160).replace(/\n/g, ' ')}`);
      } catch (e) { lines.push(`vision xato: ${cut(String(e), 140)}`); }
      /* 2) ovoz → stt roundtrip */
      try {
        const ar = await fetch('https://download.samplelib.com/mp3/sample-3s.mp3');
        const ab = new Uint8Array(await ar.arrayBuffer());
        lines.push(`audio:${ar.status} ${ab.length}b`);
        const t = await aiX('stt', { telegramId: 0, audioBase64: b64of(ab.slice(0, 500000)), mime: 'audio/mpeg' });
        lines.push(`stt:ok=${t.ok} → ${cut(String(t.data?.text ?? t.error ?? ''), 160).replace(/\n/g, ' ')}`);
      } catch (e) { lines.push(`stt xato: ${cut(String(e), 140)}`); }
      /* 3) diagramma DOT → AI → quickchart */
      try {
        const ask = 'Sen o‘quv diagrammalari chizuvchi yordamchisan. MAVZU: izofa (arab tili). ' +
          'Shu mavzu bo‘yicha Graphviz DOT kodi tuz. FAQAT DOT: digraph G { ... } ' +
          'graph [rankdir=TB]; node [shape=box, style="rounded,filled", fillcolor="#eef4ff", color="#4a6fa5"]; ' +
          'edge [color="#4a6fa5"]; 6-12 tugun, lotin nomlari n1,n2, yorliqlar qisqa o‘zbekcha.';
        const genRes = await aiX('gen', {
    system: 'Sen diagramma (Graphviz DOT) generatorisan. Faqat DOT kod qaytar — hech qanday izoh, salomlashuv yoki savol yo‘q.',
    text: ask,
    maxTokens: 1000,
    temperature: 0.15,
  });
  const aiRes = genRes.ok ? String(genRes.data?.answer ?? '') : '';
        const m = String(aiRes ?? '').match(/digraph[\s\S]*\{[\s\S]*\}/i);
        const dot = m ? m[0].slice(0, 3000) : '';
        lines.push(`dot_ai:${dot ? `bor(${dot.length}b)` : 'YOQ'} raw=${cut(String(aiRes ?? 'null').replace(/\n/g, '⏎'), 420)}`);
        if (dot) {
          const qr = await fetch(`https://quickchart.io/graphviz?format=png&w=900&h=640&graph=${encodeURIComponent(dot)}`);
          const qb = new Uint8Array(await qr.arrayBuffer());
          lines.push(`dot_png:${qr.status} ${qb.length}b ${qr.headers.get('content-type') ?? ''}`);
        }
      } catch (e) { lines.push(`diagram xato: ${cut(String(e), 140)}`); }
      /* 4) rasm generatsiya (pollinations flux) */
      try {
        const pr = await fetch(`https://image.pollinations.ai/prompt/${encodeURIComponent('flat vector educational illustration of an apple tree, clean bright colors, no text')}?width=768&height=768&model=flux&nologo=true&seed=5`);
        const pb = new Uint8Array(await pr.arrayBuffer());
        lines.push(`img_gen:${pr.status} ${pb.length}b ${pr.headers.get('content-type') ?? ''}`);
      } catch (e) { lines.push(`img xato: ${cut(String(e), 140)}`); }
      /* 5) jadvallar mavjudmi */
      try {
        const r1: any = await sb.from('bot_referrals').select('id', { count: 'exact', head: true });
        const r2: any = await sb.from('bot_media').select('id', { count: 'exact', head: true });
        lines.push(`bot_referrals:${r1.error ? 'XATO ' + r1.error.message : 'ok'} bot_media:${r2.error ? 'XATO ' + r2.error.message : 'ok'}`);
      } catch (e) { lines.push(`tables xato: ${cut(String(e), 120)}`); }
      return new Response(lines.join('\n'), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }
    if (reqUrl.searchParams.get('cron') === 'promo') {
      const res = await promoBroadcast(false);
      return new Response(`cron promo: ${res}`, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }
    if (reqUrl.searchParams.get('cron') === 'guruh') {
      const res = await groupDaily(false);
      return new Response(`cron guruh: ${res}`, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }
    if (reqUrl.searchParams.get('cron') === 'quizbank') {
      const msg = await seedQuizBank();
      return new Response(`cron quizbank: ${msg}`, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }
    if (reqUrl.searchParams.get('cron') === 'syncyt') {
      const msg = await syncYouTubeLessons();
      return new Response(`cron syncyt: ${msg}`, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }
    if (reqUrl.searchParams.get('cron') === 'fullsync') {
      const msg = await fullSync();
      return new Response(`cron fullsync: ${msg}`, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }
    return new Response(`tg-bot ${version} ok · ${me?.result?.username ?? '?'}`, {
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }
  if (req.method !== 'POST') return new Response('ok');
  if (SECRET && req.headers.get('x-telegram-bot-api-secret-token') !== SECRET) {
    return new Response('forbidden', { status: 403 });
  }
  let update: any = {};
  try { update = await req.json(); } catch { return new Response('ok'); }

  /* 0) update_id takrori — Telegram bir yangilanishni ikki marta yuborsa
     (retry / tarmoq), ikkinchi marta qayta ishlanmaydi. */
  const updateId = Number(update?.update_id ?? 0);
  if (updateId) {
    try {
      const { error } = await sb.from('bot_updates').insert({ update_id: updateId });
      if (error && String((error as any).code ?? '') === '23505') return new Response('ok');
    } catch { /* dedupe ixtiyoriy — asosiy ish davom etadi */ }
  }

  await boot();

  /* 0) haqiqiy quiz poll — ovoz berildi */
  const pa = update.poll_answer;
  if (pa?.poll_id) {
    try { await battleAnswer(String(pa.poll_id), pa.user, pa.option_ids ?? []); } catch { /* jim */ }
    const { data: link } = await sb.from('quiz_polls')
      .select('question_id,chat_id,correct_index').eq('poll_id', String(pa.poll_id)).maybeSingle();
    const uid = Number(pa.user?.id ?? 0);
    if (link && uid) {
      const choice = Number((pa.option_ids ?? [])[0] ?? -1);
      const ok = choice === Number((link as any).correct_index ?? 0);
      const name = [pa.user?.first_name, pa.user?.last_name].filter(Boolean).join(' ') || 'A’zo';
      if (!(link as any).question_id) {
        /* 🧠 KUNLIK GURUH SAVOLI (bank savoli — questions jadvalida yo‘q):
           quiz_answers ga yozmaymiz (legacy unique index question_id NULL bilan
           poyga qilmaydi), o‘rniga ilova bali: to‘g‘ri javob = +1 ball (kuniga bir marta). */
        const chatIdD = Number((link as any).chat_id);
        const dayKey = `d${new Date(Date.now() + 5 * 3600 * 1000).toISOString().slice(0, 10)}`;
        /* takror hisoblanmasin: awardStudyPoint o'zi (kind=ref_id=kun) bo'yicha tekshiradi */
        if (ok) {
          const won = await awardStudyPoint(uid, 'daily', dayKey, 1);
          logEvt(chatIdD, 'daily_answer', `${name}: to‘g‘ri${won ? ' · +1 ball' : ''}`, true);
        } else {
          logEvt(chatIdD, 'daily_answer', `${name}: xato`, false);
        }
        return new Response('ok');
      }
      await sb.from('quiz_answers').upsert({
        chat_id: Number((link as any).chat_id), user_id: uid, name,
        question_id: (link as any).question_id, lesson_id: null,
        is_correct: ok, choice: choice < 0 ? null : choice,
      }, { onConflict: 'chat_id,user_id,question_id' });
      logEvt((link as any).chat_id, 'quiz_answer', `${name}: ${ok ? 'to`g`ri' : 'xato'}`, ok);
      await maybeFinishRun(Number((link as any).chat_id), String((link as any).question_id));
    }
    return new Response('ok');
  }

  /* 1) inline tugma bosildi */
  if (update.callback_query) {
    const cq = update.callback_query;
    const [kind, a, b] = String(cq?.data ?? '').split('|');
    try {
      if (kind === 'q' && a && b !== undefined) await onQuizAnswer(cq, a, b);
      else if (kind === 'dars' && a) {
        await api('answerCallbackQuery', { callback_query_id: cq.id });
        await sendLesson(Number(cq.message?.chat?.id ?? 0), a);
      }
      else if (kind === 'ptest' && a) {
        await api('answerCallbackQuery', { callback_query_id: cq.id });
        await runQuiz(Number(cq.message?.chat?.id ?? 0), [a, '3']);
      }
      else if (kind === 'ltest' && a) {
        /* dars ostidagi «📝 Test» — avval necha soniya tanlash (20 / 30 / qo'lda), boshqa yozuv yo'q */
        await api('answerCallbackQuery', { callback_query_id: cq.id });
        const cqChat2 = cq.message?.chat ?? {};
        await api('sendMessage', {
          chat_id: cqChat2.id,
          text: `⏱ <b>Test uchun vaqt tanlang</b>`,
          parse_mode: 'HTML',
          reply_markup: {
            inline_keyboard: [[
              { text: '20 soniya', callback_data: `lsec|${a}|20` },
              { text: '30 soniya', callback_data: `lsec|${a}|30` },
              { text: '✍️ Qo\u2018lda yozish', callback_data: `lsec|${a}|manual` },
            ]],
          },
        });
      }
      else if (kind === 'lsec' && a && b) {
        /* soniya tanlandi — test boshlash */
        await api('answerCallbackQuery', { callback_query_id: cq.id });
        const secArg = b === 'manual' ? '40' : String(Number(b));
        await runQuiz(Number(cq.message?.chat?.id ?? 0), [a, '15'], Number(secArg));
      }
      else if (kind === 'qman' && a) {
        /* dars ostidagi «❓ Savol» — savol-javob yozish sessiyasi */
        const cqChat = cq.message?.chat ?? {};
        await api('answerCallbackQuery', { callback_query_id: cq.id, text: 'Savol yozish boshlandi ❓' });
        await startQa(
          Number(cqChat.id ?? 0), a, Number(cq.from?.id ?? 0),
          String(cqChat.type ?? '') === 'private',
        );
      }
      else if (kind === 'lres' && a) {
        /* dars ostidagi «🏆 Natijalar» — o‘quvchilar shu darsdan qancha ball olgani */
        await api('answerCallbackQuery', { callback_query_id: cq.id });
        await sendLessonResults(Number(cq.message?.chat?.id ?? 0), a);
      }
      else if (kind === 'menu' && a) {
        await api('answerCallbackQuery', { callback_query_id: cq.id });
        const mc = cq.message?.chat ?? {};
        const mcid = Number(mc.id ?? 0);
        const isPriv = String(mc.type ?? '') === 'private';
        const fromId = Number(cq.from?.id ?? 0);
        const prof = await profileOf(fromId);
        const staff = ['admin', 'teacher'].includes(String(prof?.role ?? ''));
        if (a === 'reyting') await sendAppRating(mcid);
        else if (a === 'topshiriq') await mySubmissions(mcid, prof);
        else if (a === 'savol') {
          if (isPriv) await startQa(mcid, '', fromId, true);
          else await api('sendMessage', { chat_id: mcid, text: 'Savolni shaxsiy chatda yuboring: @' + botUname() });
        }
        else if (a === 'ai') {
          await api('sendMessage', { chat_id: mcid, text: '🤖 AI ustozga savol yozing: <code>/ai savol</code> yoki shunchaki xabar yuboring.', parse_mode: 'HTML' });
        }
        else if (a === 'kitob') {
          await api('sendMessage', {
            chat_id: mcid, text: '📖 <b>1-kitob · 23 dars qoidasi</b>',
            parse_mode: 'HTML',
            reply_markup: { inline_keyboard: [[{ text: '📖 Kitobni ochish', url: (APP ? APP.replace(/\/$/, '') + '/kitob' : appLink('kitob')) }]] },
          });
        }
        else if (a === 'rasm') await api('sendMessage', {
          chat_id: mcid,
          text: '🎨 <b>Rasm chizish</b>\n\nBuyruq: <code>/rasm olma daraxti</code>\nYoki shunchaki yozing: «olma daraxtini chizib ber»',
          parse_mode: 'HTML',
        });
        else if (a === 'diagramma') await api('sendMessage', {
          chat_id: mcid,
          text: '📐 <b>Diagramma</b>\n\nBuyruq: <code>/diagramma izofa</code> · <code>/diagramma arab alifbosi</code>\nYoki: «izofa diagrammasini tuzib ber»',
          parse_mode: 'HTML',
        });
        else if (a === 'taklif') await sendInvite(mcid, fromId, isPriv);
        else if (a === 'qoida') await sendLesson(mcid, '1-qoida');
        else if (a === 'test') await runQuiz(mcid, ['1', '3']);
        else if (a === 'guruhlar') await sendChannelList(mcid);
        else if (a === 'natija') await sendScore(mcid, 0);
        else if (a === 'savollar') await sendQaList(mcid);
        return new Response('ok');
      }
      else if (kind === 'chek' && a) {
        await api('answerCallbackQuery', { callback_query_id: cq.id, text: 'Ustozga yuborildi ✅' });
        const chatIdC = Number(cq.message?.chat?.id ?? 0);
        const { data: mm } = await sb.from('bot_media').select('chat_id,message_id,file_id,caption')
          .eq('id', a).maybeSingle();
        if (mm?.file_id && chatIdC) {
          const who = await profileOf(Number(cq.from?.id ?? 0));
          await handleReceipt(
            { photo: [{ file_id: mm.file_id }], caption: mm.caption ?? '', message_id: msgId(mm) , from: cq.from },
            chatIdC, who, true,
          );
        }
      }
      else if (kind === 'v' && a && b !== undefined) await onVote(cq, a, b);
      else await api('answerCallbackQuery', { callback_query_id: cq.id });
    } catch {
      await api('answerCallbackQuery', { callback_query_id: cq.id });
    }
    return new Response('ok');
  }

  /* 1) bot chatga qo'shildi / chiqarildi */
  const mc = update.my_chat_member;
  if (mc?.chat) {
    const status = String(mc.new_chat_member?.status ?? '');
    if (['member', 'administrator'].includes(status)) {
      await rememberChat(mc.chat, mc.from?.id);
      logEvt(mc.chat.id, 'join', `${mc.chat.title ?? ''} · ${status}`);
      /* Qo'shilgan har bir guruh/kanalga avval qiymat: bugungi mini-dars + test */
      await sendPromo(Number(mc.chat.id));
      await api('sendMessage', {
        chat_id: mc.chat.id,
        text:
          'Bu yerda buyruqlar:\n' +
          '<code>/dars 3</code> — video dars · <code>/test 3 5</code> — test\n' +
          '<code>/reyting</code> — ballar · <code>/promo</code> — bugungi mini-dars\n' +
          '<i>Oddiy xabarlarga aralashmayman — buyruq yozsangiz yoki @belgi bilan murojaat qilsangiz, javob beraman.</i>',
        parse_mode: 'HTML',
      });
    } else if (['left', 'kicked'].includes(status)) {
      await forgetChat(mc.chat.id);
      logEvt(mc.chat.id, 'leave', status);
    }
    return new Response('ok');
  }

  /* 2) kanal posti (kanalda faqat adminlar yoza oladi) */
  const post = update.channel_post ?? update.edited_channel_post;
  if (post?.chat?.id) {
    const chatId = post.chat.id;
    /* kanalga tashlangan audio kitob */
    if (await captureAudioBook(post, chatId, true)) return new Response('ok');
    /* rasm bilan post: izohida «/post 1 | matn» */
    const capCmd = String(post.caption ?? '').trim();
    if (/^\/post/i.test(capCmd)) {
      await publishPost(chatId, capCmd.replace(/^\/post(@\w+)?\s*/i, ''), { role: 'admin' }, post);
      return new Response('ok');
    }
    /* kanalga tashlangan video / sahifa / qoida / kitob — izohidagi dars raqami bilan saqlanadi */
    if (await captureMedia(post, chatId, true)) return new Response('ok');
    const text = String(post.text ?? '').trim();
    if (!text.startsWith('/')) return new Response('ok');
    await rememberChat(post.chat, post.from?.id);
    const cmd = text.split(/[\s@]/)[0].toLowerCase();
    const rest = text.replace(/^\/\w+(@\w+)?\s*/, '').trim();
    const row = await chatRow(chatId);
    const ownerRole = row?.added_by ? String((await profileOf(Number(row.added_by)))?.role ?? '') : '';
    const adminOk = ownerRole === 'admin' || ownerRole === 'teacher';
    logEvt(chatId, 'channel_cmd', `${cmd} ${rest}`.trim());

    if (cmd === '/toxtat' || cmd === '/to‘xtat' || cmd === '/stop') {
      await stopQuiz(chatId, Number(row?.added_by ?? 0));
      return new Response('ok');
    }
    if (cmd === '/davom' || cmd === '/davomet') { await resumeQuiz(chatId); return new Response('ok'); }
    if (cmd === '/test') { await runQuiz(chatId, rest.split(/\s+/).filter(Boolean)); return new Response('ok'); }
    if (cmd === '/sorovnoma') { await runPoll(chatId, rest, Number(row?.added_by ?? 0)); return new Response('ok'); }
    if (cmd === '/natija') { await sendScore(chatId, Number(rest) || 0); return new Response('ok'); }
    if (cmd === '/bellashuv' || cmd === '/battl') {
      if (/natija|hisob|score/i.test(rest)) await battleFinish(chatId);
      else await battleStart(chatId, rest.replace(/natija|hisob|score/gi, ''));
      return new Response('ok');
    }
    if (cmd === '/havolalar' || cmd === '/havola' || cmd === '/linklar') { await sendAllLinks(chatId, rest); return new Response('ok'); }
    if (cmd === '/javoblar' || cmd === '/kim') { await sendWho(chatId, Number(rest) || 0); return new Response('ok'); }
    if (cmd === '/qoida') {
      const lesson = await findLesson(Number(rest) || 1);
      const note = lesson ? await agentCall('lesson_note', { telegramId: Number(row?.added_by ?? 0), lessonId: lesson.id }) : null;
      await api('sendMessage', {
        chat_id: chatId,
        text: note?.body ? `📖 <b>${lesson.title}</b>\n\n${cut(String(note.body), 3500)}` : 'Bu dars uchun qoidalar hali qo‘shilmagan.',
        parse_mode: 'HTML',
      });
      return new Response('ok');
    }
    if (cmd === '/guruhlar') {
      const chats = await myChats();
      const body = chats.map((c: any, i: number) => `${i + 1}. ${c.kind === 'channel' ? '📢' : '👥'} ${c.title}`).join('\n') || 'Hozircha chat yo‘q';
      await api('sendMessage', { chat_id: chatId, text: `📋 <b>Bot turgan chatlar</b>\n\n${body}`, parse_mode: 'HTML' });
      return new Response('ok');
    }
    if (cmd === '/dars') { await sendLesson(chatId, rest); return new Response('ok'); }
    if (cmd === '/holat') { await sendStatus(chatId, rest); return new Response('ok'); }
    if (cmd === '/post' || cmd === '/elon') { await publishPost(chatId, rest, { role: adminOk ? 'admin' : '' }); return new Response('ok'); }
    if (cmd === '/yoz') { await writeAndPost(chatId, rest, { role: adminOk ? 'admin' : '' }); return new Response('ok'); }
    if (cmd === '/kunlik') {
      const slot = /savol|test|kviz/i.test(rest) ? 'savol' : 'kunlik';
      logEvt(chatId, 'kunlik', await dailyPost(true, chatId, slot, rest));
      return new Response('ok');
    }
    if (cmd === '/audio') { await listAudio(chatId, rest); return new Response('ok'); }
    if (cmd === '/kanallar') { await sendChannelList(chatId); return new Response('ok'); }
    if (cmd === '/promo' || cmd === '/reklama') {
      if (/hammasi|barcha|all/i.test(rest) && adminOk) {
        const res = await promoBroadcast(true);
        await api('sendMessage', { chat_id: chatId, text: `📤 Promo: ${res}` });
      } else {
        await sendPromo(chatId);
      }
      return new Response('ok');
    }
    if (cmd === '/start') {
      await sendPromo(chatId);
      return new Response('ok');
    }
    if (cmd === '/help') {
      await api('sendMessage', { chat_id: chatId, text: HELP(adminOk), parse_mode: 'HTML' });
      return new Response('ok');
    }
    if (cmd === '/elon') {
      if (!adminOk) { await api('sendMessage', { chat_id: chatId, text: 'E’lonni faqat admin yuboradi.' }); return new Response('ok'); }
      const body = rest.replace(/^[^|]*\|/, '').trim() || rest;
      const chats = await myChats();
      let sent = 0;
      for (const c of chats) {
        const r: any = await api('sendMessage', { chat_id: c.chat_id, text: `📢 ${body}`, parse_mode: 'HTML' });
        if (r?.ok) sent += 1;
      }
      await api('sendMessage', { chat_id: chatId, text: `📤 Yuborildi: ${sent}/${chats.length} chat` });
      return new Response('ok');
    }
    if (cmd === '/debug') { await api('sendMessage', { chat_id: chatId, text: await debugInfo(chatId, 0, 'channel'), parse_mode: 'HTML' }); return new Response('ok'); }
    if (cmd === '/chiqar') { await forgetChat(chatId); await api('leaveChat', { chat_id: chatId }); return new Response('ok'); }

    await api('sendMessage', { chat_id: chatId, text: 'Buyruqni tanimadim. /help — ro‘yxat.' });
    return new Response('ok');
  }

  /* 3) guruh / shaxsiy chat */
  const msg = update.message ?? update.edited_message;
  if (!msg?.chat?.id) return new Response('ok');
  const chatId = Number(msg.chat.id);
  const chatType = String(msg.chat.type ?? 'private');
  const isGroup = chatType === 'group' || chatType === 'supergroup';
  const text = String(msg.text ?? '').trim();
  const fromId = Number(msg.from?.id ?? 0);
  const prof = await profileOf(fromId);
  const isStaff = ['admin', 'teacher'].includes(String(prof?.role ?? ''));
  /* bloklangan foydalanuvchi botdan ham foydalana olmaydi */
  if (prof?.is_blocked && String(prof.role) !== 'admin') {
    await api('sendMessage', {
      chat_id: chatId,
      text: chatId < 0
        ? '⛔ Bu foydalanuvchi bloklangan.'
        : '⛔ Hisobingiz bloklangan. Ustoz bilan bog‘laning — /adminga yozing.',
      ...(chatId === fromId ? { reply_markup: kb(chatId) } : { reply_to_message_id: msg.message_id, allow_sending_without_reply: true }),
    });
    return new Response('ok');
  }

  if (isGroup) await rememberChat(msg.chat, fromId);

  /* 🎉 guruhga yangi a'zo qo'shildi — qisqa tanishtiruv + 1-dars chaqiruvi */
  if (isGroup && Array.isArray(msg.new_chat_members) && msg.new_chat_members.length) {
    const humans = msg.new_chat_members.filter((m: any) => !m?.is_bot);
    if (humans.length) {
      try { await welcomeMembers(chatId, humans); } catch { /* jim */ }
      return new Response('ok');
    }
  }

  try {
    /* guruhda: faqat buyruq, @mention yoki botga reply */
    if (isGroup) {
      const uname = await myUsername();
      const mentioned = uname ? text.toLowerCase().includes('@' + uname.toLowerCase()) : false;
      const isCmd = text.startsWith('/');
      const repliedToBot = !!msg.reply_to_message?.from?.is_bot;
      /* oddiy gap, @mention yoki botga reply — uchalasidan ham niyat aniqlanadi:
         «@bot 6-dars havolalari», «test ber», «reyting qani», «qoida ayt» */
      const qtext = mentioned && uname ? text.replace(new RegExp(`@${uname}`, 'gi'), '').trim() : text;
      const low = qtext.toLowerCase();
      /* Guruhda jim turamiz: faqat @mention, reply yoki ANIQ dars so'rovi bo'lsa javob beramiz.
         «3-dars», «dars 3», «3-sahifa», «test 3», «qoida 4» kabi. */
      const askLesson = /(^|\s)\d{1,3}\s*[-–]?\s*(dars|bet|sahifa|kitob)\b/i.test(qtext) ||
        /\b(dars|sahifa|bet|qoida|test|video)\s*[-–]?\s*\d{1,3}\b/i.test(qtext);
      const plainQuery = !isCmd && qtext.length <= 160 &&
        (mentioned || repliedToBot || (askLesson && qtext.length <= 60));
      const intent = !plainQuery ? '' :
        /(bellashuv|batl|jamoa)/.test(low) ? 'bellashuv' :
        /(havola|link|silka|manzil|qani video|video qani)/.test(low) ? 'havola' :
        /(test|savol|sinov|quiz)/.test(low) ? 'test' :
        /(reyting|reytingim|ball|o.?rin|kim oldinda|peshqadam)/.test(low) ? 'reyting' :
        /(natija|natijalar|javoblar)/.test(low) ? 'natija' :
        /(qoida|izoh|tushuntir)/.test(low) ? 'qoida' :
        /(dars|video|kitob)/.test(low) ? 'dars' : '';
      /* MULTIMODAL (guruh): botga reply yoki @mention bo‘lgan OVOZ / RASM — AI eshitadi/ko‘radi.
         Aks holda guruhdagi oddiy rasmlarga aralashmaymiz. */
      const mediaForBot = !isCmd && (mentioned || repliedToBot);
      if (mediaForBot && msg.voice?.file_id) {
        await voiceAnswer(chatId, fromId, msg.from?.first_name, msg.voice.file_id, msg.message_id);
        logEvt(chatId, 'voice_group', 'ovozli savol');
        return new Response('ok');
      }
      if (mediaForBot && msg.photo?.length) {
        const ph = msg.photo[msg.photo.length - 1];
        await visionAnswer(chatId, fromId, msg.from?.first_name, ph.file_id,
          String(msg.caption ?? '').trim() || 'Bu rasmda nima bor? Qisqa tushuntir.',
          { replyTo: msg.message_id });
        logEvt(chatId, 'vision_group', cut(String(msg.caption ?? ''), 60));
        return new Response('ok');
      }
      if (!isCmd && !mentioned && !repliedToBot && !intent) return new Response('ok');
      if (isStaff && (msg.video || msg.photo || msg.document) && (await captureMedia(msg, chatId, true))) {
        return new Response('ok');
      }
      if ((msg.photo || msg.document) && !isCmd) return new Response('ok');

      /* «❓ Savol» tugmasi bosilganda «savolni reply qilib yozing» xabari keladi —
         unga reply qilingan savol matni AI/niyatlarga tushib qolmasin */
      if (!isCmd && msg.reply_to_message && (await captureQaQuestion(chatId, fromId, msg))) {
        return new Response('ok');
      }

      const cmd = isCmd ? text.split(/[\s@]/)[0].toLowerCase() : '';
      const rest = isCmd ? text.replace(/^\/\w+(@\w+)?\s*/, '').trim() : text.replace(new RegExp(`@${uname}`, 'gi'), '').trim();
      const tgAdmin = await isChatAdmin(chatId, fromId);
      const canControl = tgAdmin || String(prof?.role ?? '') === 'admin';
      logEvt(chatId, 'group_cmd', `${cmd || 'mention'} ${cut(rest, 60)}`);

      /* @mention «rasm chiz» / «diagramma tuz» → darhol chizamiz */
      const gen = mentioned && !isCmd ? routeGenerate(qtext) : null;
      if (gen) {
        if (gen.kind === 'dia') await generateDiagram(chatId, fromId, gen.prompt, msg.message_id);
        else await generateImage(chatId, fromId, gen.prompt, msg.message_id);
        logEvt(chatId, gen.kind === 'dia' ? 'diagram_group' : 'image_group', cut(gen.prompt, 60));
        return new Response('ok');
      }

      /* @mention + savol → AI ustoz javob beradi (guruhda ham) */
      if (mentioned && !isCmd && !intent && /\?|\b(nima|qanday|nega|nimaga|kim|qayerda|qachon|nechta|tushuntir|izohla)\b/i.test(qtext)) {
        await api('sendChatAction', { chat_id: chatId, action: 'typing' });
        const answer = await ai('chat', { telegramId: fromId || chatId, name: msg.from?.first_name, text: qtext });
        await api('sendMessage', {
          chat_id: chatId,
          text: answer ? cut(String(answer), 3500) : 'Hozir javob bera olmadim — birozdan keyin yozing.',
          disable_web_page_preview: true,
          reply_to_message_id: msg.message_id,
          allow_sending_without_reply: true,
        });
        logEvt(chatId, 'ai_group', cut(qtext, 60));
        return new Response('ok');
      }

      /* @mention qildi, lekin niyat aniqlanmadi — jim qolmay qisqa yo'l ko'rsatamiz */
      if (mentioned && !isCmd && !intent) {
        await api('sendMessage', {
          chat_id: chatId,
          text:
            '🤖 Nima kerakligini yozing:\n' +
            '<code>6-dars</code> — video + sahifa\n' +
            '<code>test 6</code> · <code>reyting</code> · <code>qoida 6</code>',
          parse_mode: 'HTML',
          reply_to_message_id: msg.message_id,
          allow_sending_without_reply: true,
        });
        return new Response('ok');
      }

      if (intent && !cmd) {
        const num = Number((qtext.match(/(\d{1,2})/) ?? [])[1] ?? 0);
        if (intent === 'test') {
          if (!canControl && !isStaff) {
            await api('sendMessage', { chat_id: chatId, text: 'Testni ustoz boshlaydi. Hozirgi natija: /natija' });
          } else {
            await runQuiz(chatId, num ? [String(num), '5'] : []);
          }
          return new Response('ok');
        }
        if (intent === 'reyting') { await sendAppRating(chatId); return new Response('ok'); }
        if (intent === 'natija') { await sendScore(chatId, num || 0); return new Response('ok'); }
        if (intent === 'qoida') {
          const lesson = await lessonRowByArg(qtext);
          if (lesson) await sendLesson(chatId, qtext);
          else await api('sendMessage', { chat_id: chatId, text: 'Dars raqamini yozing: /qoida 4' });
          return new Response('ok');
        }
        /* «2-kitob 5-dars», «5-dars», «dars 3» — matnni to‘liq beramiz:
           aks holda kitob raqami yo‘qolib, 1-kitob darsi chiqib qoladi */
        if (intent === 'dars') { await sendLesson(chatId, qtext || String(num || 1)); return new Response('ok'); }
        if (intent === 'havola') { await sendAllLinks(chatId, num ? String(num) : ''); return new Response('ok'); }
        if (intent === 'bellashuv') { await battleStart(chatId, String(num || 1)); return new Response('ok'); }
      }

      if (cmd && (await ownerCommand(cmd, rest, msg, prof))) return new Response('ok');
      if (cmd === '/video') { await attachMedia(chatId, rest, prof, 'video'); return new Response('ok'); }
      if (cmd === '/kitob') { await attachMedia(chatId, rest, prof, 'pdf'); return new Response('ok'); }
      if (cmd === '/dars') { await sendLesson(chatId, rest); return new Response('ok'); }
      if (cmd === '/holat') { await sendStatus(chatId, rest); return new Response('ok'); }
      if (cmd === '/tuz') { await makeQuiz(chatId, fromId, rest, prof); return new Response('ok'); }

      if (cmd === '/post') { await publishPost(chatId, rest, prof); return new Response('ok'); }
      if (cmd === '/yoz') { await writeAndPost(chatId, rest, prof); return new Response('ok'); }
      if (cmd === '/kanallar') { await sendChannelList(chatId); return new Response('ok'); }
      if (cmd === '/kunlik') {
        if (/guruh/i.test(rest)) {
          if (!canControl && !isStaff) { await api('sendMessage', { chat_id: chatId, text: 'Kunlik savolni faqat ustoz/admin boshlaydi.' }); return new Response('ok'); }
          await api('sendMessage', { chat_id: chatId, text: `🧠 Guruh savoli: ${await groupDaily(true, chatId)}` });
          return new Response('ok');
        }
        const slot = /savol|test|kviz/i.test(rest) ? 'savol' : 'kunlik';
        logEvt(chatId, 'kunlik', await dailyPost(true, chatId, slot, rest));
        return new Response('ok');
      }
      if (cmd === '/audio') { await listAudio(chatId, rest); return new Response('ok'); }
      if (cmd === '/promo' || cmd === '/reklama') {
        if (/hammasi|barcha|all/i.test(rest)) {
          if (!canControl && !isStaff) {
            await api('sendMessage', { chat_id: chatId, text: 'Hammaga yuborishni faqat ustoz/admin qiladi.' });
          } else {
            const res = await promoBroadcast(true);
            await api('sendMessage', { chat_id: chatId, text: `📤 Promo: ${res}` });
          }
        } else {
          await sendPromo(chatId);
        }
        return new Response('ok');
      }
      if (cmd === '/start') {
        await sendPromo(chatId);
        return new Response('ok');
      }
      if (cmd === '/yordam' || cmd === '/menyu' || cmd === '/nima') { await sendMenu(chatId, isStaff, false); return new Response('ok'); }
      if (cmd === '/help') {
        await api('sendMessage', { chat_id: chatId, text: HELP(canControl), parse_mode: 'HTML' });
        return new Response('ok');
      }
      if (cmd === '/debug') {
        await api('sendMessage', {
          chat_id: chatId,
          text: canControl ? await debugInfo(chatId, fromId, chatType) : 'Diagnostika faqat admin uchun.',
          parse_mode: 'HTML',
        });
        return new Response('ok');
      }
      if (cmd === '/toxtat' || cmd === '/to‘xtat' || cmd === '/stop') {
        if (!canControl && !isStaff) {
          await api('sendMessage', { chat_id: chatId, text: 'Testni faqat ustoz/admin to‘xtatadi.' });
          return new Response('ok');
        }
        await stopQuiz(chatId, fromId);
        return new Response('ok');
      }
      if (cmd === '/davom' || cmd === '/davomet') { await resumeQuiz(chatId); return new Response('ok'); }
      if (cmd === '/test' || cmd === '/quiz') {
        if (!canControl && !isStaff) {
          await api('sendMessage', { chat_id: chatId, text: 'Testni faqat ustoz/admin boshlaydi.' });
          return new Response('ok');
        }
        await runQuiz(chatId, rest.split(/\s+/).filter(Boolean));
        return new Response('ok');
      }
      if (cmd === '/reyting') { await sendAppRating(chatId); return new Response('ok'); }
      if (cmd === '/bellashuv' || cmd === '/battl') {
        if (/natija|hisob|score/i.test(rest)) await battleFinish(chatId);
        else await battleStart(chatId, rest.replace(/natija|hisob|score/gi, ''));
        return new Response('ok');
      }
      if (cmd === '/havolalar' || cmd === '/havola' || cmd === '/linklar') { await sendAllLinks(chatId, rest); return new Response('ok'); }
      if (cmd === '/natija') {
        await sendScore(chatId, Number(rest) || 0);
        return new Response('ok');
      }
      if (cmd === '/javoblar' || cmd === '/kim') {
        await sendWho(chatId, Number(rest) || 0);
        return new Response('ok');
      }
      if (cmd === '/sorovnoma') {
        if (!canControl && !isStaff) {
          await api('sendMessage', { chat_id: chatId, text: 'So‘rovnomani faqat ustoz/admin boshlaydi.' });
          return new Response('ok');
        }
        await runPoll(chatId, rest, fromId);
        return new Response('ok');
      }
      if (cmd === '/qoida') {
        const lesson = await findLesson(Number(rest) || 1);
        if (!lesson) { await api('sendMessage', { chat_id: chatId, text: 'Dars raqamini yozing: /qoida 4' }); return new Response('ok'); }
        const note = await agentCall('lesson_note', { telegramId: fromId, lessonId: lesson.id });
        await api('sendMessage', {
          chat_id: chatId,
          text: note?.body
            ? `📖 <b>${lesson.title}</b>\n\n${cut(String(note.body), 3500)}`
            : `${lesson.title} uchun qoidalar hali qo‘shilmagan. Ilovadagi darsda ko‘rish mumkin.`,
          parse_mode: 'HTML',
          reply_markup: kb(chatId),
        });
        return new Response('ok');
      }
      if (cmd === '/guruhlar') {
        const chats = await myChats();
        const body = chats.map((c: any, i: number) => `${i + 1}. ${c.kind === 'channel' ? '📢' : '👥'} ${c.title}`).join('\n') || 'Hozircha chat yo‘q';
        await api('sendMessage', { chat_id: chatId, text: `📋 <b>Bot turgan chatlar</b>\n\n${body}`, parse_mode: 'HTML' });
        return new Response('ok');
      }
      if (cmd === '/adminga') {
        const staff = await staffIds();
        await Promise.all(staff.map((id) => api('sendMessage', {
          chat_id: id,
          text: `📨 <b>${msg.chat.title ?? 'Guruh'}</b>\n👤 ${msg.from?.first_name ?? 'A’zo'}: ${rest || '(matn yo‘q)'}`,
          parse_mode: 'HTML',
        })));
        await api('sendMessage', { chat_id: chatId, text: '✅ Ustozga yuborildi.' });
        return new Response('ok');
      }
      if (cmd === '/buyruq' || cmd === '/agent') {
        if (String(prof?.role ?? '') !== 'admin') {
          await api('sendMessage', { chat_id: chatId, text: 'Bu buyruq faqat admin uchun.' });
          return new Response('ok');
        }
        if (!rest) { await api('sendMessage', { chat_id: chatId, text: 'Misol: <code>/buyruq barcha guruhlarga: ertaga dars 20:00 da</code>', parse_mode: 'HTML' }); return new Response('ok'); }
        await api('sendChatAction', { chat_id: chatId, action: 'typing' });
        const res = await agentCall('agent_cmd', { telegramId: fromId, text: rest });
        await api('sendMessage', { chat_id: chatId, text: cut(String(res?.answer ?? 'Bosh agent javob bermadi — buyruqni aniqroq yozing.'), 3800) });
        return new Response('ok');
      }
      if (cmd === '/elon') {
        if (!canControl) { await api('sendMessage', { chat_id: chatId, text: 'E’lonni faqat admin yuboradi.' }); return new Response('ok'); }
        const body = rest.includes('|') ? rest.split('|').slice(1).join('|').trim() : rest;
        const chats = await myChats();
        let sent = 0;
        for (const c of chats) {
          const r: any = await api('sendMessage', { chat_id: c.chat_id, text: `📢 ${body}`, parse_mode: 'HTML' });
          if (r?.ok) sent += 1;
        }
        const appRes = await agentCall('agent_cmd', { telegramId: fromId, text: `barcha guruhlarga: ${body}` });
        await api('sendMessage', {
          chat_id: chatId,
          text: `📤 <b>Yuborildi</b>\n\n• Telegram chatlari: ${sent}/${chats.length}\n• Ilova guruhlari: ${appRes?.answer ? 'bosh agent bajardi' : '—'}`,
          parse_mode: 'HTML',
        });
        return new Response('ok');
      }
      if (cmd === '/rasm' || cmd === '/surat' || cmd === '/image' || cmd === '/chiz') {
        await generateImage(chatId, fromId, rest, msg.message_id);
        return new Response('ok');
      }
      if (cmd === '/diagramma' || cmd === '/diagram' || cmd === '/szema' || cmd === '/sxema') {
        await generateDiagram(chatId, fromId, rest, msg.message_id);
        return new Response('ok');
      }
      if (cmd === '/taklif' || cmd === '/invite' || cmd === '/dost') {
        await sendInvite(chatId, fromId, false);
        return new Response('ok');
      }
      if (cmd === '/chiqar') {
        if (!canControl) { await api('sendMessage', { chat_id: chatId, text: 'Faqat admin.' }); return new Response('ok'); }
        await api('sendMessage', { chat_id: chatId, text: 'Xo‘p, chatdan chiqdim. Qayta qo‘shsangiz yana boshqaraman 👋' });
        await forgetChat(chatId);
        await api('leaveChat', { chat_id: chatId });
        return new Response('ok');
      }

      /* ustoz/admin: test vaqti · savol-javob */
      if (cmd === '/vaqt') {
        if (!canControl && !isStaff) { await api('sendMessage', { chat_id: chatId, text: 'Test vaqtini faqat ustoz/admin o‘zgartiradi.' }); return new Response('ok'); }
        if (/^\d+/.test(rest)) await setVaqt(chatId, rest.split(/\s+/)[0], rest.split(/\s+/)[1] ?? '');
        else await sendVaqtList(chatId);
        return new Response('ok');
      }
      if (cmd === '/savollar') {
        if (!canControl && !isStaff) { await api('sendMessage', { chat_id: chatId, text: 'Savollarni faqat ustoz/admin ko‘radi.' }); return new Response('ok'); }
        await sendQaList(chatId);
        return new Response('ok');
      }
      if (cmd === '/javob' && rest) {
        if (!canControl && !isStaff) { await api('sendMessage', { chat_id: chatId, text: 'Javobni faqat ustoz/admin yozadi.' }); return new Response('ok'); }
        const parts = rest.split(/\s+/);
        const okQa = await answerQa(chatId, parts[0], parts.slice(1).join(' '));
        if (!okQa) await api('sendMessage', { chat_id: chatId, text: 'Thread topilmadi yoki javob bo‘sh. <code>/savollar</code> dan ko‘ring.' });
        return new Response('ok');
      }

      // buyruq emas → AI javob
      await api('sendChatAction', { chat_id: chatId, action: 'typing' });
      const answer = await ai('chat', { telegramId: fromId || chatId, name: msg.from?.first_name, text: rest || 'Salom' });
      await api('sendMessage', {
        chat_id: chatId,
        text: answer ? cut(answer, 3500) : 'Hozir javob bera olmadim — birozdan keyin urinib ko‘ring.',
        reply_to_message_id: msg.message_id,
        allow_sending_without_reply: true,
        disable_web_page_preview: true,
      });
      return new Response('ok');
    }

    /* ---- shaxsiy chat ---- */
    // ustoz botga video tashlab, izohida «/video 3» deb yozsa — darsga biriktiriladi
    if (await captureAudioBook(msg, chatId, ['admin', 'teacher'].includes(String(prof?.role ?? '')))) {
      return new Response('ok');
    }
    /* o'quvchi topshirig'i: ovoz/rasm/video/matn — izohida «topshiriq» bo'lsa */
    if (String(prof?.role ?? '') === 'student' && (await captureSubmission(msg, chatId, prof))) {
      return new Response('ok');
    }
    const capCmd2 = String(msg.caption ?? '').trim();
    if (/^\/post/i.test(capCmd2)) {
      await publishPost(chatId, capCmd2.replace(/^\/post(@\w+)?\s*/i, ''), prof, msg);
      return new Response('ok');
    }
    // ustoz botga video / sahifa / qoida / kitob tashlaydi — izohida dars raqami
    if (['admin', 'teacher'].includes(String(prof?.role ?? '')) && (msg.video || msg.photo || msg.document || msg.text)) {
      if (await captureMedia(msg, chatId, true)) return new Response('ok');
    }

    if (msg.photo || msg.document) {
      const receipt = await handleReceipt(msg, chatId, prof);
      if (receipt) return new Response('ok');
    }

    const cmd = text.startsWith('/') ? text.split(/[\s@]/)[0].toLowerCase() : '';
    const rest = text.replace(/^\/\w+(@\w+)?\s*/, '').trim();

    if (cmd === '/start') {
      /* 🎁 taklif havolasi: t.me/<bot>?start=ref_<telegram_id> */
      const refM = rest.match(/^ref_(\d{4,})$/);
      if (refM) await recordReferral(fromId, Number(refM[1]));
      await api('sendMessage', {
        chat_id: chatId,
        text:
          'Assalomu alaykum! 🌿\n<b>Arab tili — Edupoint</b>\n\n' +
          'Bu yerda darsni shu chatning o‘zida ochasiz: video, sahifa, qoida — keyin 15 test va fleshkard.\n\n' +
          '🎬 <code>/dars 1</code> — birinchi video dars\n' +
          '📝 <code>/test 1 3</code> — uchta mini-test, javobni tugmadan berasiz\n' +
          '📘 <code>/promo</code> — bugungi 1 daqiqalik dars\n' +
          '🤖 <code>/ai savol</code> — AI ustozga savol\n' +
          '🖼 Rasm yuboring — AI tushuntiradi · 🎤 Ovoz yuboring — eshitadi\n' +
          '🎨 <code>/rasm olma daraxti</code> — rasm chizadi\n' +
          '📐 <code>/diagramma izofa</code> — diagramma tuzadi\n' +
          '🎁 <code>/taklif</code> — do‘stlarni taklif qilib ball yig‘ing\n\n' +
          '💳 To‘lov chekini rasm qilib shu chatga yuboring — ustozga darhol boradi.\n\n' +
          'To‘liq ilova — pastdagi tugmada 👇',
        parse_mode: 'HTML', reply_markup: kb(chatId),
      });
      /* tugmali menyu — o'quvchi nimalar qila olishini ko'radi */
      await sendMenu(chatId, isStaff, true);
      return new Response('ok');
    }

    /* 🎤 OVOZLI XABAR — AI eshitadi va javob beradi */
    if (msg.voice || msg.video_note) {
      const vf = msg.voice ?? msg.video_note;
      if (vf?.file_id) {
        /* ustoz audio kitob sifatida yuborgan bo'lsa — yuqorida captureAudioBook oldi */
        await voiceAnswer(chatId, fromId, msg.from?.first_name, vf.file_id, msg.message_id);
        return new Response('ok');
      }
    }

    /* 🖼 RASM — AI ko'radi (chek/topshiriq yuqorida ushlangan) */
    if (msg.photo?.length || (msg.document && /image\//.test(String(msg.document.mime_type ?? '')))) {
      const ph = msg.photo?.length ? msg.photo[msg.photo.length - 1] : msg.document;
      const cap = String(msg.caption ?? '').trim();
      if (ph?.file_id) {
        const mediaId = await savePendingMedia(chatId, msg, ph.file_id, cap);
        await visionAnswer(chatId, fromId, msg.from?.first_name, ph.file_id, cap, {
          replyTo: msg.message_id,
          classifyReceipt: true,
          keyboard: {
            inline_keyboard: [[{ text: '🧾 Bu to‘lov cheki', callback_data: `chek|${mediaId}` }]],
          },
        });
        return new Response('ok');
      }
    }

    /* 🎨 /rasm · 📐 /diagramma · 🎁 /taklif */
    if (cmd === '/rasm' || cmd === '/surat' || cmd === '/image' || cmd === '/chiz') {
      await generateImage(chatId, fromId, rest, msg.message_id);
      return new Response('ok');
    }
    if (cmd === '/diagramma' || cmd === '/diagram' || cmd === '/szema' || cmd === '/sxema') {
      await generateDiagram(chatId, fromId, rest, msg.message_id);
      return new Response('ok');
    }
    if (cmd === '/taklif' || cmd === '/invite' || cmd === '/dost') {
      await sendInvite(chatId, fromId, true);
      return new Response('ok');
    }

    if (cmd === '/promo' || cmd === '/reklama') {
      if (/hammasi|barcha|all/i.test(rest)) {
        if (!isStaff) {
          await api('sendMessage', { chat_id: chatId, text: 'Hammaga yuborishni faqat ustoz/admin qiladi.' });
        } else {
          const res = await promoBroadcast(true);
          await api('sendMessage', { chat_id: chatId, text: `📤 Promo: ${res}` });
        }
      } else {
        await sendPromo(chatId);
      }
      return new Response('ok');
    }

    if (cmd === '/yangila') {
      if (!isStaff) {
        await api('sendMessage', { chat_id: chatId, text: 'Yangilashni faqat ustoz/admin qiladi.' });
        return new Response('ok');
      }
      await api('sendChatAction', { chat_id: chatId, action: 'typing' });
      const res = await fullSync();
      await api('sendMessage', { chat_id: chatId, text: `🔄 Yangilandi: ${res}` });
      logEvt(chatId, 'manual_sync', cut(res, 200));
      return new Response('ok');
    }

    if (cmd && (await ownerCommand(cmd, rest, msg, prof))) return new Response('ok');
    if (cmd === '/dars') { await sendLesson(chatId, rest); return new Response('ok'); }
    if (cmd === '/holat') { await sendStatus(chatId, rest); return new Response('ok'); }
    if (cmd === '/video') { await attachMedia(chatId, rest, prof, 'video'); return new Response('ok'); }
    if (cmd === '/kitob') { await attachMedia(chatId, rest, prof, 'pdf'); return new Response('ok'); }
    if (cmd === '/tuz') { await makeQuiz(chatId, fromId, rest, prof); return new Response('ok'); }
    if (cmd === '/toxtat' || cmd === '/to‘xtat' || cmd === '/stop') {
      await stopQuiz(Number(chatId), Number(fromId));
      return new Response('ok');
    }
    if (cmd === '/davom' || cmd === '/davomet') { await resumeQuiz(chatId); return new Response('ok'); }
    if (cmd === '/test' || cmd === '/quiz') { await runQuiz(chatId, rest.split(/\s+/).filter(Boolean)); return new Response('ok'); }
    if (cmd === '/reyting') { await sendAppRating(chatId); return new Response('ok'); }
    if (cmd === '/natija') { await sendScore(chatId, Number(rest) || 0); return new Response('ok'); }
    if (cmd === '/bellashuv' || cmd === '/battl') {
      if (/natija|hisob|score/i.test(rest)) await battleFinish(chatId);
      else await battleStart(chatId, rest.replace(/natija|hisob|score/gi, ''));
      return new Response('ok');
    }
    if (cmd === '/havolalar' || cmd === '/havola' || cmd === '/linklar') { await sendAllLinks(chatId, rest); return new Response('ok'); }
    if (cmd === '/javoblar' || cmd === '/kim') { await sendWho(chatId, Number(rest) || 0); return new Response('ok'); }
    if (cmd === '/vaqt') {
      if (!isStaff) { await api('sendMessage', { chat_id: chatId, text: 'Test vaqtini faqat ustoz/admin o‘zgartiradi.' }); return new Response('ok'); }
      if (/^\d+/.test(rest)) await setVaqt(chatId, rest.split(/\s+/)[0], rest.split(/\s+/)[1] ?? '');
      else await sendVaqtList(chatId);
      return new Response('ok');
    }
    if (cmd === '/savollar') {
      if (!isStaff) { await api('sendMessage', { chat_id: chatId, text: 'Savollarni faqat ustoz/admin ko‘radi.' }); return new Response('ok'); }
      await sendQaList(chatId);
      return new Response('ok');
    }
    if (cmd === '/javob' && rest) {
      if (!isStaff) { await api('sendMessage', { chat_id: chatId, text: 'Javobni faqat ustoz/admin yozadi.' }); return new Response('ok'); }
      const parts = rest.split(/\s+/);
      const okQa = await answerQa(chatId, parts[0], parts.slice(1).join(' '));
      if (!okQa) await api('sendMessage', { chat_id: chatId, text: 'Thread topilmadi yoki javob bo‘sh. <code>/savollar</code> dan ko‘ring.' });
      return new Response('ok');
    }
    if (cmd === '/sorovnoma') { await runPoll(chatId, rest, fromId); return new Response('ok'); }
    if (cmd === '/debug') {
      await api('sendMessage', { chat_id: chatId, text: await debugInfo(chatId, fromId, chatType), parse_mode: 'HTML' });
      return new Response('ok');
    }
    if (cmd === '/guruhlar') {
      const chats = await myChats();
      const body = chats.map((c: any, i: number) => `${i + 1}. ${c.kind === 'channel' ? '📢' : '👥'} ${c.title}`).join('\n') || 'Hozircha chat yo‘q';
      await api('sendMessage', {
        chat_id: chatId,
        text: `📋 <b>Bot boshqarayotgan chatlar</b>\n\n${body}\n\n` +
          (isStaff ? 'E’lon: <code>/elon nom | matn</code> · Test: <code>/test 4 5</code>' : ''),
        parse_mode: 'HTML',
      });
      return new Response('ok');
    }
    if (isStaff && cmd === '/buyruq') {
      if (!rest) { await api('sendMessage', { chat_id: chatId, text: 'Misol: <code>/buyruq barcha guruhlarga: ertaga dars 20:00 da</code>', parse_mode: 'HTML' }); return new Response('ok'); }
      await api('sendChatAction', { chat_id: chatId, action: 'typing' });
      const res = await agentCall('agent_cmd', { telegramId: fromId, text: rest });
      await api('sendMessage', { chat_id: chatId, text: cut(String(res?.answer ?? 'Bosh agent javob bermadi — buyruqni aniqroq yozing.'), 3800) });
      return new Response('ok');
    }
    if (isStaff && cmd === '/elon') {
      const body = rest.includes('|') ? rest.split('|').slice(1).join('|').trim() : rest;
      if (!body) { await api('sendMessage', { chat_id: chatId, text: 'Misol: <code>/elon | Ertaga dars 20:00 da</code>', parse_mode: 'HTML' }); return new Response('ok'); }
      const chats = await myChats();
      let sent = 0;
      for (const c of chats) {
        const r: any = await api('sendMessage', { chat_id: c.chat_id, text: `📢 ${body}`, parse_mode: 'HTML' });
        if (r?.ok) sent += 1;
      }
      const appRes = await agentCall('agent_cmd', { telegramId: fromId, text: `barcha guruhlarga: ${body}` });
      await api('sendMessage', {
        chat_id: chatId,
        text: `📤 <b>Yuborildi</b>\n\n• Telegram chatlari: ${sent}/${chats.length}\n• Ilova guruhlari: ${appRes?.answer ? 'bosh agent bajardi' : '—'}\n\n${cut(String(appRes?.answer ?? ''), 1200)}`,
        parse_mode: 'HTML',
      });
      return new Response('ok');
    }
    if (cmd === '/chek') {
      await api('sendMessage', {
        chat_id: chatId,
        text: '🧾 To‘lov chekining rasmini shu chatga yuboring — ustoz/admin uni rasm bilan birga ko‘radi.',
        reply_markup: kb(chatId),
      });
      return new Response('ok');
    }
    if (cmd === '/hulosa' || cmd === '/xulosa') {
      await api('sendChatAction', { chat_id: chatId, action: 'typing' });
      const sum = await ai('summary', { telegramId: fromId || chatId });
      await api('sendMessage', {
        chat_id: chatId,
        text: sum ? `📊 <b>Suhbat xulosasi</b>\n\n${sum}` : 'Xulosa tayyorlanmadi — keyinroq urinib ko‘ring.',
        parse_mode: 'HTML', reply_markup: kb(chatId),
      });
      return new Response('ok');
    }
    if (cmd === '/post') { await publishPost(chatId, rest, prof, msg); return new Response('ok'); }
    if (cmd === '/yoz') { await writeAndPost(chatId, rest, prof); return new Response('ok'); }
    if (cmd === '/kanallar') { await sendChannelList(chatId); return new Response('ok'); }
    if (cmd === '/kunlik') {
      const slot = /savol|test|kviz/i.test(rest) ? 'savol' : 'kunlik';
      const r = await dailyPost(true, undefined, slot, rest);
      await api('sendMessage', {
        chat_id: chatId,
        text: r === 'kanal yo‘q' ? '📢 Kanal topilmadi — botni kanalga admin qiling.' : `✅ Kanalga joylandi: ${r}`,
        parse_mode: 'HTML',
      });
      return new Response('ok');
    }
    if (cmd === '/audio') { await listAudio(chatId, rest); return new Response('ok'); }
    if (cmd === '/topshiriqim' || cmd === '/topshiriqlarim') { await mySubmissions(chatId, prof); return new Response('ok'); }
    if (cmd === '/savol' || cmd === '/savolim') { await startQa(chatId, rest, fromId, true); return new Response('ok'); }
    if (cmd === '/help') {
      await api('sendMessage', { chat_id: chatId, text: HELP(isStaff), parse_mode: 'HTML', reply_markup: kb(chatId) });
      return new Response('ok');
    }
    if (cmd === '/yordam' || cmd === '/menyu' || cmd === '/nima') {
      await sendMenu(chatId, isStaff, true);
      return new Response('ok');
    }

    /* savol yozish (shaxsiy chatda pending thread bo‘lsa) — AI ga tushib qolmasin */
    if (!cmd && text.length > 0 && await captureQaQuestion(chatId, fromId, msg)) {
      return new Response('ok');
    }

    /* dars so'rovi — «3-dars», «dars 3», «3-sahifa», «sahifa 2»: AI ga tushib
       «guruhlarga tashlayman» deb javob bermasin — darsni shu chatda yuboramiz */
    if (!cmd) {
      const askM = text.match(/(\d{1,3})\s*[-–]?\s*(dars|sahifa|bet|kitob|qoida)\b/i)
        ?? text.match(/\b(dars|sahifa|bet|kitob|qoida)\s*[-–]?\s*(\d{1,3})\b/i);
      if (askM) {
        /* to‘liq matn beriladi: «2-kitob 5-dars» da kitob raqami saqlanib qoladi */
        await sendLesson(chatId, text);
        return new Response('ok');
      }
      /* o‘chirish so‘rovi — faqat aynan shu dars o‘chiriladi, boshqasi emas */
      if (/(o‘chir|ochirish|delete|o‘chir|tortish|olib tashla)/i.test(text)) {
        const delM = text.match(/(\d{1,3})\s*[-–]?\s*(dars|sahifa|bet|kitob|qoida)\b/i)
          ?? text.match(/\b(dars|sahifa|bet|kitob|qoida)\s*[-–]?\s*(\d{1,3})\b/i);
        if (delM && isStaff) {
          const num = Number(delM[1] ?? delM[2] ?? 0) || 1;
          await deleteLesson(chatId, num, prof);
          return new Response('ok');
        }
        if (isStaff) {
          await api('sendMessage', {
            chat_id: chatId,
            text: 'O‘chirmoqchi bo‘lgan dars raqamini yozing: <code>o‘chir 3-dars</code> (faqat shu dars o‘chiriladi).',
            parse_mode: 'HTML',
            reply_markup: kb(chatId),
          });
          return new Response('ok');
        }
        await api('sendMessage', { chat_id: chatId, text: 'O‘chirishni faqat ustoz/admin qiladi.', reply_markup: kb(chatId) });
        return new Response('ok');
      }
    }

    if (cmd === '/ochirish' || cmd === '/delete') {
      if (!isStaff) { await api('sendMessage', { chat_id: chatId, text: 'O‘chirishni faqat ustoz/admin qiladi.' }); return new Response('ok'); }
      const num = Number((rest.match(/\d{1,3}/) ?? [])[0] ?? 0) || 0;
      if (!num) { await api('sendMessage', { chat_id: chatId, text: 'Misol: <code>/ochirish 3</code> — 3-dars o‘chiriladi (faqat shu dars).', parse_mode: 'HTML' }); return new Response('ok'); }
      await deleteLesson(chatId, num, prof);
      return new Response('ok');
    }

    /* «rasm chiz …» / «diagramma tuz …» — tabiiy tildan chizish */
    if (!cmd && text.length > 3) {
      const gen = routeGenerate(text);
      if (gen) {
        if (gen.kind === 'dia') await generateDiagram(chatId, fromId, gen.prompt, msg.message_id);
        else await generateImage(chatId, fromId, gen.prompt, msg.message_id);
        logEvt(chatId, gen.kind === 'dia' ? 'diagram' : 'image', cut(gen.prompt, 60));
        return new Response('ok');
      }
    }

    if (cmd === '/ai' || text.length > 1) {
      await api('sendChatAction', { chat_id: chatId, action: 'typing' });
      const q = cmd === '/ai' ? rest : text;
      const answer = await ai('chat', { telegramId: fromId || chatId, name: msg.from?.first_name, text: q || text });
      await api('sendMessage', {
        chat_id: chatId,
        text: answer ? cut(answer, 3800) : 'Kechirasiz, hozir javob bera olmadim. Birozdan keyin urinib ko‘ring.',
        disable_web_page_preview: true,
        reply_markup: kb(chatId),
      });
      return new Response('ok');
    }

    await api('sendMessage', {
      chat_id: chatId,
      text: 'Savolingizni yozing yoki ilovani ochish uchun tugmani bosing 👇',
      reply_markup: kb(chatId),
    });
  } catch (e) {
    logEvt(chatId, 'error', String(e), false);
  }
  return new Response('ok');
}
