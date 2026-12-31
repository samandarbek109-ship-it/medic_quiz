// Supabase Edge Function: tg-chat
// Guruh chati uchun qo'shimcha imkoniyatlar (initData bilan):
//   touch        {}                        — "men onlaynman" (har 60 s)
//   members      { roomId }                — a'zolar ro'yxati + onlayn holati
//   react        { messageId, emoji }      — reaksiya qo'shish / olib tashlash
//   reactions    { roomId }                — xabarlar bo'yicha reaksiyalar
//   poll_create  { groupId, question, options }  — ustoz so'rovnoma yaratadi
//   poll_list    { groupId }               — faol so'rovnomalar + natijalar
//   poll_vote    { pollId, choice }        — ovoz berish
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
const ONLINE_MS = 3 * 60 * 1000; // 3 daqiqa ichida ko'rilgan = onlayn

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

async function auth(req: Request, body: any) {
  const initData = body.initData ?? req.headers.get('x-telegram-init-data') ?? '';
  if (!initData) throw new HttpError(401, 'initData yo`q');
  const params = new URLSearchParams(initData);
  const userRaw = params.get('user');
  if (!userRaw) throw new HttpError(401, 'user yo`q');
  const tg = JSON.parse(userRaw);
  if (BOT) {
    const hash = params.get('hash') ?? '';
    const authDate = Number(params.get('auth_date') ?? 0);
    if (!hash) throw new HttpError(401, 'hash yo`q');
    if (Math.abs(Date.now() / 1000 - authDate) > 86400) throw new HttpError(401, 'initData eskirgan');
    const secret = await sign(enc.encode('WebAppData'), BOT);
    const build = (skip: boolean) =>
      [...params.entries()]
        .filter(([k]) => k !== 'hash' && !(skip && k === 'signature'))
        .sort(([a], [b]) => (a < b ? -1 : 1))
        .map(([k, v]) => `${k}=${v}`).join('\n');
    let ok = false;
    for (const skip of [false, true]) if (hex(await sign(secret, build(skip))) === hash) ok = true;
    if (!ok) throw new HttpError(401, 'imzo noto`g`ri');
  }
  const { data: me } = await sb.from('profiles')
    .select('id,first_name,last_name,username,photo_url,role,telegram_id,assistant_of')
    .eq('telegram_id', tg.id).maybeSingle();
  if (!me) throw new HttpError(404, 'Profil topilmadi — botga /start yuboring');
  return me;
}

/** ustoz, admin yoki ustoz yordamchisi */
const isStaff = (me: any) => ['admin', 'teacher'].includes(me.role) || !!me?.assistant_of;

function publicUrl(path?: string | null): string | null {
  if (!path) return null;
  if (/^https?:\/\//i.test(path)) return path;
  const base = Deno.env.get('SUPABASE_URL');
  return `${base}/storage/v1/object/public/receipts/${path.replace(/^\/+/, '')}`;
}

/* ---------------- onlayn holat ---------------- */
/** haqiqiy faollik: heartbeat (last_seen_at) + chatga yozgan oxirgi xabari — qaysi biri yangiroq */
async function activityOf(ids: string[]): Promise<Record<string, string | null>> {
  const out: Record<string, string | null> = {};
  if (!ids.length) return out;
  const { data: profs } = await sb.from('profiles').select('id,last_seen_at').in('id', ids);
  for (const p of profs ?? []) out[p.id] = p.last_seen_at ?? null;
  const { data: msgs } = await sb.from('messages')
    .select('sender_id, created_at').in('sender_id', ids)
    .order('created_at', { ascending: false }).limit(600);
  for (const m of msgs ?? []) {
    const cur = out[m.sender_id];
    if (!cur || new Date(m.created_at).getTime() > new Date(cur).getTime()) out[m.sender_id] = m.created_at;
  }
  return out;
}

async function touch(me: any) {
  await sb.from('profiles').update({ last_seen_at: new Date().toISOString() }).eq('id', me.id);
  return { ok: true, at: new Date().toISOString() };
}

async function members(me: any, body: any) {
  const roomId = String(body.roomId ?? '');
  if (!roomId) throw new HttpError(400, 'roomId kerak');
  const { data: mem, error } = await sb.from('chat_room_members')
    .select('profile_id, last_read_at, profiles(id,first_name,last_name,username,photo_url,role,last_seen_at)')
    .eq('room_id', roomId).limit(300);
  if (error) throw new HttpError(500, `A’zolar: ${error.message}`);

  const now = Date.now();
  const map = new Map<string, any>();
  const push = (p: any, fallbackSeen?: string | null) => {
    if (!p?.id || map.has(p.id)) return;
    const seenRaw = p.last_seen_at ?? fallbackSeen ?? null;
    const seen = seenRaw ? new Date(seenRaw).getTime() : 0;
    map.set(p.id, {
      id: p.id,
      name: [p.first_name, p.last_name].filter(Boolean).join(' ') || p.username || 'A’zo',
      username: p.username ?? null,
      photo: publicUrl(p.photo_url),
      role: p.role ?? 'student',
      online: now - seen < ONLINE_MS,
      lastSeen: seenRaw,
      lastReadAt: fallbackSeen ?? null,
    });
  };

  for (const m of mem ?? []) push(m.profiles, m.last_read_at);

  // ustoz va adminlar ham ro'yxatda ko'rinadi (o'zi ham)
  const { data: room } = await sb.from('chat_rooms').select('group_id, kind').eq('id', roomId).maybeSingle();
  if (room?.group_id) {
    const { data: group } = await sb.from('groups')
      .select('teacher_id, profiles:teacher_id(id,first_name,last_name,username,photo_url,role,last_seen_at)')
      .eq('id', room.group_id).maybeSingle();
    if (group?.profiles) push(group.profiles);
  }
  const { data: staff } = await sb.from('profiles')
    .select('id,first_name,last_name,username,photo_url,role,last_seen_at')
    .in('role', ['admin', 'teacher']).limit(50);
  for (const p of staff ?? []) push(p);

  const list = [...map.values()];
  // oxirgi xabar vaqti ham hisobga olinadi — faollik haqiqiy bo'lsin
  const act = await activityOf(list.map((m: any) => m.id));
  for (const m of list) {
    const cur = m.lastSeen ? new Date(m.lastSeen).getTime() : 0;
    const NEW = act[m.id] ? new Date(act[m.id] as string).getTime() : 0;
    if (NEW > cur) {
      m.lastSeen = act[m.id] as string;
      m.online = now - NEW < ONLINE_MS;
    }
  }
  list.sort((a, b) => Number(b.online) - Number(a.online) || a.name.localeCompare(b.name));
  return { members: list, online: list.filter((m) => m.online).length, total: list.length };
}

/** bir nechta foydalanuvchi uchun oxirgi faollik (ustoz paneli) */
async function seen(me: any, body: any) {
  const ids: string[] = Array.isArray(body.userIds) ? body.userIds.slice(0, 400) : [];
  if (!ids.length) return { seen: {} };
  const act = await activityOf(ids);
  const now = Date.now();
  const out: Record<string, { online: boolean; lastSeen: string | null }> = {};
  for (const id of ids) {
    const val = act[id] ?? null;
    const t = val ? new Date(val).getTime() : 0;
    out[id] = { online: now - t < ONLINE_MS, lastSeen: val };
  }
  return { seen: out };
}

/* ---------------- reaksiyalar ---------------- */
async function react(me: any, body: any) {
  const messageId = String(body.messageId ?? '');
  const emoji = String(body.emoji ?? '').slice(0, 8);
  if (!messageId || !emoji) throw new HttpError(400, 'messageId va emoji kerak');
  const { data: old } = await sb.from('message_reactions')
    .select('id').eq('message_id', messageId).eq('profile_id', me.id).eq('emoji', emoji).maybeSingle();
  if (old) {
    await sb.from('message_reactions').delete().eq('id', old.id);
    return { emoji, removed: true };
  }
  await sb.from('message_reactions').insert({ message_id: messageId, profile_id: me.id, emoji });
  return { emoji, removed: false };
}

async function reactions(me: any, body: any) {
  const roomId = String(body.roomId ?? '');
  if (!roomId) throw new HttpError(400, 'roomId kerak');
  const { data: msgs } = await sb.from('messages')
    .select('id').eq('room_id', roomId).order('created_at', { ascending: false }).limit(80);
  const ids = (msgs ?? []).map((m: any) => m.id);
  if (!ids.length) return { reactions: {} };
  const { data: rows } = await sb.from('message_reactions')
    .select('message_id, emoji, profile_id').in('message_id', ids);
  const map: Record<string, { emoji: string; count: number; mine: boolean }[]> = {};
  for (const r of rows ?? []) {
    const bucket = (map[r.message_id] ??= []);
    const hit = bucket.find((b) => b.emoji === r.emoji);
    if (hit) { hit.count += 1; hit.mine = hit.mine || r.profile_id === me.id; }
    else bucket.push({ emoji: r.emoji, count: 1, mine: r.profile_id === me.id });
  }
  return { reactions: map };
}

/* ---------------- tahrirlash / o'chirish / kim ko'rgan ---------------- */
async function editMsg(me: any, body: any) {
  const id = String(body.messageId ?? '');
  const text = String(body.body ?? '').trim();
  if (!id || !text) throw new HttpError(400, 'messageId va body kerak');
  const { data, error } = await sb.from('messages')
    .update({ body: text, edited_at: new Date().toISOString() })
    .eq('id', id).eq('sender_id', me.id)
    .select('id,body,edited_at').maybeSingle();
  if (error) throw new HttpError(500, error.message);
  if (!data) throw new HttpError(403, 'Faqat o‘z xabaringizni tahrirlash mumkin');
  return data;
}

async function delMsg(me: any, body: any) {
  const id = String(body.messageId ?? '');
  if (!id) throw new HttpError(400, 'messageId kerak');
  const { data: m } = await sb.from('messages').select('id,sender_id').eq('id', id).maybeSingle();
  if (!m) throw new HttpError(404, 'Xabar topilmadi');
  if (m.sender_id !== me.id && !isStaff(me)) {
    throw new HttpError(403, 'Ruxsat yo‘q');
  }
  const { error } = await sb.from('messages').delete().eq('id', id);
  if (error) throw new HttpError(500, error.message);
  return { ok: true };
}

/** xabarni kimlar o'qigan (chat_room_members.last_read_at bo'yicha) */
async function seenBy(me: any, body: any) {
  const id = String(body.messageId ?? '');
  if (!id) throw new HttpError(400, 'messageId kerak');
  const { data: m } = await sb.from('messages')
    .select('id,room_id,created_at,sender_id').eq('id', id).maybeSingle();
  if (!m) throw new HttpError(404, 'Xabar topilmadi');
  const { data: mem } = await sb.from('chat_room_members')
    .select('profile_id,last_read_at,profiles(id,first_name,last_name,username,photo_url,role)')
    .eq('room_id', m.room_id).limit(400);
  const others = (mem ?? []).filter((x: any) => x.profile_id !== m.sender_id);
  const readers = others
    .filter((x: any) => x.last_read_at && new Date(x.last_read_at).getTime() >= new Date(m.created_at).getTime())
    .map((x: any) => ({
      id: x.profiles?.id ?? x.profile_id,
      name: [x.profiles?.first_name, x.profiles?.last_name].filter(Boolean).join(' ') || x.profiles?.username || 'A’zo',
      photo: publicUrl(x.profiles?.photo_url),
      at: x.last_read_at,
    }));
  return { readers, total: others.length };
}

/** o'qildi — faqat o'zimning last_read_at'im yangilanadi */
async function read(me: any, body: any) {
  const roomId = String(body.roomId ?? '');
  if (!roomId) throw new HttpError(400, 'roomId kerak');
  await sb.from('chat_room_members')
    .update({ last_read_at: new Date().toISOString() })
    .eq('room_id', roomId).eq('profile_id', me.id);
  return { ok: true };
}

/* ---------------- so'rovnomalar ---------------- */
async function pollCreate(me: any, body: any) {
  if (!isStaff(me)) throw new HttpError(403, 'Faqat ustoz yaratadi');
  const question = String(body.question ?? '').trim();
  const options = (Array.isArray(body.options) ? body.options : [])
    .map((o: any) => String(o ?? '').trim()).filter(Boolean).slice(0, 6);
  if (!question) throw new HttpError(400, 'Savol kerak');
  if (options.length < 2) throw new HttpError(400, 'Kamida 2 ta variant kerak');
  const { data, error } = await sb.from('polls').insert({
    group_id: body.groupId || null, room_id: body.roomId || null,
    question, options, created_by: me.id,
  }).select().single();
  if (error) throw new HttpError(500, error.message);
  return data;
}

async function pollList(me: any, body: any) {
  const groupId = body.groupId ? String(body.groupId) : null;
  let q = sb.from('polls').select('*').order('created_at', { ascending: false }).limit(20);
  if (groupId) q = q.eq('group_id', groupId);
  const { data: polls } = await q;
  if (!polls?.length) return { polls: [] };
  const ids = polls.map((p: any) => p.id);
  const { data: votes } = await sb.from('poll_votes').select('poll_id, profile_id, choice').in('poll_id', ids);
  const list = polls.map((p: any) => {
    const mine = (votes ?? []).find((v: any) => v.poll_id === p.id && v.profile_id === me.id);
    const counts = (p.options ?? []).map((_: any, i: number) =>
      (votes ?? []).filter((v: any) => v.poll_id === p.id && v.choice === i).length);
    return {
      ...p,
      counts,
      total: (votes ?? []).filter((v: any) => v.poll_id === p.id).length,
      myChoice: mine ? mine.choice : null,
    };
  });
  return { polls: list };
}

async function pollVote(me: any, body: any) {
  const pollId = String(body.pollId ?? '');
  const choice = Number(body.choice);
  if (!pollId || Number.isNaN(choice)) throw new HttpError(400, 'pollId va choice kerak');
  const { data: poll } = await sb.from('polls').select('*').eq('id', pollId).maybeSingle();
  if (!poll) throw new HttpError(404, 'So‘rovnoma topilmadi');
  if (poll.is_closed) throw new HttpError(400, 'So‘rovnoma yopilgan');
  if (choice < 0 || choice >= (poll.options ?? []).length) throw new HttpError(400, 'Variant xato');
  const { error } = await sb.from('poll_votes')
    .upsert({ poll_id: pollId, profile_id: me.id, choice }, { onConflict: 'poll_id,profile_id' });
  if (error) throw new HttpError(500, error.message);
  return { ok: true, choice };
}

/** asosiy handler — loader shu funksiyani chaqiradi */
export default async function handle(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const body = await req.json().catch(() => ({}));
    const me = await auth(req, body);
    const map: Record<string, (me: any, body: any) => Promise<unknown>> = {
      chat_touch: touch, touch,
      chat_members: members, members,
      chat_react: react, react,
      chat_reactions: reactions, reactions,
      chat_seen: seen, seen,
      chat_edit: editMsg, edit: editMsg,
      chat_delete: delMsg, delete: delMsg,
      chat_seen_by: seenBy, seen_by: seenBy,
      chat_read: read, read,
      poll_create: pollCreate, poll_list: pollList, poll_vote: pollVote,
    };
    const fn = map[body.action as string];
    if (!fn) throw new HttpError(400, `Noma'lum action: ${body.action}`);
    return json({ ok: true, data: await fn(me, body) });
  } catch (e) {
    const err = e as HttpError;
    return json({ ok: false, error: err.message ?? 'Server xatosi' }, err.status ?? 500);
  }
}
