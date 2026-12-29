// Supabase Edge Function: tg-manage
// O'qituvchi/admin uchun kontent boshqaruvi: jonli darslar va bo'limlar (modullar).
// tg-api dan ajratilgan, chunki bu amallar kam o'zgaradi va kichik funksiya bo'lib
// turishi deploy vaqtini tejaydi. Autentifikatsiya — tg-api bilan bir xil (initData HMAC).
import { createClient } from 'npm:@supabase/supabase-js@2';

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
const BOT_TOKEN = Deno.env.get('BOT_TOKEN') ?? '';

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
const hex = (buf: Uint8Array) => [...buf].map((b) => b.toString(16).padStart(2, '0')).join('');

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
  const build = (skipSignature: boolean) =>
    [...params.entries()]
      .filter(([k]) => k !== 'hash' && !(skipSignature && k === 'signature'))
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([k, v]) => `${k}=${v}`)
      .join('\n');
  for (const skipSignature of [false, true]) {
    if (hex(await sign(secret, build(skipSignature))) === hash) return tg;
  }
  throw new HttpError(401, 'initData imzosi noto`g`ri');
}

const requireStaff = (me: any) => {
  if (!['teacher', 'admin'].includes(me.role)) throw new HttpError(403, 'Ruxsat yo`q (o`qituvchi/admin kerak)');
};

async function notify(tgIds: (number | undefined)[], text: string) {
  if (!BOT_TOKEN) return;
  await Promise.all(tgIds.filter(Boolean).map((id) =>
    fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: id, text, parse_mode: 'HTML' }),
    }).catch(() => null)
  ));
}

/* ---------------- jonli dars ---------------- */
async function liveSave(me: any, body: any) {
  requireStaff(me);
  if (!body.title) throw new HttpError(400, 'Jonli dars nomi kerak');
  if (!body.groupId) throw new HttpError(400, 'Guruh tanlanmagan');
  const payload: any = {
    title: body.title,
    group_id: body.groupId,
    lesson_id: body.lessonId ?? null,
    starts_at: body.startsAt ? new Date(body.startsAt).toISOString() : new Date().toISOString(),
    duration_min: Number(body.durationMin ?? 60),
    zoom_meeting_id: body.zoomMeetingId || null,
    zoom_passcode: body.zoomPasscode || null,
  };
  if (body.id) {
    const { data, error } = await sb.from('live_sessions').update(payload).eq('id', body.id).select().single();
    if (error) throw new HttpError(500, error.message);
    return data;
  }
  const { data, error } = await sb.from('live_sessions').insert(payload).select().single();
  if (error) throw new HttpError(500, error.message);
  const { data: members } = await sb.from('group_members').select('profiles(telegram_id)').eq('group_id', body.groupId);
  await notify(
    (members ?? []).map((m: any) => m.profiles?.telegram_id),
    `🔴 Yangi jonli dars: <b>${payload.title}</b> — ${new Date(payload.starts_at).toLocaleString('uz-UZ')}`,
  );
  return data;
}

async function liveDelete(me: any, body: any) {
  requireStaff(me);
  if (!body.sessionId) throw new HttpError(400, 'sessionId kerak');
  const { error } = await sb.from('live_sessions').delete().eq('id', body.sessionId);
  if (error) throw new HttpError(500, error.message);
  await sb.from('audit_logs').insert({
    actor_id: me.id, action: 'live_deleted', entity: 'live_session', entity_id: body.sessionId,
  });
  return { ok: true };
}

/* ---------------- bo'limlar (modullar) ---------------- */
async function moduleSave(me: any, body: any) {
  requireStaff(me);
  if (!body.title) throw new HttpError(400, 'Bo`lim nomi kerak');
  let courseId = body.courseId;
  if (!courseId) {
    const { data: c } = await sb.from('courses').select('id').eq('is_active', true).limit(1).maybeSingle();
    courseId = c?.id;
  }
  if (!courseId) throw new HttpError(400, 'Kurs topilmadi');
  if (body.id) {
    const { data, error } = await sb.from('modules').update({ title: body.title }).eq('id', body.id).select().single();
    if (error) throw new HttpError(500, error.message);
    return data;
  }
  const { data: last } = await sb.from('modules').select('order_index').eq('course_id', courseId)
    .order('order_index', { ascending: false }).limit(1).maybeSingle();
  const { data, error } = await sb.from('modules')
    .insert({ title: body.title, course_id: courseId, order_index: (last?.order_index ?? 0) + 1 })
    .select().single();
  if (error) throw new HttpError(500, error.message);
  return data;
}

async function moduleDelete(me: any, body: any) {
  requireStaff(me);
  if (!body.moduleId) throw new HttpError(400, 'moduleId kerak');
  const { count } = await sb.from('lessons').select('id', { count: 'exact', head: true }).eq('module_id', body.moduleId);
  if ((count ?? 0) > 0) throw new HttpError(400, 'Bo`limda darslar bor — avval ularni o`chiring');
  const { error } = await sb.from('modules').delete().eq('id', body.moduleId);
  if (error) throw new HttpError(500, error.message);
  return { ok: true };
}

/* ---------------- router ---------------- */
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const body = await req.json().catch(() => ({}));
    const initData = body.initData ?? req.headers.get('x-telegram-init-data') ?? '';
    if (!initData) throw new HttpError(401, 'initData yo`q — ilovani Telegram ichida oching');
    const tg = await verifyInitData(initData);
    const { data: me } = await sb.from('profiles').select('*').eq('telegram_id', tg.id).maybeSingle();
    if (!me) throw new HttpError(404, 'Profil topilmadi — botga /start yuboring');

    const map: Record<string, (me: any, body: any) => Promise<unknown>> = {
      live_save: liveSave,
      live_delete: liveDelete,
      module_save: moduleSave,
      module_delete: moduleDelete,
    };
    const fn = map[body.action as string];
    if (!fn) throw new HttpError(400, `Noma'lum action: ${body.action}`);
    return json({ ok: true, data: await fn(me, body) });
  } catch (e) {
    const err = e as HttpError;
    return json({ ok: false, error: err.message ?? 'Server xatosi' }, err.status ?? 500);
  }
});
