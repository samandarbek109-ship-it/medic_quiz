// Supabase Edge Function: tg-manage
// Kontent boshqaruvi (jonli dars, bo'lim) + chat xabarlarini tez o'qish (since).
// tg-api dan ajratilgan, chunki bu amallar kam o'zgaradi va kichik funksiya bo'lib
// turishi deploy vaqtini tejaydi. Autentifikatsiya — tg-api bilan bir xil (initData HMAC).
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

const isAssistant = (me: any) => !!me?.assistant_of;
const requireStaff = (me: any) => {
  if (!['teacher', 'admin'].includes(me.role) && !isAssistant(me)) {
    throw new HttpError(403, 'Ruxsat yo`q (o`qituvchi/admin kerak)');
  }
};

/* ---------------- USTOZ ISH MAYDONI (tenant) ---------------- */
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
  const owner = scopeOwner(me, body);
  if (!(await groupAllowed(owner, String(body.groupId)))) throw new HttpError(403, 'Bu guruh boshqa ustozniki');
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
  const owner = scopeOwner(me, body);
  if (owner) {
    const { data: cur } = await sb.from('live_sessions').select('group_id').eq('id', body.sessionId).maybeSingle();
    if (cur && !(await groupAllowed(owner, String(cur.group_id)))) throw new HttpError(403, 'Bu dars boshqa ustoz guruhida');
  }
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
  const owner = scopeOwner(me, body);
  if (body.id && owner) {
    const { data: cur } = await sb.from('modules').select('id,teacher_id').eq('id', body.id).maybeSingle();
    if (!cur) throw new HttpError(404, 'Bo`lim topilmadi');
    if (cur.teacher_id && cur.teacher_id !== owner) throw new HttpError(403, 'Bu bo`lim boshqa ustozniki');
  }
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
  let newTeacherId: string | null = owner || body.teacherId || null;
  if (!newTeacherId && me.role !== 'admin') newTeacherId = ownerOf(me);
  const { data: created, error } = await sb.from('modules')
    .insert({ title: body.title, course_id: courseId, order_index: (last?.order_index ?? 0) + 1, teacher_id: newTeacherId })
    .select().single();
  if (error) throw new HttpError(500, error.message);
  return created;
}

async function moduleDelete(me: any, body: any) {
  requireStaff(me);
  if (!body.moduleId) throw new HttpError(400, 'moduleId kerak');
  const owner = scopeOwner(me, body);
  if (owner) {
    const { data: cur } = await sb.from('modules').select('id,teacher_id').eq('id', body.moduleId).maybeSingle();
    if (!cur) throw new HttpError(404, 'Bo`lim topilmadi');
    if (cur.teacher_id && cur.teacher_id !== owner) throw new HttpError(403, 'Bu bo`lim boshqa ustozniki');
  }
  const { count } = await sb.from('lessons').select('id', { count: 'exact', head: true }).eq('module_id', body.moduleId);
  if ((count ?? 0) > 0) throw new HttpError(400, 'Bo`limda darslar bor — avval ularni o`chiring');
  const { error } = await sb.from('modules').delete().eq('id', body.moduleId);
  if (error) throw new HttpError(500, error.message);
  return { ok: true };
}

/* ---------------- chat: xonalar ro'yxati ---------------- */
/** guruhda chat bo'lmasa avtomatik yaratamiz — Telegram'da guruh = chat */
async function chatRooms(me: any, body: any) {
  const { data: mem } = await sb.from('group_members').select('group_id').eq('student_id', me.id);
  const gids: string[] = (mem ?? []).map((m: any) => m.group_id);
  if (me.role !== 'student') {
    /* yordamchi ham ustozining guruhlarini ko'radi */
    const { data: taught } = await sb.from('groups').select('id').eq('teacher_id', ownerOf(me));
    for (const g of taught ?? []) if (!gids.includes(g.id)) gids.push(g.id);
  }

  if (gids.length) {
    const { data: have } = await sb.from('chat_rooms').select('id,group_id').in('group_id', gids);
    const known = new Set((have ?? []).map((r: any) => r.group_id));
    const missing = gids.filter((g) => !known.has(g));
    if (missing.length) {
      const { data: gs } = await sb.from('groups').select('id,name').in('id', missing);
      const rows = (gs ?? []).map((g: any) => ({
        kind: 'group', title: `${g.name} — umumiy chat`, group_id: g.id, created_by: me.id,
      }));
      if (rows.length) await sb.from('chat_rooms').insert(rows);
    }
  }

  const { data: mine } = await sb.from('chat_room_members').select('room_id').eq('profile_id', me.id);
  const myRoomIds = (mine ?? []).map((r: any) => r.room_id);

  // admin hamma chatni ko'radi, qolganlar — guruh a'zoligi yoki shaxsiy chat
  if (me.role !== 'admin') return await listRooms(me, gids, myRoomIds);
  const { data: rooms0, error } = await sb.from('chat_rooms')
    .select('id,kind,title,group_id,created_at').order('created_at');
  if (error) throw new HttpError(500, error.message);
  return await decorate(me, rooms0 ?? []);
}

async function listRooms(me: any, gids: string[], myRoomIds: string[]) {
  const ors: string[] = [];
  if (gids.length) ors.push(`group_id.in.(${gids.join(',')})`);
  if (myRoomIds.length) ors.push(`id.in.(${myRoomIds.join(',')})`);
  if (!ors.length) return [];
  const { data: rooms0, error } = await sb.from('chat_rooms')
    .select('id,kind,title,group_id,created_at').or(ors.join(',')).order('created_at');
  if (error) throw new HttpError(500, error.message);
  return await decorate(me, rooms0 ?? []);
}

/** oxirgi xabar + o'qilmaganlar soni */
async function decorate(me: any, rooms: any[]) {
  if (!rooms.length) return [];
  const ids = rooms.map((r) => r.id);
  const { data: latest } = await sb.from('messages')
    .select('room_id,body,kind,created_at,sender_id')
    .in('room_id', ids).order('created_at', { ascending: false }).limit(1500);
  const lastBy = new Map<string, any>();
  const allBy = new Map<string, any[]>();
  for (const m of latest ?? []) {
    if (!lastBy.has(m.room_id)) lastBy.set(m.room_id, m);
    const arr = allBy.get(m.room_id) ?? [];
    arr.push(m);
    allBy.set(m.room_id, arr);
  }
  const { data: reads } = await sb.from('chat_room_members')
    .select('room_id,last_read_at').eq('profile_id', me.id).in('room_id', ids);
  const readBy = new Map<string, string>();
  for (const r of reads ?? []) readBy.set(r.room_id, r.last_read_at);
  return rooms.map((r) => {
    const lastRead = readBy.get(r.id);
    const unread = (allBy.get(r.id) ?? []).filter((m) =>
      !lastRead || new Date(m.created_at) > new Date(lastRead)).length;
    return { ...r, last_message: lastBy.get(r.id) ?? null, unread };
  });
}

/* ---------------- chat: xabarlar (tez, ortib boruvchi) ---------------- */
/** ko'p fayl uchun BITTA so'rov — 200 xabar = 200 HTTP so'rov emas */
async function signedMany(paths: string[]) {
  const out = new Map<string, string>();
  const uniq = [...new Set(paths.filter(Boolean))];
  if (!uniq.length) return out;
  try {
    const { data } = await sb.storage.from('receipts').createSignedUrls(uniq, 86400);
    for (const r of data ?? []) if (r?.path && r?.signedUrl) out.set(r.path, r.signedUrl);
  } catch { /* pastda yakka tartibda */ }
  for (const p of uniq.filter((x) => !out.has(x))) {
    const { data } = await sb.storage.from('receipts').createSignedUrl(p, 86400);
    if (data?.signedUrl) out.set(p, data.signedUrl);
  }
  return out;
}

/**
 * `since` berilsa — faqat yangi xabarlar (chat qotmaydi: har 3 s da butun
 * tarixni imzolangan URL'lar bilan qayta yuklash serverga juda og'ir edi).
 */
async function chatMessages(me: any, body: any) {
  if (!body.roomId) throw new HttpError(400, 'roomId kerak');
  const { data: mem } = await sb.from('chat_room_members').select('room_id')
    .eq('room_id', body.roomId).eq('profile_id', me.id).maybeSingle();
  if (!mem && me.role === 'student') {
    // guruhga a'zo bo'lsa — chatga ham kirishi mumkin (aks holda "qotib qoladi")
    const { data: room } = await sb.from('chat_rooms').select('group_id').eq('id', body.roomId).maybeSingle();
    let ok = false;
    if (room?.group_id) {
      const { data: gm } = await sb.from('group_members').select('group_id')
        .eq('group_id', room.group_id).eq('student_id', me.id).maybeSingle();
      ok = !!gm;
    }
    if (!ok) {
      // yopiq (DM) chat bo'lsa ham a'zo bo'lishi shart
      throw new HttpError(403, 'Bu chatga ruxsat yo`q');
    }
    await sb.from('chat_room_members').upsert(
      { room_id: body.roomId, profile_id: me.id },
      { onConflict: 'room_id,profile_id' },
    );
  }

  // Eslatma: `reply:messages!messages_reply_to_fkey` self-embed PGRST200 beradi.
  const sel = 'id,room_id,sender_id,kind,body,file_url,reply_to,created_at,profiles!messages_sender_id_fkey(first_name,last_name,role,photo_url)';
  let q = sb.from('messages').select(sel).eq('room_id', body.roomId);
  q = body.since
    ? q.gt('created_at', body.since).order('created_at', { ascending: true }).limit(100)
    : q.order('created_at', { ascending: false }).limit(200);
  const { data, error } = await q;
  if (error) throw new HttpError(500, error.message);
  const rows: any[] = data ?? [];
  if (!body.since) rows.reverse();

  const replyIds = [...new Set(rows.map((m) => m.reply_to).filter(Boolean))] as string[];
  const replyMap = new Map<string, any>();
  if (replyIds.length) {
    const { data: reps } = await sb.from('messages').select('id,body,kind,sender_id').in('id', replyIds);
    for (const r of reps ?? []) replyMap.set(r.id, r);
  }
  const urls = await signedMany(rows.map((m) => m.file_url).filter(Boolean));
  return rows.map((m) => ({
    ...m,
    reply: m.reply_to ? replyMap.get(m.reply_to) ?? null : null,
    file_url: m.file_url ? urls.get(m.file_url) ?? null : null,
  }));
}

/* ---------------- router ---------------- */

/** asosiy handler — loader shu funksiyani chaqiradi */
export default async function handle(req: Request): Promise<Response> {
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
      chat_rooms: chatRooms,
      chat_messages: chatMessages,
    };
    const fn = map[body.action as string];
    if (!fn) throw new HttpError(400, `Noma'lum action: ${body.action}`);
    return json({ ok: true, data: await fn(me, body) });
  } catch (e) {
    const err = e as HttpError;
    return json({ ok: false, error: err.message ?? 'Server xatosi' }, err.status ?? 500);
  }
}
