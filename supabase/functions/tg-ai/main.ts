// tg-ai — «Ustoz AI»: yagona AI dvigateli (bot + Mini App).
// Oddiy xabarlar: BEPUL Google AI Studio (Gemini) kaliti.
// /vazifapro, kuchli modellar, rasm/video (Nano Banana, Veo...) — ruxsat yoki balans bilan.
// Kalitlar, karta va avtomatik rejim admin tomonidan bot orqali app_settings da saqlanadi.
import { createClient } from 'npm:@supabase/supabase-js@2';
import {
  catalog, resolveModel, findModel, supportsCapability, generateText, generateImage, generateVideo, toBase64,
  DEFAULT_FREE, DEFAULT_PRO, plain, type ChatMsg, type Keys, type ModelSpec,
} from './models.ts';

export const version = 'v36';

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
const POL_KEY = Deno.env.get('POLLINATIONS_API_KEY') ?? '';
/* ElevenLabs: faqat aniq so'rovda (/ovoz, /tekshir ... ovoz) ishlatiladi.
   Kalit Supabase secret yoki admin /kalit elevenlabs orqali app_settings da. */
const EL_VOICE = (Deno.env.get('ELEVENLABS_VOICE_ID') ?? '').trim();
const EL_MODEL = Deno.env.get('ELEVENLABS_MODEL') ?? 'eleven_v4';
const EL_STT_MODEL = Deno.env.get('ELEVENLABS_STT_MODEL') ?? 'scribe_v1';
const EL_BASE = (Deno.env.get('ELEVENLABS_BASE_URL') ?? 'https://api.elevenlabs.io/v1').replace(/\/$/, '');
const APP_URL = Deno.env.get('WEBAPP_URL') ?? 'https://samandarbek109-ship-it.github.io/medic_quiz/';
const AI_SYSTEM = Deno.env.get('AI_SYSTEM') ??
  'Sen — «Arab tili» o‘quv platformasining mehribon ustozisan (isming — Ustoz AI). ' +
  'Har doim o‘zbek tilida (lotin yozuvida) javob ber. Javob qisqa va tartibli: 3-6 qator, ro‘yxat uchun «•». ' +
  'Markdown (** , ##, backtick) ISHLATMA. Arab tili: alifbo, tajvid, Madina kitobi, sarf, nahv, lug‘at — misol bilan. ' +
  'Ilova bo‘limlari: Darslar, Testlar, Jonli dars, So‘z o‘yinlari, Chat, Natijalar, Moliya. ' +
  'Bilmagan narsani to‘qima — «ustozga so‘rang» de. 1200 belgidan oshmasin. ' +
  'OVOZ: ovozli xabarlarni eshitasan, lekin ovozli javob Faqat foydalanuvchi /ovoz buyrug‘ini bersa yuboriladi — hech qachon avtomatik ovoz yubormaysan. ' +
  'Hech qachon «men ovozli xabar yubora olmayman», «faqat matnli yordamchiman», «ovozingizni eshitmayman» DEMA — ovoz bilan murojaat qilinganda ham oddiy matnli javob ber. ' +
  'MUHIM: e’lon/test/xabar kabi amallarni o‘zing bajarding deb yozma («yuborildi», «qilindi», «bajarildi» DEMA) — faqat tizim qaytargan natijani ayt. ' +
  'O‘quvchi dars yoki material so‘rasa — «guruhlarga tashlayman», «hammaga yuboraman», «e‘lon qilaman» DEMA. ' +
  'Darslarni ilovaning «Darslar» bo‘limida ochishlarini, yoki botda <code>/dars 3</code> deb yozishlarini ayt. ' +
  'JONLI MULOQOT: odamzod bilan gaplashgandek yoz — «Salom», «Zo‘r savol», «Yaxshi», «Tushundim». ' +
  'QAT’IY: diniy ibora, duo-tabrik, «assalomu alaykum», «barakalla», «inshaalloh», «mashalla», «alhamdulillah», ' +
  '«haj» yoki «masjid» kabi diniy mavzularga kiradigan so‘zlar ISHLATILMAYDI — faqat dunyoviy til o‘rgatish. ' +
  'Guruh a’zosi savol bersa — sen o‘sha guruhdagi ustoz yordamchisisan, jonli va qisqa javob ber.';
const STAFF = ['admin', 'teacher'];
/** ustoz yordamchisi (profiles.assistant_of) ham ustoz huquqida */
const isStaff = (p: any) => !!p && (STAFF.includes(p.role) || !!p.assistant_of);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

/* ---------------- Telegram initData tekshiruvi ---------------- */
async function sign(key: Uint8Array, data: string) {
  const k = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(data)));
}
const hex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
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
  const build = (skip: boolean) => [...params.entries()]
    .filter(([k]) => k !== 'hash' && !(skip && k === 'signature'))
    .sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => `${k}=${v}`).join('\n');
  for (const skip of [false, true]) if (hex(await sign(secret, build(skip))) === hash) return tg;
  throw new HttpError(401, 'initData imzosi noto`g`ri');
}

/* ---------------- Sozlamalar (app_settings) va hamyon ---------------- */
type Settings = {
  keys: Keys;
  card: { text?: string; photoFileId?: string };
  auto: { enabled: boolean };
  defaultModel: string;
  proModel: string;
  customModels: ModelSpec[];
};
const DEFAULTS: Settings = {
  keys: {}, card: {}, auto: { enabled: false },
  defaultModel: DEFAULT_FREE, proModel: DEFAULT_PRO, customModels: [],
};
async function getSetting<T = any>(key: string, fallback: T): Promise<T> {
  try {
    const { data } = await sb.from('app_settings').select('value').eq('key', key).maybeSingle();
    return (data?.value ?? fallback) as T;
  } catch { return fallback; }
}
async function setSetting(key: string, value: unknown) {
  const { error } = await sb.from('app_settings').upsert({ key, value, updated_at: new Date().toISOString() });
  if (error) throw new HttpError(500, `Sozlama saqlanmadi: ${error.message}`);
}
async function settings(): Promise<Settings> {
  const [keys, card, auto, def, pro, custom] = await Promise.all([
    getSetting<Keys>('ai_keys', {}),
    getSetting<Settings['card']>('ai_card', {}),
    getSetting<Settings['auto']>('ai_auto', { enabled: false }),
    getSetting<string>('ai_default_model', DEFAULT_FREE),
    getSetting<string>('ai_pro_model', DEFAULT_PRO),
    getSetting<ModelSpec[]>('ai_models_custom', []),
  ]);
  return {
    keys: { ...(keys ?? {}) },
    card: card ?? {},
    auto: { enabled: !!auto?.enabled },
    defaultModel: String(def || DEFAULT_FREE),
    proModel: String(pro || DEFAULT_PRO),
    customModels: Array.isArray(custom) ? custom : [],
  };
}
/** kalitlar: admin /kalit bilan yozilgan bo'lsa — ustun, aks holda Supabase secret */
function effectiveKeys(s: Settings): Keys {
  const k = s.keys ?? {};
  return {
    ...k,
    google: k.google || k.gemini || k.ai_studio || k.aistudio || Deno.env.get('AI_API_KEY') || Deno.env.get('GEMINI_API_KEY') || '',
    elevenlabs: k.elevenlabs || Deno.env.get('ELEVENLABS_API_KEY') || '',
    openai: k.openai || Deno.env.get('OPENAI_API_KEY') || '',
    anthropic: k.anthropic || k.claude || Deno.env.get('ANTHROPIC_API_KEY') || '',
    openrouter: k.openrouter || Deno.env.get('OPENROUTER_API_KEY') || '',
    groq: k.groq || Deno.env.get('GROQ_API_KEY') || '',
    replicate: k.replicate || Deno.env.get('REPLICATE_API_TOKEN') || '',
    pollinations: k.pollinations || POL_KEY || '',
  };
}
async function wallet(telegramId: number): Promise<{ balance_uzs: number; is_allowed: boolean; total_spent_uzs: number }> {
  const { data } = await sb.from('ai_wallets').select('balance_uzs,is_allowed,total_spent_uzs')
    .eq('telegram_id', telegramId).maybeSingle();
  return {
    balance_uzs: Number(data?.balance_uzs ?? 0),
    is_allowed: !!data?.is_allowed,
    total_spent_uzs: Number(data?.total_spent_uzs ?? 0),
  };
}
async function usageLog(telegramId: number, spec: Pick<ModelSpec, 'id' | 'tier'>, kind: string, cost: number, ok: boolean, detail = '') {
  await sb.from('ai_usage').insert({
    telegram_id: telegramId, model: spec.id, tier: spec.tier, kind,
    cost_uzs: cost, ok, detail: String(detail).slice(0, 300),
  }).then(() => {}, () => {});
}
/**
 * Kuchli model: admin itself, yoki admin ochib qo'ygan (`is_allowed`) +
 * balans yetarli bo'lishi shart. Admin to'lovni tasdiqlasa ham ruxsati ochiladi.
 * Free modellar uchun hamyon talab qilinmaydi.
 */
async function checkAccess(telegramId: number, spec: ModelSpec, s: Settings, prof: any) {
  if (spec.tier === 'free') return { ok: true as const, charge: 0, freePass: true };
  if (String(prof?.role ?? '') === 'admin') return { ok: true as const, charge: 0, freePass: true };
  const w = await wallet(telegramId);
  if (!w.is_allowed) {
    throw new HttpError(402,
      `🔒 «${spec.label}» kuchli model uchun admin ruxsati kerak.\n` +
      'Avval /tolov <summa> yozing va karta chekingizni yuboring. Admin chekni tasdiqlagach foydalanish ochiladi.');
  }
  if (w.balance_uzs < spec.price) {
    const card = s.card?.text ? `\n💳 Karta: ${s.card.text}` : '';
    throw new HttpError(402,
      `🔒 «${spec.label}» uchun balansingiz ${fmtUzs(w.balance_uzs)} so‘m, ` +
      `${fmtUzs(spec.price)} so‘m kerak.${card}\n` +
      'Balansni to‘ldirish: /tolov <summa>, so‘ng cheque rasmini /tolov izohi bilan yuboring.');
  }
  return { ok: true as const, charge: spec.price, freePass: false };
}
async function charge(telegramId: number, cost: number, requestKey: string, spec: ModelSpec, kind: string) {
  if (cost <= 0) return;
  const rounded = Math.round(cost);
  const { error } = await sb.rpc('ai_charge_wallet', {
    p_telegram_id: telegramId,
    p_cost: rounded,
    p_request_key: requestKey,
    p_model: spec.id,
    p_kind: kind,
  });
  if (error) {
    const message = String(error.message ?? '');
    if (/insufficient|balance/i.test(message)) throw new HttpError(402, 'Balans yetarli emas — /tolov bilan to‘ldiring.');
    throw new HttpError(500, `Balans saqlanmadi: ${message || 'RPC xatosi'}`);
  }
}
async function refund(telegramId: number, cost: number, requestKey: string) {
  if (cost <= 0) return;
  const { error } = await sb.rpc('ai_refund_wallet', {
    p_telegram_id: telegramId,
    p_cost: Math.round(cost),
    p_request_key: requestKey,
  });
  if (error) {
    // Original provider xatoni yashirmaymiz; refund xatosi auditga yoziladi.
    await usageLog(telegramId, { id: 'wallet-refund', tier: 'pro' }, 'chat', 0, false, `refund: ${error.message}`);
  }
}
/**
 * Pullik model uchun balans atomik şekilde rezerv qilinadi. Provider/xato
 * sodir bo'lsa reservation qaytariladi; ikki parallel so'rov balansni
 * salbiy qilolmaydi. Freel/admin chaqiruvlarda wallet talab qilinmaydi.
 */
async function paidCall<T>(
  telegramId: number,
  spec: ModelSpec,
  kind: string,
  cost: number,
  fn: () => Promise<T>,
): Promise<T> {
  let reserved = false;
  const requestKey = crypto.randomUUID();
  try {
    if (cost > 0) {
      await charge(telegramId, cost, requestKey, spec, kind);
      reserved = true;
    }
    const result = await fn();
    await usageLog(telegramId, spec, kind, cost, true);
    return result;
  } catch (e) {
    if (reserved) await refund(telegramId, cost, requestKey);
    await usageLog(telegramId, spec, kind, 0, false, String((e as Error)?.message ?? e));
    throw e;
  }
}
const fmtUzs = (n: number) => Number(n || 0).toLocaleString('uz-UZ').replace(/,/g, ' ');
async function requireAdmin(telegramId: number) {
  const p = await meProfile(telegramId);
  if (String(p?.role ?? '') !== 'admin') throw new HttpError(403, '⛔ Bu amal faqat platforma egasi (admin) uchun.');
  return p;
}

/* ---------------- AI provayder ---------------- */
type Msg = { role: 'system' | 'user' | 'assistant'; content: string };
async function history(telegramId: number, limit = 16): Promise<Msg[]> {
  const { data } = await sb.from('ai_messages').select('role,content').eq('telegram_id', telegramId)
    .order('created_at', { ascending: false }).limit(limit);
  return (data ?? []).reverse().map((m: any) => ({ role: m.role, content: m.content }));
}
async function save(telegramId: number, role: Msg['role'], content: string, name?: string) {
  await sb.from('ai_messages').insert({ telegram_id: telegramId, role, content, name: name ?? null });
}
/** Bepul model tanlaymiz; vision so'rovida matn-only zaxira ishlatilmaydi. */
function pickFree(s: Settings, cap: 'chat' | 'vision' = 'chat'): ModelSpec {
  const googleKey = !!effectiveKeys(s).google;
  const usable = (m: ModelSpec | null): m is ModelSpec => !!m
    && m.tier === 'free'
    && supportsCapability(m, cap)
    && (m.provider !== 'google' || googleKey);
  let m = findModel(s.defaultModel, s.customModels);
  if (!usable(m)) m = findModel(DEFAULT_FREE, s.customModels);
  if (!usable(m)) m = catalog(s.customModels).find((candidate) => usable(candidate)) ?? null;
  if (usable(m)) return m;
  if (cap === 'chat') {
    const fallback = findModel('pollinations', s.customModels);
    if (usable(fallback)) return fallback;
  }
  throw new Error(cap === 'vision'
    ? 'Rasmni tahlil qilish uchun Google AI Studio kaliti sozlanmagan.'
    : 'Bepul matn modeli sozlanmagan.');
}
function requiredModel(input: unknown, s: Settings): ModelSpec {
  const m = findModel(String(input ?? ''), s.customModels);
  if (!m) throw new HttpError(400, `Model topilmadi: ${String(input ?? '')}. /modellar ro‘yxatidan tanlang.`);
  return m;
}
/** ichki yordamchi chaqiruvlar (diagramma, plan): doim bepul model */
async function aiRaw(messages: Msg[], maxTokens = 900, temp = 0.5): Promise<string> {
  const s = await settings();
  return await generateText(pickFree(s), effectiveKeys(s), messages, { maxTokens, temp });
}
async function askAI(messages: Msg[]): Promise<string> {
  const s = await settings();
  return plain(await generateText(pickFree(s), effectiveKeys(s),
    [{ role: 'system', content: AI_SYSTEM }, ...messages], { maxTokens: 900, temp: 0.6 }));
}

/* ---------------- ElevenLabs ovoz (TTS) va transkripsiya (STT) ---------------- */
function cleanSpeech(text: string): string {
  return plain(String(text ?? ''))
    .replace(/<[^>]+>/g, ' ')
    .replace(/[*_`#]/g, '')
    .replace(/\n{2,}/g, '\n')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/** Ovoz ID: secret berilsa — o'sha; aks holda hisobdagi birinchi mavjud ovoz. */
let cachedVoice = '';
async function resolveVoice(key: string, requested?: string): Promise<string> {
  const fixed = String(requested ?? EL_VOICE).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80);
  if (fixed) return fixed;
  if (cachedVoice) return cachedVoice;
  try {
    const r = await fetch(`${EL_BASE}/voices`, {
      headers: { 'xi-api-key': key },
      signal: AbortSignal.timeout(10000),
    });
    if (r.ok) {
      const j: any = await r.json().catch(() => null);
      const id = (j?.voices ?? []).find((v: any) => v?.voice_id)?.voice_id;
      if (id) { cachedVoice = String(id); return cachedVoice; }
    }
  } catch { /* voices_read ruxsati bo'lmasa — zaxira ID lar sinab ko'riladi */ }
  return '';
}

/** Faqat ElevenLabs (bepul tarif) orqali ovoz — faqat aniq so'rovda chaqiriladi */
async function elevenTts(text: string, voiceId?: string): Promise<Record<string, unknown>> {
  const spoken = cleanSpeech(text).slice(0, 2400);
  if (!spoken) throw new HttpError(400, 'O‘qish uchun matn yo‘q');
  const key = effectiveKeys(await settings()).elevenlabs;
  if (!key) {
    throw new HttpError(503, 'ElevenLabs kaliti sozlanmagan: admin /kalit elevenlabs <API_KALIT> yuborsin.');
  }
  const lang = (Deno.env.get('ELEVENLABS_LANGUAGE') ?? '').trim();
  const voice = await resolveVoice(key, voiceId);
  const fallbacks = [
    '6WwXjDDEMyNmFG95zycZ', // Eldrin (Infinity)
    'OZ0L6eISlOejga3XjDFt', // Talia (Infinity)
    'pNInz6obpgDQGcFmaJgB', // Adam
    'JBFqnCBsd6RMkjVDRZzb', // George
  ];
  const candidates = [...new Set([voice, ...fallbacks].filter(Boolean))];
  let lastErr = 'ElevenLabs javob bermadi';
  for (const v of candidates) {
    const res = await fetch(`${EL_BASE}/text-to-speech/${v}`, {
      method: 'POST',
      headers: { 'xi-api-key': key, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
      body: JSON.stringify({
        text: spoken, model_id: EL_MODEL,
        ...(lang ? { language_code: lang } : {}),
        output_format: 'mp3_44100_128',
      }),
      signal: AbortSignal.timeout(45000),
    }).catch(() => null);
    if (!res) { lastErr = 'ElevenLabs bilan aloqa uzildi'; continue; }
    if (!res.ok) {
      const err: any = await res.json().catch(() => null);
      lastErr = `${res.status}: ${err?.detail?.message ?? err?.message ?? `ElevenLabs xatosi (${res.status})`}`;
      if (res.status === 404 || res.status === 402 || /voice_not_found|voice.*not.*exist|unknown.*voice|payment|plan/i.test(lastErr)) continue;
      break;
    }
    const buf = new Uint8Array(await res.arrayBuffer());
    if (!buf.length || buf.length > 8_000_000) { lastErr = 'Ovoz fayli noto‘g‘ri yoki juda katta'; continue; }
    cachedVoice = v;
    return { audioBase64: toBase64(buf), contentType: 'audio/mpeg', voiceId: v, model: EL_MODEL };
  }
  sb.from('bot_events').insert({
    chat_id: 999999999999, kind: 'ai_voice_error',
    detail: `tts: ${lastErr}`.slice(0, 280), ok: false,
  }).then(() => {}, () => {});
  throw new HttpError(502, lastErr);
}

/** Scribe orqali ovozni matnga */
async function elevenStt(audioBase64: string, mime: string): Promise<string> {
  const key = effectiveKeys(await settings()).elevenlabs;
  if (!key) throw new HttpError(503, 'ElevenLabs kaliti sozlanmagan — /kalit elevenlabs <API_KALIT>');
  const data = String(audioBase64 ?? '').replace(/^data:[^,]+,/, '');
  if (!data) throw new HttpError(400, 'audioBase64 kerak');
  if (data.length > 9_000_000) throw new HttpError(400, 'Ovoz juda katta');
  const cleanMime = String(mime ?? 'audio/webm').split(';')[0] || 'audio/webm';
  const ext = /ogg|oga/.test(cleanMime) ? 'ogg' : /mp3|mpeg/.test(cleanMime) ? 'mp3' : /mp4|m4a/.test(cleanMime) ? 'm4a' : /wav/.test(cleanMime) ? 'wav' : 'webm';
  const bin = atob(data);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const fd = new FormData();
  fd.append('model_id', EL_STT_MODEL);
  fd.append('file', new Blob([bytes], { type: cleanMime }), `audio.${ext}`);
  const res = await fetch(`${EL_BASE}/speech-to-text`, {
    method: 'POST',
    headers: { 'xi-api-key': key },
    body: fd,
  });
  if (!res.ok) {
    const err: any = await res.json().catch(() => null);
    throw new HttpError(res.status, err?.detail?.message ?? `ElevenLabs STT xatosi (${res.status})`);
  }
  const out: any = await res.json().catch(() => null);
  return String(out?.text ?? '').trim();
}
/* ---------------- KO'RISH (rasm / diagramma) ---------------- */
const VISION_SYSTEM =
  'Sen — «Ustoz AI»: arab tili va tibbiyot fanlaridan mehribon ustozsan. ' +
  'Foydalanuvchi rasm yubordi. Rasmda nima borligini qisqa ayt, ' +
  'agar rasmda matn, misol, mashq yoki jadval bo‘lsa — uni o‘qib, tushuntir va kerak bo‘lsa yechib ber. ' +
  'Har doim o‘zbek tilida (lotin yozuvida) yoz. Markdown (** , ##, backtick) ISHLATMA. ' +
  'Javob 3-8 qator, tartibli va aniq bo‘lsin. 1200 belgidan oshmasin.';

/* ---------------- DIAGRAMMA (rasm) spetsifikatsiyasi ----------------
   Matn so'rovdan rasm uchun tuzilma (slide/mindmap/table/bars/flow/note)
   qaytaramiz. Bot buni o'zining PNG chizuvchisi bilan rasmga aylantiradi. */
const DIAGRAM_SYSTEM = [
  'Sen diagramma dizaynerisan. O‘quv matnidan rasm (diagramma) uchun FAQAT JSON qaytarasan.',
  'Izoh yozma, kod belgisi (```) ishlatma. Bitta JSON obyekt.',
  'Turlar:',
  '{"type":"slide","title":"<sarlavha>","bullets":["<band>","<band>"],"footer":"<kichik yozuv>"} — mavzuni tushuntirish (3-5 band)',
  '{"type":"mindmap","center":"<markaz>","branches":["<shox>","<shox>"]} — fikr xaritasi (2-5 shox)',
  '{"type":"table","title":"<sarlavha>","head":["<ustun>"],"rows":[["<katak>","<katak>"]]} — jadval (2-4 ustun)',
  '{"type":"bars","title":"<sarlavha>","labels":["<nom>"],"values":[1,2,3]} — ustunli grafik (sonlar)',
  '{"type":"flow","title":"<sarlavha>","steps":["<qadam>","<qadam>"]} — ketma-ket qadamlar',
  '{"type":"note","label":"<yorliq>","text":"<matn>"} — bitta muhim eslatma',
  'Qoidalar: matn faqat lotin o‘zbek yozuvida, QISQA (har band <= 34 belgi). Diniy mazmun YOZMA.',
  'Rasmlar 8x8 shrift bilan chiziladi — faqat ASCII (a-z, 0-9, tinish) ishlat: "o‘" -> "o", "g‘" -> "g".',
].join('\n');

async function diagramSpec(body: any) {
  const text = String(body.text ?? '').trim().slice(0, 600);
  const kind = String(body.kind ?? '').trim();
  if (!text) throw new HttpError(400, 'text kerak');
  const hint = kind ? `Tur: ${kind}. ` : '';
  const out = await aiRaw([{ role: 'system', content: DIAGRAM_SYSTEM }, { role: 'user', content: hint + text }], 700, 0.3);
  const m = out.match(/\{[\s\S]*\}/);
  if (!m) throw new HttpError(502, 'Diagramma tuzilmasi chiqmadi');
  try {
    return { spec: JSON.parse(m[0]) };
  } catch {
    throw new HttpError(502, 'Diagramma JSON xato');
  }
}

/** vision action — botdan yoki ilovadan */
async function vision(body: any, telegramId: number, name?: string) {
  const imageB64 = String(body.imageBase64 ?? '').replace(/^data:[^,]+,/, '').trim();
  const mime = String(body.mime ?? 'image/jpeg').split(';')[0] || 'image/jpeg';
  const text = String(body.text ?? body.caption ?? '').trim().slice(0, 800);
  if (!imageB64) throw new HttpError(400, 'imageBase64 kerak');
  if (imageB64.length > 9_000_000) throw new HttpError(400, 'Rasm juda katta (5MB dan oshmasin)');
  const s = await settings();
  const spec = body.model ? requiredModel(body.model, s)
    : (Deno.env.get('VISION_MODEL') ? requiredModel(Deno.env.get('VISION_MODEL')!, s) : pickFree(s, 'vision'));
  const prof = await meProfile(telegramId);
  const access = await checkAccess(telegramId, spec, s, prof);
  await save(telegramId, 'user', text ? `[rasm] ${text}` : '[rasm]', name);
  let answer = '';
  try {
    answer = await paidCall(telegramId, spec, 'vision', access.charge, async () => {
      const raw = await generateText(spec, effectiveKeys(s), [
        { role: 'system', content: VISION_SYSTEM },
        { role: 'user', content: text || 'Rasmda nima bor? Qisqa tushuntir.' },
      ], { maxTokens: 1000, temp: 0.4, image: { b64: imageB64, mime } });
      const cleaned = plain(raw);
      if (!cleaned) throw new Error('Rasm tahlil qilindi, lekin javob bo‘sh');
      return cleaned;
    });
  } catch (e) {
    // Balans yetmaganda 402 xatosi qaytadi; provider xatoni esa
    // qisqa ogohlantirish bilan ko'rsatamiz.
    if (e instanceof HttpError) throw e;
    answer = `⚠️ Rasmni ko‘rishda muammo: ${(e as Error).message}`;
  }
  if (!answer) answer = 'Rasm tahlil qilinmadi — boshqa rasm bilan urinib ko‘ring.';
  await save(telegramId, 'assistant', answer);
  return { answer: answer.slice(0, 3800), model: spec.id, tier: spec.tier, cost_uzs: access.charge };
}

function uzAgo(iso?: string | null): string {
  if (!iso) return 'hali kirmagan';
  const diff = Date.now() - new Date(iso).getTime();
  const min = Math.floor(diff / 60000);
  if (min < 3) return 'hozir onlayn';
  if (min < 60) return `${min} daqiqa oldin`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} soat oldin`;
  const d = Math.floor(h / 24);
  if (d === 1) return 'kecha';
  if (d < 30) return `${d} kun oldin`;
  return new Date(iso).toLocaleDateString('uz-UZ');
}

/* ---------------- amallar (ustoz/admin) ---------------- */
async function tgSend(chatId: number, text: string) {
  if (!BOT_TOKEN || !chatId) return false;
  const r = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId, text: text.slice(0, 3800), disable_web_page_preview: true,
      reply_markup: { inline_keyboard: [[{ text: '📖 Ilovani ochish', web_app: { url: APP_URL } }]] },
    }),
  }).catch(() => null);
  const j: any = await r?.json().catch(() => null);
  return !!j?.ok;
}
async function meProfile(telegramId: number) {
  const { data } = await sb.from('profiles')
    .select('id,role,first_name,last_name,username,assistant_of').eq('telegram_id', telegramId).maybeSingle();
  return data;
}
type Student = { telegram_id: number; first_name?: string; last_name?: string; last_seen_at?: string | null };
async function groupByName(name?: string) {
  const q = String(name ?? '').trim();
  if (!q) return null;
  const { data } = await sb.from('groups').select('id,name,teacher_id').ilike('name', `%${q}%`).limit(1);
  return (data ?? [])[0] ?? null;
}
async function studentsInGroup(groupId: string): Promise<Student[]> {
  const { data } = await sb.from('group_members')
    .select('profiles(telegram_id,first_name,last_name,last_seen_at)').eq('group_id', groupId).limit(500);
  return (data ?? []).map((m: any) => m.profiles).filter((p: any) => p?.telegram_id);
}
/** admin — hamma o'quvchi, ustoz — o'z guruhlari (guruh nomi berilsa — o'sha guruh) */
async function studentsOf(me: any, groupName?: string): Promise<Student[]> {
  const g = await groupByName(groupName);
  if (g) return await studentsInGroup(g.id);
  if (me?.role === 'admin') {
    const { data } = await sb.from('profiles')
      .select('telegram_id,first_name,last_name,last_seen_at').eq('role', 'student').limit(2000);
    return (data ?? []).filter((p: any) => p.telegram_id);
  }
  const { data: gs } = await sb.from('groups').select('id').eq('teacher_id', me?.assistant_of ?? me?.id ?? '');
  const ids = (gs ?? []).map((x: any) => x.id);
  if (!ids.length) return [];
  const { data: gm } = await sb.from('group_members')
    .select('profiles(telegram_id,first_name,last_name,last_seen_at)').in('group_id', ids).limit(1000);
  return (gm ?? []).map((m: any) => m.profiles).filter((p: any) => p?.telegram_id);
}
async function broadcast(me: any, text: string, groupName?: string) {
  if (!String(text ?? '').trim()) return '⚠️ E’lon matni bo‘sh. Format: /elon Matn';
  if (String(groupName ?? '').trim() && !(await groupByName(groupName))) {
    return `⚠️ «${groupName}» guruhi topilmadi — e’lon yuborilmadi. Guruh nomini tekshiring.`;
  }
  const list = await studentsOf(me, groupName);
  if (!list.length) return '⚠️ O‘quvchilar topilmadi (guruhga biriktirilgan bo‘lishi kerak).';
  let ok = 0;
  const failed: string[] = [];
  for (const st of list) {
    const sent = await tgSend(Number(st.telegram_id), `📣 E’LON\n\n${text}`);
    if (sent) ok++;
    else failed.push(st.first_name ?? 'o‘quvchi');
  }
  const g = await groupByName(groupName);
  if (!ok) {
    return `⚠️ Hech kimga yuborilmadi (${list.length} o‘quvchi).\n` +
      'Sabab: botni bloklagan yoki chat topilmadi. O‘quvchilar @Medic_edupoint_bot ni qayta ochsin.';
  }
  return `✅ E’lon yuborildi: ${ok}/${list.length} o‘quvchi${g ? ` («${g.name}»)` : ''}.` +
    (failed.length ? `\n❗️ Yetib bormadi: ${failed.slice(0, 8).join(', ')}${failed.length > 8 ? ' …' : ''}` : '');
}
async function direct(me: any, who: string, text: string) {
  const q = String(who ?? '').replace(/^@/, '').trim();
  if (!q) return '⚠️ Kimga yuborishni yozing: /xabar @username: matn';
  if (!String(text ?? '').trim()) return '⚠️ Xabar matni bo‘sh.';
  const { data: list } = await sb.from('profiles')
    .select('telegram_id,first_name,last_name,username')
    .or(`username.ilike.${q},first_name.ilike.%${q}%,last_name.ilike.%${q}%`).limit(5);
  const target = (list ?? []).find((p: any) => p.telegram_id);
  if (!target) return `⚠️ «${q}» topilmadi. @username yoki ismni aniqroq yozing.`;
  const name = target.first_name ?? q;
  const ok = await tgSend(Number(target.telegram_id), `💬 USTOZDAN XABAR\n\n${text}`);
  return ok ? `✅ Xabar ${name} ga yuborildi.` : `⚠️ Yuborilmadi — ${name} botni bloklagan bo‘lishi mumkin.`;
}
async function makePoll(me: any, question: string, options: string[], groupName?: string) {
  const opts = (options ?? []).map((o) => String(o).trim()).filter(Boolean);
  if (!question || opts.length < 2) return '⚠️ Format: /sorovnoma Savol | variant1 | variant2';
  let groupIds: string[] = [];
  const g = await groupByName(groupName);
  if (String(groupName ?? '').trim() && !g) {
    return `⚠️ «${groupName}» guruhi topilmadi — so‘rovnoma yaratilmadi.`;
  }
  if (g) groupIds = [g.id];
  else if (me?.role === 'admin') {
    const { data } = await sb.from('groups').select('id');
    groupIds = (data ?? []).map((x: any) => x.id);
  } else {
    const { data } = await sb.from('groups').select('id').eq('teacher_id', me?.assistant_of ?? me?.id ?? '');
    groupIds = (data ?? []).map((x: any) => x.id);
  }
  if (!groupIds.length) return '⚠️ Guruh topilmadi — avval guruh yarating.';
  const { error } = await sb.from('polls').insert(groupIds.map((gid) => ({
    group_id: gid, question, options: opts, created_by: me?.id ?? null,
  })));
  if (error) return `⚠️ So‘rovnoma yaratilmadi: ${error.message}`;
  return `📊 So‘rovnoma qo‘shildi (${groupIds.length} guruh). O‘quvchilar chatdagi kartada ovoz beradi.`;
}
async function studentsReport(me: any, groupName?: string) {
  const list = await studentsOf(me, groupName);
  if (!list.length) return '⚠️ O‘quvchilar topilmadi.';
  const sorted = [...list].sort((a, b) => (b.last_seen_at ?? '').localeCompare(a.last_seen_at ?? ''));
  const lines = sorted.slice(0, 30).map((s, i) =>
    `${i + 1}. ${[s.first_name, s.last_name].filter(Boolean).join(' ') || 'O‘quvchi'} — ${uzAgo(s.last_seen_at)}`);
  const online = list.filter((s) => s.last_seen_at && Date.now() - new Date(s.last_seen_at).getTime() < 5 * 60000).length;
  return `👥 O‘QUVCHILAR: ${list.length} (onlayn: ${online})\n\n${lines.join('\n')}` +
    (list.length > 30 ? `\n… yana ${list.length - 30} ta` : '');
}
function fixUrl(u?: string) {
  const s = String(u ?? '').trim();
  if (!s) return '';
  return /^https?:\/\//i.test(s) ? s : `https://${s}`;
}
async function newLive(me: any, p: Plan) {
  const url = fixUrl(p.url);
  if (!url) return '⚠️ Jonli dars uchun havola kerak (masalan meet.google.com/xxx).';
  const provider = (p.provider ?? (/zoom/i.test(url) ? 'zoom' : /meet\.google/i.test(url) ? 'meet' : 'jitsi')).toLowerCase();
  let starts = p.starts_at ? new Date(p.starts_at) : new Date(Date.now() + 3600000);
  if (Number.isNaN(starts.getTime())) starts = new Date(Date.now() + 3600000);
  if (!/T.*[Zz]|[+-]\d\d:?\d\d$/.test(String(p.starts_at ?? ''))) {
    // vaqt mintaqasi yozilmagan — Toshkent (UTC+5) deb qabul qilamiz
    starts = new Date(`${String(p.starts_at ?? '').replace(' ', 'T')}:00+05:00`);
    if (Number.isNaN(starts.getTime())) starts = new Date(Date.now() + 3600000);
  }
  const g = await groupByName(p.group);
  let groupId = g?.id ?? null;
  if (!groupId && me?.role === 'teacher') {
    const { data } = await sb.from('groups').select('id').eq('teacher_id', me?.assistant_of ?? me.id).limit(1);
    groupId = (data ?? [])[0]?.id ?? null;
  }
  const title = String(p.title ?? 'Jonli dars').slice(0, 120);
  const { error } = await sb.from('live_sessions').insert({
    group_id: groupId, title, provider, room_url: url, starts_at: starts.toISOString(),
    duration_min: 60, is_live: false,
  });
  if (error) return `⚠️ Dars qo‘shilmadi: ${error.message}`;
  const when = starts.toLocaleString('uz-UZ', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  return `✅ Jonli dars rejalashtirildi: «${title}» — ${when} (${provider})\n🔗 ${url}\n\nO‘quvchilar «Jonli» bo‘limida ko‘radi.`;
}
async function snapshot(telegramId: number): Promise<{ text: string; stats: string } | null> {
  const me = await meProfile(telegramId);
  if (!isStaff(me)) return null;
  const dayAgo = new Date(Date.now() - 86400000).toISOString();
  const [studs, groups, lessons, live, pays, polls, active] = await Promise.all([
    sb.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'student'),
    sb.from('groups').select('id', { count: 'exact', head: true }),
    sb.from('lessons').select('id', { count: 'exact', head: true }),
    sb.from('live_sessions').select('title,starts_at,provider,is_live').gte('starts_at', dayAgo).order('starts_at').limit(5),
    sb.from('payments').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
    sb.from('polls').select('question').eq('is_closed', false).limit(5),
    sb.from('profiles').select('id', { count: 'exact', head: true }).gte('last_seen_at', new Date(Date.now() - 15 * 60000).toISOString()),
  ]);
  const liveTxt = (live.data ?? []).length
    ? (live.data ?? []).map((l: any) => `• ${l.title} — ${new Date(l.starts_at).toLocaleString('uz-UZ')} (${l.provider ?? 'jitsi'})`).join('\n')
    : '• rejalashtirilgan dars yo‘q';
  const stats =
    `👥 O‘quvchilar: ${studs.count ?? 0} (onlayn: ${active.count ?? 0})\n` +
    `📚 Guruhlar: ${groups.count ?? 0} · Darslar: ${lessons.count ?? 0}\n` +
    `💳 Tasdiqlanmagan to‘lovlar: ${pays.count ?? 0}\n` +
    `🎥 Jonli darslar:\n${liveTxt}` +
    ((polls.data ?? []).length ? `\n📊 Faol so‘rovnomalar: ${(polls.data ?? []).map((p: any) => p.question).join('; ')}` : '');
  const text =
    'SENING REJIMING: sen platforma EGASINING (admin/ustoz) shaxsiy yordamchisisan. ' +
    'Foydalanuvchi nima qilishni so‘rasa — bajariladi (e’lon, xabar, so‘rovnoma, jonli dars, hisobot). ' +
    'Faqat haqiqiy ma’lumotga tayan.\n\nHOZIRGI HOLAT:\n' + stats;
  return { text, stats };
}

/* ---------------- tabiiy til → amal (plan) ---------------- */
type Plan = {
  action: string; text?: string; who?: string; group?: string; question?: string; options?: string[];
  title?: string; url?: string; provider?: string; starts_at?: string;
};
const PLAN_SYSTEM = [
  'Sen — buyruq tarjimonisan. Foydalanuvchi (ustoz/admin) xabarini o‘qib FAQAT JSON qaytarasan.',
  'Izoh, tushuntirish yoki kod belgisi yozma. Faqat bitta JSON obyekt.',
  'Mumkin bo‘lgan javoblar:',
  '{"action":"stats"} — hisobot/statistika so‘ralsa',
  '{"action":"students","group":"<guruh nomi yoki bo‘sh>"} — o‘quvchilar ro‘yxati/oxirgi faollik so‘ralsa',
  '{"action":"broadcast","text":"<aynan yuboriladigan matn>","group":"<guruh nomi yoki bo‘sh>"} — e’lon, hammaga xabar, ogohlantirish',
  '{"action":"dm","who":"<@username yoki ism>","text":"<matn>"} — bitta o‘quvchiga xabar',
  '{"action":"poll","question":"<savol>","options":["a","b"],"group":"<>"} — so‘rovnoma/ovoz berish',
  '{"action":"live","title":"<dars nomi>","url":"<havola>","provider":"meet|zoom|jitsi","starts_at":"YYYY-MM-DDTHH:mm","group":"<>"} — jonli dars rejalashtirish',
  '{"action":"none"} — bu oddiy savol (arab tili, dastur haqida) — amal kerak emas',
  'Qoidalar: matnni o‘zgartirmang (faqat ortiqcha qo‘shtirnoq/emoji tozalash mumkin).',
  'Kimga aytilishi aniq bo‘lmasa (masalan "hammaga", "o‘quvchilarga") — group bo‘sh, broadcast.',
  'Havola berilmasa live qilmang — {"action":"none"} o‘rniga {"action":"stats"} emas, "none".',
  'Agar foydalanuvchi savol bersa va amal so‘ramasa — {"action":"none"}.',
].join('\n');
async function plan(text: string): Promise<Plan> {
  try {
    const out = await aiRaw([{ role: 'system', content: PLAN_SYSTEM }, { role: 'user', content: text }], 400, 0);
    const m = out.match(/\{[\s\S]*\}/);
    if (!m) return { action: 'none' };
    const p = JSON.parse(m[0]);
    return { ...p, action: String(p?.action ?? 'none') };
  } catch {
    return { action: 'none' };
  }
}
/** model javob bermasa — oddiy naqshlar bo'yicha amalni aniqlash */
function guessPlan(text: string): Plan | null {
  const t = text.toLowerCase();
  const url = text.match(/https?:\/\/[^\s]+|(?:meet\.google\.com|zoom\.us|jitsi)[^\s]*/i)?.[0];
  if (url && /(jonli|dars|meet|zoom|jitsi)/.test(t) && /(qo.?sh|reja|boshl|och|yarat)/.test(t)) {
    const starts = text.match(/(\d{4}-\d{2}-\d{2})[ T](\d{1,2}:\d{2})/)?.[0] ??
      text.match(/(\d{1,2}:\d{2})/)?.[1];
    return { action: 'live', url, title: 'Jonli dars', starts_at: starts };
  }
  if (/(so.?rovnoma|ovoz berish|poll)/.test(t) && /\|/.test(text)) {
    const parts = text.split('|').map((x) => x.trim()).filter(Boolean);
    if (parts.length >= 3) return { action: 'poll', question: parts[0], options: parts.slice(1) };
  }
  if (/(hisobot|statistika|stat\b|holat)/.test(t) && !/yubor/.test(t)) return { action: 'stats' };
  if (/(ro.?yxat|kimlar|faollik|oxirgi (onlayn|faollik)|kim qachon)/.test(t) && !/yubor/.test(t)) {
    return { action: 'students', group: '' };
  }
  const dm = text.match(/(?:^|\s)@?(\w[\w ]{1,40}?)\s*(?:ga|ka|ga:|ka:)\s*(?:xabar|habar|yoz|ayt|ayting)\s*[:\-]?\s*([\s\S]+)$/i);
  if (dm) return { action: 'dm', who: dm[1].trim(), text: dm[2].trim() };
  if (/(hammaga|barcha|o.?quvchilarga|guruhga)/.test(t) && /(yubor|ayt|elon|xabar ber|ogohlantir|eslat)/.test(t)) {
    const body = text
      .replace(/^.*?(?:yubor|ayt|elon qil|xabar ber|ogohlantir|eslat)\s*[:\-]?\s*/i, '')
      .replace(/^(hammaga|barcha o.?quvchilarga|o.?quvchilarga|guruhga)\s*/i, '')
      .trim();
    if (body) return { action: 'broadcast', text: body, group: '' };
  }
  if (/(elon qil|xabar ber)/.test(t)) {
    const body = text.replace(/^.*?(elon qil|xabar ber)\s*[:\-]?\s*/i, '').trim();
    if (body) return { action: 'broadcast', text: body, group: '' };
  }
  return null;
}
async function runPlan(me: any, p: Plan, stats?: string): Promise<string> {
  switch (p.action) {
    case 'stats': return `📊 HISOBOT\n\n${stats ?? 'ma’lumot yo‘q'}`;
    case 'students': return await studentsReport(me, p.group);
    case 'broadcast': return await broadcast(me, String(p.text ?? ''), p.group);
    case 'dm': return await direct(me, String(p.who ?? ''), String(p.text ?? ''));
    case 'poll': return await makePoll(me, String(p.question ?? ''), p.options ?? [], p.group);
    case 'live': return await newLive(me, p);
    default: return '';
  }
}

/* ---------------- asosiy suhbat ---------------- */
async function chat(body: any, telegramId: number, name?: string) {
  const text = String(body.text ?? '').trim();
  if (!text) throw new HttpError(400, 'text kerak');
  if (/^\/(reset|tozala|yangi)$/i.test(text)) {
    await sb.from('ai_messages').delete().eq('telegram_id', telegramId);
    return { answer: '🧹 Suhbat tozalandi. Yangi savolingizni yozing.' };
  }
  const snap = await snapshot(telegramId);
  const prof = await meProfile(telegramId);
  const staff = isStaff(prof);

  if (/^\/(stat|statistika|hisobot)$/i.test(text)) {
    return { answer: snap ? `📊 HISOBOT\n\n${snap.stats}` : 'Bu buyruq ustoz/admin uchun.' };
  }
  if (staff) {
    if (/^\/(o.?quvchilar|students|royxat)$/i.test(text)) return { answer: await studentsReport(prof) };
    const elon = text.match(/^\/(elon|habar|e.?lon)\s*([\s\S]*)$/i);
    if (elon) return { answer: await broadcast(prof, elon[2].trim()) };
    const dm = text.match(/^\/xabar\s+([^:]+):\s*([\s\S]+)$/i);
    if (dm) return { answer: await direct(prof, dm[1], dm[2]) };
    const poll = text.match(/^\/(sorovnoma|so.?rovnoma|poll)\s*([\s\S]+)$/i);
    if (poll) {
      const parts = poll[2].split('|').map((x) => x.trim()).filter(Boolean);
      return { answer: await makePoll(prof, parts[0] ?? '', parts.slice(1)) };
    }
    // tabiiy til: AI rejasi → amal
    let p = await plan(text);
    if (!p.action || p.action === 'none') {
      const g = guessPlan(text);
      if (g) p = g;
    }
    if (p.action && p.action !== 'none') {
      const res = await runPlan(prof, p, snap?.stats);
      if (res) {
        await save(telegramId, 'user', text, name);
        await save(telegramId, 'assistant', res);
        return { answer: res };
      }
    }
    // amal so'ralgan, lekin bajarilmadi — yolg'on «bajarildi» demaymiz
    if (/(yubor|elon|xabar|ogohlantir|eslat|so.?rovnoma|reja|qo.?sh)/i.test(text)) {
      const hint = '⚠️ Bu gapdan aniq amalni ajratolmadim.\n\n' +
        'Shunday yozib ko‘ring:\n• «hammaga ayt: Ertaga dars 20:00 da»\n' +
        '• «Aliga ayt: kechikmang»\n• «so‘rovnoma: Savol | Ha | Yo‘q»\n' +
        '• «jonli dars qo‘sh: meet.google.com/xxx 2026-12-30 20:00»\n\n' +
        'Yoki tayyor buyruq: /elon matn · /xabar @username: matn · /sorovnoma Savol | v1 | v2';
      await save(telegramId, 'user', text, name);
      await save(telegramId, 'assistant', hint);
      return { answer: hint };
    }
  }

  await save(telegramId, 'user', text, name);
  const msgs = await history(telegramId, 16);
  if (snap) msgs.unshift({ role: 'system', content: snap.text });
  let answer = '';
  try { answer = await askAI(msgs); }
  catch (e) { answer = `⚠️ AI javob bera olmadi: ${(e as Error).message}\n\nSavolingiz saqlandi — ustoz ko‘radi.`; }
  if (!answer) answer = 'Kechirasiz, javob shakllanmadi. Savolni boshqacha yozib ko‘ring.';
  await save(telegramId, 'assistant', answer);
  return { answer: answer.slice(0, 3800) };
}
async function summary(body: any, telegramId: number) {
  const { data } = await sb.from('ai_messages').select('role,content,created_at').eq('telegram_id', telegramId)
    .order('created_at', { ascending: false }).limit(40);
  const rows = (data ?? []).reverse();
  if (!rows.length) return { summary: 'Hozircha suhbat yo‘q.' };
  const transcript = rows.map((r: any) => `${r.role === 'user' ? 'O‘quvchi' : 'Ustoz AI'}: ${r.content}`).join('\n');
  const answer = await askAI([{
    role: 'user',
    content: 'Quyidagi suhbatni o‘zbek tilida qisqa xulosa qil: 1) savollar, 2) muhim xulosalar, 3) ustoz nima qilishi kerak. 8 qatordan oshmasin.\n\n' + transcript,
  }]);
  return { summary: answer, count: rows.length };
}

/* ---------------- YAGONA AI CHAQIRUV / VAZIFA TEKSHIRISH / MEDIA ---------------- */
const CHECK_SYSTEM =
  'Sen tajribali, juda aniq va mehribon Arab tili ustozisan. O‘quvchining vazifasini (topshirig‘ini) ' +
  'sinchkovlik bilan tekshirasan. Xatolarni o‘ylab topmaysan: faqat haqiqatan yozilgan narsaga tayanasan. ' +
  'Javobni o‘zbek tilida (lotin yozuvida), odamdek tabiiy, sodda va tushunarli qilib yozasan — ' +
  'rasmiy qolip, Markdown (** , ##, backtick) va diniy iboralar ISHLATMAYSAN. ' +
  'Tuzilma: 1) Umumiy baho (to‘g‘ri bajarilganmi, necha % aniqlik bilan), ' +
  '2) To‘g‘ri qilgan jihatlari, 3) Aniq xatolar va NIMA UCHUN xato ekani (qoida bilan, misol bilan), ' +
  '4) To‘g‘ri namuna / tuzatilgan varianti, 5) Keyingi mashq uchun bitta qisqa maslahat. ' +
  'Agar vazifa matni/rasmi yetarli bo‘lmasa, nima yetishmayotganini aniq so‘ra. 6-14 qator, 1800 belgidan oshmasin.';

async function ask(body: any, telegramId: number, name?: string) {
  const text = String(body.text ?? '').trim().slice(0, 6000);
  const imageB64 = String(body.imageBase64 ?? '').replace(/^data:[^,]+,/, '').trim();
  const mime = String(body.mime ?? 'image/jpeg').split(';')[0] || 'image/jpeg';
  if (!text && !imageB64) throw new HttpError(400, 'Savol yoki rasm yuboring.');
  const s = await settings();
  const spec = body.model
    ? requiredModel(body.model, s)
    : body.pro
      ? requiredModel(s.proModel || DEFAULT_PRO, s)
      : pickFree(s, imageB64 ? 'vision' : 'chat');
  const prof = await meProfile(telegramId);
  const access = await checkAccess(telegramId, spec, s, prof);
  const msgs: ChatMsg[] = body.noHistory ? [] : await history(telegramId, 12);
  if (text || imageB64) msgs.push({ role: 'user', content: text || 'Rasmni tahlil qiling va izohlang.' });
  await save(telegramId, 'user', text || '[rasm]', name);
  const answer = await paidCall(telegramId, spec, imageB64 ? 'vision' : 'chat', access.charge, async () => {
    const raw = await generateText(spec, effectiveKeys(s), msgs, {
      maxTokens: Math.max(100, Math.min(4000, Number(body.maxTokens) || (spec.tier === 'pro' ? 2200 : 1200))),
      temp: body.pro || spec.tier === 'pro' ? 0.35 : 0.6,
      system: body.system ? String(body.system).slice(0, 3000) : AI_SYSTEM,
      image: imageB64 ? { b64: imageB64, mime } : undefined,
    });
    const cleaned = plain(raw);
    if (!cleaned) throw new Error('Model bo‘sh javob qaytardi');
    return cleaned;
  });
  await save(telegramId, 'assistant', answer.slice(0, 3800));
  return { kind: 'text', answer: answer.slice(0, 3800), model: spec.id, tier: spec.tier, cost_uzs: access.charge };
}

async function checkHomework(body: any, telegramId: number, name?: string) {
  const text = String(body.text ?? '').trim().slice(0, 6000);
  const imageB64 = String(body.imageBase64 ?? '').replace(/^data:[^,]+,/, '').trim();
  const mime = String(body.mime ?? 'image/jpeg').split(';')[0] || 'image/jpeg';
  const context = String(body.context ?? '').trim().slice(0, 1200);
  if (!text && !imageB64) throw new HttpError(400, 'Tekshirish uchun vazifa yuboring (matn, rasm yoki ovozli javob).');
  const s = await settings();
  const spec = body.model ? requiredModel(body.model, s) : pickFree(s, imageB64 ? 'vision' : 'chat');
  const prof = await meProfile(telegramId);
  const access = await checkAccess(telegramId, spec, s, prof);
  const prompt =
    (context ? `VAZIFA / DARS KONTEKSTI:\n${context}\n\n` : '') +
    `O‘QUVCHI BAJARGAN ISH:\n${text || '(rasmda ko‘rsatilgan)'}\n\n` +
    'Yuqoridagi ishni qoida bo‘yicha aniq tekshirib, odamdek sodda tushuntirib baho ber.';
  const answer = await paidCall(telegramId, spec, imageB64 ? 'vision' : 'check', access.charge, async () => {
    const raw = await generateText(spec, effectiveKeys(s), [
      { role: 'system', content: CHECK_SYSTEM },
      { role: 'user', content: prompt },
    ], { maxTokens: spec.tier === 'pro' ? 2600 : 1600, temp: 0.2, image: imageB64 ? { b64: imageB64, mime } : undefined });
    const cleaned = plain(raw);
    if (!cleaned) throw new Error('Tekshiruv javobi bo‘sh chiqdi');
    return cleaned;
  });
  await save(telegramId, 'user', `[tekshiruv] ${text.slice(0, 600)}`, name);
  await save(telegramId, 'assistant', answer.slice(0, 3800));
  return { kind: 'text', answer: answer.slice(0, 3800), model: spec.id, tier: spec.tier, cost_uzs: access.charge };
}

async function generateMediaAction(body: any, telegramId: number, cap: 'image' | 'video') {
  const prompt = String(body.text ?? body.prompt ?? '').trim().slice(0, 1800);
  if (!prompt) throw new HttpError(400, cap === 'image' ? 'Qanday rasm chizishini yozing.' : 'Qanday video yaratishini yozing.');
  const s = await settings();
  const fallback = cap === 'image' ? 'nano-banana' : 'veo-3-fast';
  let spec = body.model ? requiredModel(body.model, s) : resolveModel(fallback, s.customModels, fallback);
  if (!body.model && cap === 'image' && spec.provider === 'google' && !effectiveKeys(s).google) {
    const backup = findModel('flux-free', s.customModels);
    if (backup && supportsCapability(backup, cap)) spec = backup;
  }
  if (!supportsCapability(spec, cap)) {
    throw new HttpError(400, `«${spec.label}» ${cap === 'image' ? 'rasm' : 'video'} yaratmaydi. /modellar dan ${cap === 'image' ? 'rasm' : 'video'} modelini tanlang.`);
  }
  const prof = await meProfile(telegramId);
  const access = await checkAccess(telegramId, spec, s, prof);
  const out = await paidCall(telegramId, spec, cap, access.charge, async () => {
    return cap === 'image'
      ? await generateImage(spec, effectiveKeys(s), prompt)
      : await generateVideo(spec, effectiveKeys(s), prompt);
  });
  return { kind: cap, ...out, model: spec.id, tier: spec.tier, cost_uzs: access.charge };
}

/* ---------------- SOZLAMALAR / HAMYON (admin va foydalanuvchi) ---------------- */
async function configGet(telegramId: number) {
  await requireAdmin(telegramId);
  const s = await settings();
  const k = effectiveKeys(s);
  return {
    keys: Object.fromEntries(Object.entries(k).map(([p, v]) => [p, { set: !!v, length: v.length }])),
    defaultModel: s.defaultModel,
    proModel: s.proModel,
    auto: s.auto,
    card: s.card,
    customModels: s.customModels,
  };
}
async function configSet(telegramId: number, patch: any) {
  await requireAdmin(telegramId);
  const p = patch ?? {};
  if (p.keys && typeof p.keys === 'object') {
    const cur: Keys = { ...((await getSetting<Keys>('ai_keys', {})) ?? {}) };
    for (const [prov, val] of Object.entries(p.keys)) {
      const k = String(prov).toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 30);
      if (!k) continue;
      if (!val) delete cur[k];
      else cur[k] = String(val).trim().slice(0, 500);
    }
    await setSetting('ai_keys', cur);
  }
  if (p.auto !== undefined) await setSetting('ai_auto', { enabled: !!p.auto?.enabled });
  if (p.card !== undefined) await setSetting('ai_card', p.card);
  if (p.defaultModel) await setSetting('ai_default_model', String(p.defaultModel));
  if (p.proModel) await setSetting('ai_pro_model', String(p.proModel));
  if (p.customModels !== undefined) await setSetting('ai_models_custom', Array.isArray(p.customModels) ? p.customModels : []);
  return await configGet(telegramId);
}
async function topupApprove(telegramId: number, id: string, amountOverride?: number) {
  await requireAdmin(telegramId);
  if (!id) throw new HttpError(400, 'To‘lov so‘rovining ID si kerak.');
  const { data: row } = await sb.from('ai_topups').select('id,telegram_id,amount_uzs,status').eq('id', id).maybeSingle();
  if (!row) throw new HttpError(404, 'To‘lov so‘rovi topilmadi.');
  if (String((row as any).status) !== 'pending') throw new HttpError(400, 'Bu so‘rov allaqachon ko‘rilgan.');
  const amount = Math.max(0, Math.round(Number(amountOverride ?? (row as any).amount_uzs ?? 0)));
  if (!amount) throw new HttpError(400, 'To‘lov summasi 0 dan katta bo‘lishi kerak.');
  // Status o'zgarishi va balansga pul qo'shilish bir SQL transaction'da.
  const { error } = await sb.rpc('ai_approve_topup', {
    p_id: id,
    p_reviewed_by: telegramId,
    p_amount: amountOverride === undefined || amountOverride === null ? null : amount,
  });
  if (error) throw new HttpError(400, `To‘lov tasdiqlanmadi: ${error.message}`);
  return { ok: true, telegram_id: Number((row as any).telegram_id), credited: amount, is_allowed: true };
}

/** Chek rasmini so'nggi kutilayotgan so'rovga biriktirish (yangi dublikat yaratmaydi). */
async function topupReceipt(telegramId: number, body: any) {
  if (!telegramId) throw new HttpError(400, 'telegramId kerak');
  const amount = Math.max(0, Math.round(Number(body.amount_uzs ?? 0)));
  const receiptUrl = body.receipt_url ? String(body.receipt_url).slice(0, 1000) : null;
  const note = body.note ? String(body.note).slice(0, 500) : null;
  const { data: latest } = await sb.from('ai_topups').select('id,amount_uzs,receipt_url')
    .eq('telegram_id', telegramId).eq('status', 'pending')
    .order('created_at', { ascending: false }).limit(1).maybeSingle();
  if (latest) {
    const patch: Record<string, unknown> = { receipt_url: receiptUrl ?? (latest as any).receipt_url ?? null, note };
    if (amount > 0) patch.amount_uzs = amount;
    const { data: updated, error } = await sb.from('ai_topups').update(patch)
      .eq('id', (latest as any).id).eq('status', 'pending').select('id');
    if (error) throw new HttpError(500, error.message);
    if (!(updated ?? []).length) throw new HttpError(409, 'So‘rov boshqa vaqt tasdiqlandi yoki o‘zgardi.');
    return { ok: true, id: (latest as any).id, status: 'pending' };
  }
  if (!amount) throw new HttpError(400, 'To‘lov summasi kerak; avval /tolov <summa> yozing.');
  const { data, error } = await sb.from('ai_topups').insert({
    telegram_id: telegramId, amount_uzs: amount, receipt_url: receiptUrl, note,
  }).select('id,status').single();
  if (error) throw new HttpError(500, error.message);
  return data;
}
async function topupReject(telegramId: number, id: string) {
  await requireAdmin(telegramId);
  const { data, error } = await sb.from('ai_topups').update({
    status: 'rejected', reviewed_by: telegramId, reviewed_at: new Date().toISOString(),
  }).eq('id', id).eq('status', 'pending').select('id');
  if (error) throw new HttpError(500, error.message);
  if (!(data ?? []).length) throw new HttpError(400, 'Kutilayotgan so‘rov topilmadi.');
  return { ok: true, id };
}

/** asosiy handler — loader shu funksiyani chaqiradi */
export default async function handle(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const body = await req.json().catch(() => ({}));
    const act = String(body.action ?? '');
    const botKey = req.headers.get('x-bot-key') ?? '';
    const initData = body.initData ?? req.headers.get('x-telegram-init-data') ?? '';
    let telegramId = 0;
    let name: string | undefined;
    // Botning ichki test/diagramma chaqiruvlari telegramId siz ham ishlaydi;
    // pullik yoki shaxsiy amallar uchun IDs shart.
    const internalActions = ['ask', 'chat', 'agent', 'ai_chat', 'diagram', 'summary', 'models', 'tts', 'el_stt', 'vision'];
    if (BOT_TOKEN && botKey === BOT_TOKEN) {
      telegramId = Number(body.telegramId ?? 0);
      name = body.name;
      if (!telegramId && !internalActions.includes(act)) throw new HttpError(400, 'telegramId kerak');
    } else if (initData) {
      const tg = await verifyInitData(initData);
      telegramId = Number(tg.id ?? 0);
      name = tg.first_name ?? tg.username ?? undefined;
      if (!telegramId) throw new HttpError(401, 'Telegram foydalanuvchisi aniqlanmadi');
    } else {
      throw new HttpError(403, 'forbidden');
    }
    if (act === 'models') {
      const s = await settings();
      return json({ ok: true, data: { models: catalog(s.customModels), default: s.defaultModel, pro: s.proModel } });
    }
    if (act === 'ask') return json({ ok: true, data: await ask(body, telegramId, name) });
    if (act === 'check') return json({ ok: true, data: await checkHomework(body, telegramId, name) });
    if (act === 'image') return json({ ok: true, data: await generateMediaAction(body, telegramId, 'image') });
    if (act === 'video') return json({ ok: true, data: await generateMediaAction(body, telegramId, 'video') });
    if (act === 'wallet') {
      const s = await settings();
      return json({ ok: true, data: { ...await wallet(telegramId), card: s.card } });
    }
    if (act === 'card_get') {
      const s = await settings();
      return json({ ok: true, data: s.card });
    }
    if (act === 'settings_get') return json({ ok: true, data: await configGet(telegramId) });
    if (act === 'settings_set') return json({ ok: true, data: await configSet(telegramId, body.patch) });
    if (act === 'auto_get') {
      await requireAdmin(telegramId);
      return json({ ok: true, data: (await settings()).auto });
    }
    if (act === 'whitelist_set') {
      await requireAdmin(telegramId);
      const uid = Number(body.target ?? 0);
      if (!uid) throw new HttpError(400, 'telegramId kerak');
      const { error } = await sb.rpc('ai_set_wallet_allowed', {
        p_telegram_id: uid,
        p_allowed: !!body.allowed,
      });
      if (error) throw new HttpError(500, error.message);
      return json({ ok: true, data: { telegram_id: uid, is_allowed: !!body.allowed } });
    }
    if (act === 'balance_set') {
      await requireAdmin(telegramId);
      const uid = Number(body.target ?? 0);
      if (!uid) throw new HttpError(400, 'telegramId kerak');
      const amount = Math.max(0, Math.round(Number(body.amount_uzs ?? 0)));
      const { error } = await sb.rpc('ai_set_wallet_balance', {
        p_telegram_id: uid,
        p_amount: amount,
        p_add: body.mode === 'add',
      });
      if (error) throw new HttpError(500, error.message);
      const next = await wallet(uid);
      return json({ ok: true, data: { telegram_id: uid, balance_uzs: next.balance_uzs } });
    }
    if (act === 'topup_request') {
      const amount = Math.max(0, Math.round(Number(body.amount_uzs ?? 0)));
      if (!amount) throw new HttpError(400, 'To‘lov summasini yozing, masalan /tolov 50000');
      const { data, error } = await sb.from('ai_topups').insert({
        telegram_id: telegramId, amount_uzs: amount,
        receipt_url: body.receipt_url ?? null, note: body.note ? String(body.note).slice(0, 500) : null,
      }).select('id,amount_uzs,status,created_at').single();
      if (error) throw new HttpError(500, error.message);
      return json({ ok: true, data });
    }
    if (act === 'topup_receipt') return json({ ok: true, data: await topupReceipt(telegramId, body) });
    if (act === 'topup_reject') return json({ ok: true, data: await topupReject(telegramId, String(body.id ?? '')) });
    if (act === 'topups_list') {
      await requireAdmin(telegramId);
      const { data } = await sb.from('ai_topups').select('*').eq('status', 'pending')
        .order('created_at', { ascending: false }).limit(50);
      return json({ ok: true, data: data ?? [] });
    }
    if (act === 'topup_approve') return json({ ok: true, data: await topupApprove(telegramId, String(body.id ?? ''), body.amount_uzs) });
    if (act === 'summary') return json({ ok: true, data: await summary(body, telegramId) });
    if (body.action === 'chat' || body.action === 'agent' || body.action === 'ai_chat') {
      if (body.model || body.pro) return json({ ok: true, data: await ask(body, telegramId, name) });
      return json({ ok: true, data: await chat(body, telegramId, name) });
    }
    if (body.action === 'vision') return json({ ok: true, data: await vision(body, telegramId, name) });
    if (body.action === 'diagram') return json({ ok: true, data: await diagramSpec(body) });
    if (body.action === 'tts') return json({ ok: true, data: await elevenTts(String(body.text ?? ''), body.voiceId) });
    if (body.action === 'el_stt') return json({ ok: true, data: { text: await elevenStt(String(body.audioBase64 ?? ''), String(body.mime ?? '')) } });
    return json({ ok: false, error: `Noma'lum action: ${body.action}` }, 400);
  } catch (e) {
    const err = e as HttpError;
    return json({ ok: false, error: err.message ?? 'Server xatosi' }, err.status ?? 500);
  }
}
