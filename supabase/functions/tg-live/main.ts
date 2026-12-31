// Supabase Edge Function: tg-live
// Jonli darslarni boshqarish (ustoz/admin uchun).
//   live_save   { groupId, title, startsAt, durationMin, provider, roomUrl, zoomPasscode }
//   live_toggle { sessionId, isLive }  — darsni jonli deb belgilash / tugatish
// provider: jitsi (ilova ichida, havola avtomatik) | meet | zoom | youtube
import { createClient } from 'npm:@supabase/supabase-js@2';

export const version = 'v27';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-telegram-init-data',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const enc = new TextEncoder();
const sb = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  { auth: { persistSession: false } },
);
const BOT = Deno.env.get('BOT_TOKEN') ?? '';
const APP = Deno.env.get('WEBAPP_URL') ?? 'https://samandarbek109-ship-it.github.io/medic_quiz/';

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

async function verifyInitData(initData: string): Promise<any> {
  const params = new URLSearchParams(initData);
  const userRaw = params.get('user');
  if (!userRaw) throw new HttpError(401, 'initData ichida user yo`q');
  const tg = JSON.parse(userRaw);
  if (!BOT) return tg;
  const hash = params.get('hash') ?? '';
  const authDate = Number(params.get('auth_date') ?? 0);
  if (!hash) throw new HttpError(401, 'hash yo`q');
  if (Math.abs(Date.now() / 1000 - authDate) > 86400) throw new HttpError(401, 'initData muddati o`tgan');
  const secret = await sign(enc.encode('WebAppData'), BOT);
  const build = (skip: boolean) =>
    [...params.entries()]
      .filter(([k]) => k !== 'hash' && !(skip && k === 'signature'))
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([k, v]) => `${k}=${v}`).join('\n');
  for (const skip of [false, true]) if (hex(await sign(secret, build(skip))) === hash) return tg;
  throw new HttpError(401, 'initData imzosi noto`g`ri');
}

async function tgSend(chatId: number, text: string, button = true) {
  if (!BOT || !chatId) return;
  await fetch(`https://api.telegram.org/bot${BOT}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId, text, parse_mode: 'HTML', disable_web_page_preview: true,
      reply_markup: button ? { inline_keyboard: [[{ text: '🎥 Ilovada ochish', web_app: { url: APP } }]] } : undefined,
    }),
  }).catch(() => null);
}

const PROVIDERS = ['jitsi', 'meet', 'zoom', 'youtube'];

/* ---------------- USTOZ ISH MAYDONI (tenant) ----------------
   Ustoz / yordamchi faqat o'z guruhlariga jonli dars rejalashtiradi. */
const isAssistant = (me: any) => !!me?.assistant_of;
const ownerOf = (me: any) => String(me?.assistant_of ?? me?.id ?? '');
function scopeOwner(me: any, body: any): string | null {
  if (me.role === 'admin' && !isAssistant(me)) return String(body?.asUserId ?? '').trim() || null;
  return ownerOf(me);
}
async function groupAllowed(owner: string | null, groupId: string): Promise<boolean> {
  if (!owner) return true;
  const { data } = await sb.from('groups').select('id,teacher_id').eq('id', groupId).maybeSingle();
  return !!data && data.teacher_id === owner;
}

function normalizeUrl(provider: string, raw: string, passcode?: string, groupId?: string): string | null {
  const url = raw.trim();
  if (provider === 'jitsi') {
    if (url && /^https?:\/\//i.test(url)) return url;
    // ilova ichida ishlaydigan bepul xona
    const slug = `${String(groupId ?? '').slice(0, 8)}-${crypto.randomUUID().slice(0, 10)}`;
    return `https://meet.jit.si/mq-arab-${slug}`;
  }
  if (!url) return null;
  if (/^https?:\/\//i.test(url)) return url;
  if (provider === 'zoom') {
    return `https://zoom.us/j/${url.replace(/\s+/g, '')}${passcode ? `?pwd=${encodeURIComponent(passcode)}` : ''}`;
  }
  return url;
}

async function liveSave(me: any, body: any) {
  if (!body.title) throw new HttpError(400, 'Jonli dars nomi kerak');
  if (!body.groupId) throw new HttpError(400, 'Guruh tanlanmagan');
  const owner = scopeOwner(me, body);
  if (!(await groupAllowed(owner, String(body.groupId)))) throw new HttpError(403, 'Bu guruh boshqa ustozniki');
  if (body.id) {
    const { data: cur } = await sb.from('live_sessions').select('group_id').eq('id', body.id).maybeSingle();
    if (cur && !(await groupAllowed(owner, String(cur.group_id)))) throw new HttpError(403, 'Bu dars boshqa ustoz guruhida');
  }
  const provider = PROVIDERS.includes(String(body.provider)) ? String(body.provider) : 'jitsi';
  const roomUrl = normalizeUrl(provider, String(body.roomUrl ?? body.zoomMeetingId ?? ''), body.zoomPasscode, body.groupId);
  const payload: any = {
    title: body.title,
    group_id: body.groupId,
    lesson_id: body.lessonId ?? null,
    starts_at: body.startsAt ? new Date(body.startsAt).toISOString() : new Date().toISOString(),
    duration_min: Number(body.durationMin ?? 60),
    zoom_meeting_id: roomUrl,
    zoom_passcode: body.zoomPasscode || null,
    provider,
    room_url: roomUrl,
  };
  if (body.id) {
    const { data, error } = await sb.from('live_sessions').update(payload).eq('id', body.id).select().single();
    if (error) throw new HttpError(500, error.message);
    return data;
  }
  const { data, error } = await sb.from('live_sessions').insert(payload).select().single();
  if (error) throw new HttpError(500, error.message);

  const label = provider === 'jitsi' ? 'ilova ichida' : provider === 'meet' ? 'Google Meet'
    : provider === 'zoom' ? 'Zoom' : 'YouTube';
  const { data: members } = await sb.from('group_members').select('profiles(telegram_id)').eq('group_id', body.groupId);
  const when = new Date(payload.starts_at).toLocaleString('uz-UZ');
  await Promise.all((members ?? []).map((m: any) => tgSend(
    m.profiles?.telegram_id,
    `🔴 <b>Yangi jonli dars</b>\n\n<b>${payload.title}</b>\n🕒 ${when} (${payload.duration_min} daq)\n📡 ${label}\n\nIlovaga kirib “Jonli dars” bo‘limidan qo‘shiling.`,
  )));
  return data;
}

async function liveToggle(me: any, body: any) {
  if (!body.sessionId) throw new HttpError(400, 'sessionId kerak');
  const owner = scopeOwner(me, body);
  const { data: cur } = await sb.from('live_sessions').select('group_id').eq('id', body.sessionId).maybeSingle();
  if (cur && !(await groupAllowed(owner, String(cur.group_id)))) throw new HttpError(403, 'Bu dars boshqa ustoz guruhida');
  const { data, error } = await sb.from('live_sessions')
    .update({ is_live: !!body.isLive }).eq('id', body.sessionId)
    .select('id,title,group_id,is_live,room_url,provider').single();
  if (error) throw new HttpError(500, error.message);
  if (body.isLive && data?.group_id) {
    const { data: members } = await sb.from('group_members').select('profiles(telegram_id)').eq('group_id', data.group_id);
    await Promise.all((members ?? []).map((m: any) => tgSend(
      m.profiles?.telegram_id,
      `🔴 <b>Jonli dars boshlandi!</b>\n\n<b>${data.title}</b>\n\nIlovada “Jonli dars” → “Darsga kirish”.`,
    )));
  }
  return data;
}

/** asosiy handler — loader shu funksiyani chaqiradi */
export default async function handle(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const body = await req.json().catch(() => ({}));
    const initData = body.initData ?? req.headers.get('x-telegram-init-data') ?? '';
    if (!initData) throw new HttpError(401, 'initData yo`q — ilovani Telegram ichida oching');
    const tg = await verifyInitData(initData);
    const { data: me } = await sb.from('profiles').select('id,role,first_name,assistant_of').eq('telegram_id', tg.id).maybeSingle();
    if (!me) throw new HttpError(404, 'Profil topilmadi — botga /start yuboring');
    if (!['admin', 'teacher'].includes(me.role) && !me.assistant_of) throw new HttpError(403, 'Ruxsat yo`q');

    const map: Record<string, (me: any, body: any) => Promise<unknown>> = {
      live_save: liveSave,
      live_toggle: liveToggle,
    };
    const fn = map[body.action as string];
    if (!fn) throw new HttpError(400, `Noma'lum action: ${body.action}`);
    return json({ ok: true, data: await fn(me, body) });
  } catch (e) {
    const err = e as HttpError;
    return json({ ok: false, error: err.message ?? 'Server xatosi' }, err.status ?? 500);
  }
}
