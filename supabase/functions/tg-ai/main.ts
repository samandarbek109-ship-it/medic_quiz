// tg-ai — «Ustoz AI»: bot (x-bot-key) va ilova ichidagi yordamchi (initData).
// Ustoz/admin uchun: hisobot, e'lon (broadcast), shaxsiy xabar, so'rovnoma, jonli dars rejalashtirish.
// Tabiiy til → amal: Gemini «plan» rejimida JSON qaytaradi, biz bajarib, natijani yozamiz.
import { createClient } from 'npm:@supabase/supabase-js@2';

export const version = 'v34';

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
/* ElevenLabs: ovozli javob (TTS) + zaxira transkripsiya (Scribe STT).
   Kalit faqat Supabase secret sifatida saqlanadi — kodga yozilmaydi. */
const EL_KEY = Deno.env.get('ELEVENLABS_API_KEY') ?? '';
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
  'OVOZ: sen ovozli xabarlarni eshitasan, javobing ovozli xabar ko‘rinishida ham yuboriladi (tizim matnni ovozga o‘giradi). ' +
  'Hech qachon «men ovozli xabar yubora olmayman», «faqat matnli yordamchiman», «ovozingizni eshitmayman» DEMA — ovoz bilan murojaat qilinganda ham oddiy javob ber, ovoz avtomatik chiqadi. ' +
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

/* ---------------- AI provayder ---------------- */
type Msg = { role: 'system' | 'user' | 'assistant'; content: string };
function plain(text: string): string {
  return text.replace(/\*\*(.+?)\*\*/g, '$1').replace(/__(.+?)__/g, '$1')
    .replace(/^#{1,6}\s+/gm, '').replace(/`{1,3}/g, '').replace(/^\s*[-*]\s+/gm, '• ').trim();
}
async function history(telegramId: number, limit = 16): Promise<Msg[]> {
  const { data } = await sb.from('ai_messages').select('role,content').eq('telegram_id', telegramId)
    .order('created_at', { ascending: false }).limit(limit);
  return (data ?? []).reverse().map((m: any) => ({ role: m.role, content: m.content }));
}
async function save(telegramId: number, role: Msg['role'], content: string, name?: string) {
  await sb.from('ai_messages').insert({ telegram_id: telegramId, role, content, name: name ?? null });
}
async function askFree(messages: Msg[]): Promise<string> {
  const trimmed = messages.slice(-6).map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: m.content.slice(0, 1200) }));
  const res = await fetch('https://text.pollinations.ai/openai', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(POL_KEY ? { Authorization: `Bearer ${POL_KEY}` } : {}) },
    body: JSON.stringify({ model: 'openai', messages: trimmed, referrer: 'arab-tili-edu' }),
  });
  const body: any = await res.json().catch(() => null);
  if (res.status === 402) {
    const wait = Number(String(body?.error?.message ?? '').match(/after (\d+)s/)?.[1] ?? 45);
    return `⏳ Hozir AI band (bepul limit). ${wait} soniyadan keyin yozing.`;
  }
  if (!res.ok) throw new Error(body?.error?.message ?? `AI xatosi (${res.status})`);
  return String(body?.choices?.[0]?.message?.content ?? body?.choices?.[0]?.text ?? '').trim();
}
/** asosiy chaqiruv: AI kaliti bo'lsa — Gemini (OpenAI-mos), bo'lmasa — Pollinations */
async function aiRaw(messages: Msg[], maxTokens = 900, temp = 0.5): Promise<string> {
  if (!AI_KEY) return await askFree(messages);
  const res = await fetch(`${AI_BASE}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${AI_KEY}` },
    body: JSON.stringify({ model: AI_MODEL, messages, temperature: temp, max_tokens: maxTokens }),
  });
  const body: any = await res.json().catch(() => null);
  if (!res.ok) throw new Error(body?.error?.message ?? `AI xatosi (${res.status})`);
  return String(body?.choices?.[0]?.message?.content ?? '').trim();
}
async function askAI(messages: Msg[]): Promise<string> {
  return plain(await aiRaw([{ role: 'system', content: AI_SYSTEM }, ...messages], 900, 0.6));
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

/** base64 -> Uint8Array (Telegramga yuborish / klientga qaytarish uchun) */
function toBase64(buf: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < buf.length; i++) bin += String.fromCharCode(buf[i]);
  return btoa(bin);
}

/** Ovoz ID: secret berilsa — o'sha; aks holda hisobdagi birinchi mavjud ovoz.
 *  ElevenLabs eski "Default"/"Legacy" ovozlari 2026-12-31 da tugaganligi uchun
 *  sabit ID ishlatilmaydi — /v1/voices orqali joriy ovoz aniqlanadi. */
let cachedVoice = '';
async function resolveVoice(requested?: string): Promise<string> {
  const fixed = String(requested ?? EL_VOICE).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80);
  if (fixed) return fixed;
  if (cachedVoice) return cachedVoice;
  try {
    const r = await fetch(`${EL_BASE}/voices`, {
      headers: { 'xi-api-key': EL_KEY },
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

function fromBase64(b64: string): Uint8Array {
  const clean = String(b64 ?? '').replace(/^data:[^,]+,/, '').replace(/\s+/g, '');
  const bin = atob(clean);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

/** Gemini TTS raw PCM (16-bit, mono) ni WAV ga o'ramiz */
function wavFromPcm(pcm: Uint8Array, rate = 24000): Uint8Array {
  const out = new Uint8Array(44 + pcm.length);
  const dv = new DataView(out.buffer);
  const wstr = (o: number, t: string) => { for (let i = 0; i < t.length; i++) out[o + i] = t.charCodeAt(i); };
  wstr(0, 'RIFF'); dv.setUint32(4, 36 + pcm.length, true); wstr(8, 'WAVE'); wstr(12, 'fmt ');
  dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
  dv.setUint32(24, rate, true); dv.setUint32(28, rate * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true);
  wstr(36, 'data'); dv.setUint32(40, pcm.length, true); out.set(pcm, 44);
  return out;
}

/* Kalitda text_to_speech ruxsati bo'lmasa, ElevenLabs chaqiruvlari darhol tushadi —
   shu izolyatsiya muddati davomida Gemini zaxirasiga to'g'ridan-to'g'ri o'tamiz */
let elBlocked = '';
let geminiTtsModel = '';

/** Zaxira TTS: Gemini native AUDIO javob (PCM) → WAV base64 */
async function geminiTts(spokenRaw: string): Promise<Record<string, unknown>> {
  const spoken = spokenRaw.slice(0, 1200);
  const base = (Deno.env.get('GEMINI_NATIVE') ?? 'https://generativelanguage.googleapis.com/v1beta').replace(/\/$/, '');
  const voiceName = (Deno.env.get('GEMINI_TTS_VOICE') ?? 'Kore').trim() || 'Kore';
  const envModel = (Deno.env.get('GEMINI_TTS_MODEL') ?? '').trim();
  const models = [...new Set([geminiTtsModel, envModel,
    'gemini-2.5-flash-preview-tts', 'gemini-2.5-pro-preview-tts', 'gemini-3.1-flash-tts-preview',
  ].filter(Boolean))];
  let lastErr = 'Gemini TTS javob bermadi';
  for (const model of models) {
    try {
      const res = await fetch(`${base}/models/${model}:generateContent?key=${AI_KEY}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: spoken }] }],
          generationConfig: {
            responseModalities: ['AUDIO'],
            speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName } } },
          },
        }),
        signal: AbortSignal.timeout(60000),
      });
      const out: any = await res.json().catch(() => null);
      if (!res.ok) { lastErr = `${model}: ${out?.error?.message ?? res.status}`; continue; }
      const part = (out?.candidates?.[0]?.content?.parts ?? []).find((x: any) => x?.inlineData?.data || x?.inline_data?.data);
      const dataB64 = String(part?.inlineData?.data ?? part?.inline_data?.data ?? '');
      const mime = String(part?.inlineData?.mimeType ?? part?.inline_data?.mime_type ?? '');
      if (!dataB64) { lastErr = `${model}: audio qismi yo‘q`; continue; }
      const rate = Number((mime.match(/rate=(\d+)/i) ?? [])[1] ?? 24000) || 24000;
      geminiTtsModel = model;
      return {
        audioBase64: toBase64(wavFromPcm(fromBase64(dataB64), rate)),
        contentType: 'audio/wav', voiceId: `gemini:${model}:${voiceName}`, model,
      };
    } catch (e) { lastErr = `${model}: ${(e as Error)?.message ?? String(e)}`; }
  }
  throw new Error(lastErr.slice(0, 240));
}

async function elevenTts(text: string, voiceId?: string): Promise<Record<string, unknown>> {
  const spoken = cleanSpeech(text).slice(0, 2400);
  if (!spoken) throw new HttpError(400, 'O‘qish uchun matn yo‘q');
  let lastErr = EL_KEY ? (elBlocked || 'ElevenLabs javob bermadi') : 'ELEVENLABS_API_KEY sozlanmagan';
  if (EL_KEY && !elBlocked) {
    const lang = (Deno.env.get('ELEVENLABS_LANGUAGE') ?? '').trim();
    const voice = await resolveVoice(voiceId);
    /* Tanlangan ovoz ishlamasa (topilmadi / tarif cheklovi), zaxira ovozlar sinanadi */
    const fallbacks = [
      '6WwXjDDEMyNmFG95zycZ', // Eldrin (Infinity)
      'OZ0L6eISlOejga3XjDFt', // Talia (Infinity)
      'pNInz6obpgDQGcFmaJgB', // Adam
      'JBFqnCBsd6RMkjVDRZzb', // George
    ];
    const candidates = [...new Set([voice, ...fallbacks].filter(Boolean))];
    for (const v of candidates) {
      const res = await fetch(`${EL_BASE}/text-to-speech/${v}`, {
        method: 'POST',
        headers: {
          'xi-api-key': EL_KEY,
          'Content-Type': 'application/json',
          Accept: 'audio/mpeg',
        },
        body: JSON.stringify({
          text: spoken,
          model_id: EL_MODEL,
          ...(lang ? { language_code: lang } : {}),
          output_format: 'mp3_44100_128',
        }),
      }).catch(() => null);
      if (!res) { lastErr = 'ElevenLabs bilan aloqa uzildi'; continue; }
      if (!res.ok) {
        const err: any = await res.json().catch(() => null);
        lastErr = `${res.status}: ${err?.detail?.message ?? err?.message ?? `ElevenLabs xatosi (${res.status})`}`;
        /* Kalitda text_to_speech ruxsati yo'q — barcha ovozlar bir xil xato beradi */
        if ((res.status === 401 || res.status === 403) && /permission/i.test(lastErr)) { elBlocked = lastErr; break; }
        if (res.status === 404 || res.status === 402 || /voice_not_found|voice.*not.*exist|unknown.*voice|payment|plan/i.test(lastErr)) continue;
        break;
      }
      const buf = new Uint8Array(await res.arrayBuffer());
      if (!buf.length || buf.length > 8_000_000) { lastErr = 'Ovoz fayli noto‘g‘ri yoki juda katta'; continue; }
      cachedVoice = v;
      return { audioBase64: toBase64(buf), contentType: 'audio/mpeg', voiceId: v, model: EL_MODEL };
    }
  }
  /* Zaxira: Gemini TTS — ElevenLabs kalitida ruxsat/tarif bo'lmasa ham ovoz chiqadi */
  if (AI_KEY) {
    try {
      const fb = await geminiTts(spoken);
      sb.from('bot_events').insert({
        chat_id: 999999999999, kind: 'ai_voice_fallback',
        detail: `gemini tts ok · el: ${lastErr}`.slice(0, 280), ok: true,
      }).then(() => {}, () => {});
      return fb;
    } catch (e) {
      lastErr = `${lastErr} | gemini: ${(e as Error)?.message ?? String(e)}`;
    }
  }
  sb.from('bot_events').insert({
    chat_id: 999999999999, kind: 'ai_voice_error',
    detail: `tts: ${lastErr}`.slice(0, 280), ok: false,
  }).then(() => {}, () => {});
  throw new HttpError(502, lastErr);
}

/** Scribe orqali ovozni matnga (asosiy STT — Gemini, zaxira — shu) */
async function elevenStt(audioBase64: string, mime: string): Promise<string> {
  if (!EL_KEY) throw new HttpError(503, 'ELEVENLABS_API_KEY sozlanmagan');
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
    headers: { 'xi-api-key': EL_KEY },
    body: fd,
  });
  if (!res.ok) {
    const err: any = await res.json().catch(() => null);
    throw new HttpError(res.status, err?.detail?.message ?? `ElevenLabs STT xatosi (${res.status})`);
  }
  const out: any = await res.json().catch(() => null);
  return String(out?.text ?? '').trim();
}
/* ---------------- KO'RISH (rasm / diagramma) ----------------
   Rasmni Gemini'ning multimodal kirishiga yuboramiz (inline_data).
   Base64 rasm yoki GIF/JPEG/PNG — hammasi shu yo'ldan boradi.
   Gemini kaliti bo'lmasa — xato qaytaramiz (yolg'on javob bermaymiz). */
const VISION_MODEL = Deno.env.get('VISION_MODEL') ?? '';
const VISION_SYSTEM =
  'Sen — «Ustoz AI»: arab tili va tibbiyot fanlaridan mehribon ustozsan. ' +
  'Foydalanuvchi rasm yubordi. Rasmda nima borligini qisqa ayt, ' +
  'agar rasmda matn, misol, mashq yoki jadval bo‘lsa — uni o‘qib, tushuntir va kerak bo‘lsa yechib ber. ' +
  'Har doim o‘zbek tilida (lotin yozuvida) yoz. Markdown (** , ##, backtick) ISHLATMA. ' +
  'Javob 3-8 qator, tartibli va aniq bo‘lsin. 1200 belgidan oshmasin.';

/** OpenAI-mos API orqali rasm bilan savol (AI_BASE/chat/completions) */
async function askVisionOpenAI(imageB64: string, mime: string, text: string): Promise<string> {
  const model = VISION_MODEL || AI_MODEL;
  const res = await fetch(`${AI_BASE}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${AI_KEY}` },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: VISION_SYSTEM },
        {
          role: 'user',
          content: [
            { type: 'text', text: text || 'Rasmda nima bor? Qisqa tushuntir.' },
            { type: 'image_url', image_url: { url: `data:${mime};base64,${imageB64}` } },
          ],
        },
      ],
      temperature: 0.4,
      max_tokens: 900,
    }),
  });
  const body: any = await res.json().catch(() => null);
  if (!res.ok) throw new Error(body?.error?.message ?? `AI xatosi (${res.status})`);
  return String(body?.choices?.[0]?.message?.content ?? '').trim();
}

/** Gemini native API orqali rasm bilan savol (inline_data) */
async function askVisionGemini(imageB64: string, mime: string, text: string): Promise<string> {
  const model = VISION_MODEL || AI_MODEL;
  const base = (Deno.env.get('GEMINI_NATIVE') ?? 'https://generativelanguage.googleapis.com/v1beta').replace(/\/$/, '');
  const res = await fetch(`${base}/models/${model}:generateContent?key=${AI_KEY}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: VISION_SYSTEM }] },
      contents: [{ role: 'user', parts: [
        { text: text || 'Rasmda nima bor? Qisqa tushuntir.' },
        { inline_data: { mime_type: mime, data: imageB64 } },
      ] }],
      generationConfig: { temperature: 0.4, maxOutputTokens: 900 },
    }),
  });
  const out: any = await res.json().catch(() => null);
  if (!res.ok) throw new Error(out?.error?.message ?? `AI xatosi (${res.status})`);
  return (out?.candidates?.[0]?.content?.parts ?? []).map((p: any) => p?.text ?? '').join('').trim();
}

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

/** rasm bilan savol: avval OpenAI-mos, bo'lmasa Gemini native */
async function askVision(imageB64: string, mime: string, text: string): Promise<string> {
  if (!AI_KEY) throw new Error('AI kaliti sozlanmagan');
  try {
    const out = await askVisionOpenAI(imageB64, mime, text);
    if (out) return plain(out);
  } catch (e) {
    const msg = String((e as Error)?.message ?? '');
    /* model rasmni qo'llamasa — Gemini native'ni sinab ko'ramiz */
    if (!/not found|unsupported|does not exist|invalid/i.test(msg)) throw e;
  }
  const out2 = await askVisionGemini(imageB64, mime, text);
  if (!out2) throw new Error('Rasm tahlil qilinmadi');
  return plain(out2);
}

/** vision action — botdan yoki ilovadan */
async function vision(body: any, telegramId: number, name?: string) {
  const imageB64 = String(body.imageBase64 ?? '').replace(/^data:[^,]+,/, '').trim();
  const mime = String(body.mime ?? 'image/jpeg').split(';')[0] || 'image/jpeg';
  const text = String(body.text ?? body.caption ?? '').trim().slice(0, 800);
  if (!imageB64) throw new HttpError(400, 'imageBase64 kerak');
  if (imageB64.length > 9_000_000) throw new HttpError(400, 'Rasm juda katta (5MB dan oshmasin)');
  await save(telegramId, 'user', text ? `[rasm] ${text}` : '[rasm]', name);
  let answer = '';
  try {
    answer = await askVision(imageB64, mime, text);
  } catch (e) {
    answer = `⚠️ Rasmni ko‘rishda muammo: ${(e as Error).message}`;
  }
  if (!answer) answer = 'Rasm tahlil qilinmadi — boshqa rasm bilan urinib ko‘ring.';
  await save(telegramId, 'assistant', answer);
  return { answer: answer.slice(0, 3800) };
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

/** asosiy handler — loader shu funksiyani chaqiradi */
export default async function handle(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const body = await req.json().catch(() => ({}));
    const botKey = req.headers.get('x-bot-key') ?? '';
    const initData = body.initData ?? req.headers.get('x-telegram-init-data') ?? '';
    let telegramId = 0;
    let name: string | undefined;
    if (BOT_TOKEN && botKey === BOT_TOKEN) {
      telegramId = Number(body.telegramId ?? 0);
      name = body.name;
      if (!telegramId && !['tts', 'el_stt'].includes(body.action)) throw new HttpError(400, 'telegramId kerak');
    } else if (initData) {
      const tg = await verifyInitData(initData);
      telegramId = Number(tg.id ?? 0);
      name = tg.first_name ?? tg.username ?? undefined;
      if (!telegramId) throw new HttpError(401, 'Telegram foydalanuvchisi aniqlanmadi');
    } else {
      throw new HttpError(403, 'forbidden');
    }
    if (body.action === 'summary') return json({ ok: true, data: await summary(body, telegramId) });
    if (body.action === 'chat' || body.action === 'agent' || body.action === 'ai_chat') {
      return json({ ok: true, data: await chat(body, telegramId, name) });
    }
    if (body.action === 'vision') return json({ ok: true, data: await vision(body, telegramId, name) });
    if (body.action === 'diagram') return json({ ok: true, data: await diagramSpec(body) });
    if (body.action === 'tts') return json({ ok: true, data: await elevenTts(String(body.text ?? ''), body.voiceId) });
    if (body.action === 'el_stt') return json({ ok: true, data: { text: await elevenStt(String(body.audioBase64 ?? ''), String(body.mime ?? '')) } });
    return json({ ok: false, error: `Noma'lum action: ${body.action}` }, 400);
  } catch (e) {
    const err = e as HttpError;
    return json({ ok: false, error: err.message ?? 'Server xatosi' }, err.status ?? 200);
  }
}
