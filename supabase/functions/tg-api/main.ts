// Supabase Edge Function: tg-api
// Telegram initData (HMAC-SHA256) tekshiruvi + barcha biznes-logika.
// Barcha DB operatsiyalari service_role orqali (RLS chetlab o'tiladi), lekin
// har bir so'rov initData bilan tasdiqlanadi va rol bo'yicha cheklanadi.
import { createClient } from 'npm:@supabase/supabase-js@2';

export const version = 'v28';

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
const TRIAL_DAYS = Number(Deno.env.get('TRIAL_DAYS') ?? 7);
const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SUPABASE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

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
const hex = (buf: Uint8Array) => [...buf].map((b) => b.toString(16).padStart(2, '0')).join('');

async function verifyInitData(initData: string): Promise<{ tg: any; verified: boolean; variant?: string }> {
  const params = new URLSearchParams(initData);
  const userRaw = params.get('user');
  if (!userRaw) throw new HttpError(401, 'initData ichida user yo`q');
  const tg = JSON.parse(userRaw);

  if (!BOT_TOKEN) return { tg, verified: false }; // dev: BOT_TOKEN secret qo'shilgach majburiy bo'ladi

  const hash = params.get('hash') ?? '';
  const authDate = Number(params.get('auth_date') ?? 0);
  if (!hash) throw new HttpError(401, 'hash yo`q');
  if (Math.abs(Date.now() / 1000 - authDate) > 86400) throw new HttpError(401, 'initData muddati o`tgan');

  // Telegram: secret_key = HMAC_SHA256(key = "WebAppData", msg = bot_token)
  const secret = await sign(enc.encode('WebAppData'), BOT_TOKEN);

  const build = (skipSignature: boolean) =>
    [...params.entries()]
      .filter(([k]) => k !== 'hash' && !(skipSignature && k === 'signature'))
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([k, v]) => `${k}=${v}`)
      .join('\n');

  // ba'zi mijozlar `signature` maydonini qo'shadi — ikkala variantni ham qabul qilamiz
  for (const [variant, skipSignature] of [['standard', false], ['no-signature', true]] as [string, boolean][]) {
    if (hex(await sign(secret, build(skipSignature))) === hash) return { tg, verified: true, variant };
  }
  throw new HttpError(401, 'initData imzosi noto`g`ri');
}

/* ---------------- profil ---------------- */
async function upsertProfile(tg: any) {
  const { data: existing } = await sb.from('profiles').select('*').eq('telegram_id', tg.id).maybeSingle();
  const patch = {
    username: tg.username ?? null,
    first_name: tg.first_name ?? '',
    last_name: tg.last_name ?? null,
    photo_url: tg.photo_url ?? null,
    updated_at: new Date().toISOString(),
  };
  if (existing) {
    await sb.from('profiles').update(patch).eq('id', existing.id);
    return { ...existing, ...patch };
  }
  const { count } = await sb.from('profiles').select('id', { count: 'exact', head: true });
  const role = (count ?? 0) === 0 ? 'admin' : 'student'; // birinchi foydalanuvchi — admin
  const subEnd = new Date(Date.now() + TRIAL_DAYS * 864e5).toISOString();
  const { data: created, error } = await sb
    .from('profiles')
    .insert({ ...patch, telegram_id: tg.id, role, subscription_end: subEnd })
    .select()
    .single();
  if (error) throw new HttpError(500, error.message);
  await sb.from('audit_logs').insert({ actor_id: created.id, action: 'user_created', entity: 'profile', entity_id: created.id });
  return created;
}

const isAssistant = (me: any) => !!me?.assistant_of;
const requireStaff = (me: any) => {
  if (!['teacher', 'admin'].includes(me.role) && !isAssistant(me)) throw new HttpError(403, 'Ruxsat yo`q');
};
const requireAdmin = (me: any) => {
  if (me.role !== 'admin') throw new HttpError(403, 'Faqat admin');
};

/* ---------------- USTOZ ISH MAYDONI (tenant) ----------------
   Ustoz / uning yordamchisi (profiles.assistant_of) faqat o'z maydonini ko'radi:
   guruhlari, o'quvchilari, darslari, testlari. Admin — hammasini.
   `asUserId` — admin tanlagan ustoz kabineti (o'sha maydon doirasida ishlaydi). */
const ownerOf = (me: any) => String(me?.assistant_of ?? me?.id ?? '');
function scopeOwner(me: any, body: any): string | null {
  if (me.role === 'admin' && !isAssistant(me)) {
    return String(body?.asUserId ?? '').trim() || null;
  }
  return ownerOf(me);
}
async function ownedGroupIds(owner: string): Promise<string[]> {
  const { data } = await sb.from('groups').select('id').eq('teacher_id', owner);
  return (data ?? []).map((g: any) => String(g.id));
}
async function ownedStudentIds(owner: string): Promise<string[]> {
  const gids = await ownedGroupIds(owner);
  if (!gids.length) return [];
  const { data } = await sb.from('group_members').select('student_id').in('group_id', gids);
  return [...new Set((data ?? []).map((r: any) => String(r.student_id)))];
}
async function ownedLessonIds(owner: string): Promise<string[]> {
  const { data } = await sb.from('lessons').select('id').eq('teacher_id', owner);
  return (data ?? []).map((l: any) => String(l.id));
}

/* chek rasmini telegramga yuborish (multipart) */
async function sendReceiptPhoto(tgIds: number[], bytes: Uint8Array, mime: string, caption: string) {
  if (!BOT_TOKEN || !bytes.length) return;
  const ext = mime.includes('png') ? 'png' : mime.includes('webp') ? 'webp' : 'jpg';
  await Promise.all(tgIds.filter(Boolean).map(async (id) => {
    try {
      const form = new FormData();
      form.append('chat_id', String(id));
      form.append('caption', caption);
      form.append('parse_mode', 'HTML');
      form.append('photo', new Blob([bytes], { type: mime || 'image/jpeg' }), `chek.${ext}`);
      await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendPhoto`, { method: 'POST', body: form });
    } catch { /* rasm yuborilmasa matn baribir ketdi */ }
  }));
}

async function notify(tgIds: number[], text: string) {
  if (!BOT_TOKEN) return;
  await Promise.all(tgIds.filter(Boolean).map((id) =>
    fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: id, text, parse_mode: 'HTML' }),
    }).catch(() => null)
  ));
}
async function staffTelegramIds() {
  const { data } = await sb.from('profiles').select('telegram_id').in('role', ['teacher', 'admin']).eq('is_blocked', false);
  return (data ?? []).map((r: any) => r.telegram_id);
}
/** bitta ustoz maydonining xodimlari: ustozning o'zi + yordamchilari */
async function ownerStaffTelegramIds(owner: string | null): Promise<number[]> {
  if (!owner) return await staffTelegramIds();
  const { data } = await sb.from('profiles').select('telegram_id')
    .or(`id.eq.${owner},assistant_of.eq.${owner}`).eq('is_blocked', false);
  return (data ?? []).map((r: any) => Number(r.telegram_id)).filter(Boolean);
}

/* ---------------- yordamchilar ---------------- */
async function myCourseIds(me: any) {
  const { data } = await sb.from('group_members').select('groups(course_id)').eq('student_id', me.id);
  const ids = (data ?? []).map((r: any) => r.groups?.course_id).filter(Boolean);
  if (!ids.length) {
    const { data: c } = await sb.from('courses').select('id').eq('is_active', true).limit(1);
    return (c ?? []).map((r: any) => r.id);
  }
  return [...new Set(ids)];
}

function starsFor(score: number, max: number, onTime: boolean, late: boolean) {
  const pct = max > 0 ? (score / max) * 100 : 0;
  let s = pct >= 90 ? 3 : pct >= 75 ? 2 : pct > 0 ? 1 : 0;
  if (!onTime || late) s = Math.max(1, s - 1);
  return s;
}

async function uploadBase64(bucket: string, path: string, b64: string, mime: string) {
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  if (bytes.length > 40 * 1024 * 1024) throw new HttpError(413, 'Fayl hajmi 40MB dan oshmasligi kerak');
  const { error } = await sb.storage.from(bucket).upload(path, bytes, { contentType: mime, upsert: true });
  if (error) throw new HttpError(500, error.message);
  return path;
}
async function signed(bucket: string, path: string | null) {
  if (!path) return null;
  const { data } = await sb.storage.from(bucket).createSignedUrl(path, 3600);
  return data?.signedUrl ?? null;
}

/* ---------------- katalog + progress ---------------- */
async function actionCatalog(me: any) {
  const courseIds = await myCourseIds(me);
  const { data: mods } = await sb.from('modules').select('id,title,order_index,course_id').in('course_id', courseIds).order('order_index');
  const modIds = (mods ?? []).map((m: any) => m.id);
  const { data: lessons } = await sb
    .from('lessons')
    .select('id,module_id,title,description,video_url,pdf_url,page_url,order_index,duration_min,deadline_at,tasks(id,kind,title,deadline_at,max_score)')
    .in('module_id', modIds.length ? modIds : ['00000000-0000-0000-0000-000000000000'])
    .order('order_index');
  const { data: prog } = await sb.from('lesson_progress').select('*').eq('student_id', me.id);
  const { data: attempts } = await sb.from('test_attempts').select('test_id,status,tests(lesson_id)').eq('student_id', me.id);

  const progressByLesson = new Map((prog ?? []).map((p: any) => [p.lesson_id, p]));
  const passedByLesson = new Set(
    (attempts ?? []).filter((a: any) => ['submitted', 'auto_finished'].includes(a.status)).map((a: any) => a.tests?.lesson_id),
  );

  const ordered = [...(mods ?? [])].sort((a: any, b: any) => a.order_index - b.order_index);
  const flat = ordered.flatMap((m: any) => (lessons ?? []).filter((l: any) => l.module_id === m.id).sort((a: any, b: any) => a.order_index - b.order_index).map((l: any) => ({ ...l, module_title: m.title })));

  let prevCompleted = true;
  const out = flat.map((l: any, i: number) => {
    const p = progressByLesson.get(l.id);
    const completed = !!p?.completed;
    const unlocked = i === 0 ? true : prevCompleted;
    prevCompleted = completed;
    return {
      ...l,
      progress: p ?? null,
      tests_passed: passedByLesson.has(l.id) || !!p?.tests_passed,
      completed,
      unlocked,
      stars: p?.stars ?? 0,
      overdue: l.deadline_at ? new Date(l.deadline_at) < new Date() && !completed : false,
    };
  });
  const done = out.filter((l: any) => l.completed).length;
  return { lessons: out, total: out.length, completed: done };
}

async function lessonComplete(me: any, body: any) {
  const { lessonId } = body;
  const { data: lesson } = await sb.from('lessons').select('id,deadline_at,tasks(max_score,kind)').eq('id', lessonId).single();
  if (!lesson) throw new HttpError(404, 'Dars topilmadi');
  const { data: best } = await sb.from('test_attempts')
    .select('score,max_score').eq('student_id', me.id).in('status', ['submitted', 'auto_finished'])
    .order('score', { ascending: false }).limit(1).maybeSingle();
  const onTime = lesson.deadline_at ? new Date() <= new Date(lesson.deadline_at) : true;
  const score = best?.score ?? 0;
  const max = best?.max_score ?? 100;
  const stars = starsFor(score, max, onTime, false);
  const { data, error } = await sb.from('lesson_progress').upsert({
    student_id: me.id,
    lesson_id: lessonId,
    completed: true,
    completed_at: new Date().toISOString(),
    tasks_done: body.tasksDone ?? 1,
    tests_passed: body.testsPassed ?? false,
    watched_percent: Math.min(100, Math.max(0, body.watchedPercent ?? 100)),
    score, stars, on_time: onTime, updated_at: new Date().toISOString(),
  }, { onConflict: 'student_id,lesson_id' }).select().single();
  if (error) throw new HttpError(500, error.message);
  if (!onTime) {
    await sb.from('penalties').insert({
      student_id: me.id, kind: 'deadline', reason: 'Dars muddatidan kech topshirildi', points: 5,
    });
  }
  return data;
}

/* ---------------- jonli dars / davomat ---------------- */
async function liveList(me: any) {
  const { data: memberships } = await sb.from('group_members').select('group_id').eq('student_id', me.id);
  const gids = (memberships ?? []).map((m: any) => m.group_id);
  const { data: sessions } = await sb
    .from('live_sessions')
    .select('*')
    .in('group_id', gids.length ? gids : ['00000000-0000-0000-0000-000000000000'])
    .order('starts_at', { ascending: false }).limit(30);
  const { data: att } = await sb.from('attendance').select('*').eq('student_id', me.id);
  const attBy = new Map((att ?? []).map((a: any) => [a.live_session_id, a]));
  return (sessions ?? []).map((s: any) => ({ ...s, my_attendance: attBy.get(s.id) ?? null }));
}

async function liveJoin(me: any, body: any) {
  const { data: s } = await sb.from('live_sessions').select('*').eq('id', body.sessionId).single();
  if (!s) throw new HttpError(404, 'Jonli dars topilmadi');
  const now = new Date();
  const start = new Date(s.starts_at);
  const minutesLate = Math.max(0, Math.round((now.getTime() - start.getTime()) / 60000));
  if (minutesLate > s.late_window) throw new HttpError(400, 'Kirish oynasi yopilgan');
  await sb.from('attendance').upsert({
    live_session_id: s.id, student_id: me.id, joined_at: now.toISOString(),
    status: minutesLate <= s.present_window ? 'present' : 'late',
  }, { onConflict: 'live_session_id,student_id' });
  return { ok: true, minutesLate };
}

async function liveLeave(me: any, body: any) {
  const { data: s } = await sb.from('live_sessions').select('*').eq('id', body.sessionId).single();
  const { data: a } = await sb.from('attendance').select('*')
    .eq('live_session_id', body.sessionId).eq('student_id', me.id).maybeSingle();
  if (!s || !a?.joined_at) throw new HttpError(400, 'Davomat yozuvi yo`q');
  const minutes = Math.max(0, Math.round((Date.now() - new Date(a.joined_at).getTime()) / 60000));
  let status = a.status;
  let penalty = 0;
  if (minutes < s.min_attend_min) { status = 'absent'; penalty = 15; }
  else if (a.status === 'late') { penalty = 7; }
  await sb.from('attendance').update({
    left_at: new Date().toISOString(), duration_minutes: minutes, status, penalty_points: penalty,
  }).eq('id', a.id);
  if (penalty > 0) {
    await sb.from('penalties').insert({
      student_id: me.id, kind: 'attendance',
      reason: status === 'absent' ? `Davomat: ${minutes}/${s.min_attend_min} daqiqa` : 'Darsga kechikib kirdi',
      points: penalty,
    });
  }
  return { durationMinutes: minutes, status, penalty };
}

/* ---------------- ko'rinish (fon/uslub) ---------------- */
/** ko'rinish: admin belgilagan standart + foydalanuvchining o'z tanlovi */
async function lookGet(me: any) {
  const readSetting = async (key: string) => {
    try {
      const r = await fetch(`${SUPABASE_URL}/rest/v1/app_settings?key=eq.${key}&select=value&limit=1`, {
        headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, 'Content-Type': 'application/json' },
      });
      const j: any = await r.json();
      return j?.[0]?.value ?? null;
    } catch { return null; }
  };
  const def = await readSetting('default_look');
  return { default: def, mine: me.look_pref ?? null };
}

/** o'z ko'rinishini saqlash (profilga) */
async function lookSave(me: any, body: any) {
  const l = body?.look ?? {};
  const themes = ['aura-day', 'aura-night', 'royal', 'sand', 'mint'];
  const bgs = ['theme', 'madina', 'sea', 'waterfall', 'mountain', 'meadow', 'white', 'black', 'photo'];
  const dens = ['compact', 'normal', 'large'];
  const value = {
    theme: themes.includes(String(l.theme)) ? String(l.theme) : 'aura-night',
    bg: bgs.includes(String(l.bg)) ? String(l.bg) : 'theme',
    density: dens.includes(String(l.density)) ? String(l.density) : 'normal',
  };
  await sb.from('profiles').update({ look_pref: value, updated_at: new Date().toISOString() }).eq('id', me.id);
  return { ok: true, look: value };
}

/* ---------------- chat ---------------- */
async function broadcastRoom(roomId: string, payload: Record<string, unknown> = {}, event = 'msg') {
  // Realtime push (server tomondan) — mijozda polling zaxira sifatida qoladi
  try {
    const url = Deno.env.get('SUPABASE_URL')!;
    const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    await fetch(`${url}/realtime/v1/api/broadcast`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` },
      body: JSON.stringify({ messages: [{ topic: `room:${roomId}`, event, payload, private: false }] }),
    });
  } catch { /* realtime ixtiyoriy — polling zaxira bo'lib qoladi */ }
}

async function chatRooms(me: any) {
  const { data: memberships } = await sb.from('group_members').select('group_id').eq('student_id', me.id);
  const gids = (memberships ?? []).map((m: any) => m.group_id);
  if (me.role !== 'student') {
    /* yordamchi ham ustozining guruhlarini ko'radi */
    const { data: taught } = await sb.from('groups').select('id').eq('teacher_id', ownerOf(me));
    for (const g of taught ?? []) if (!gids.includes(g.id)) gids.push(g.id);
  }
  const { data: myRooms } = await sb.from('chat_room_members').select('room_id').eq('profile_id', me.id);
  const myRoomIds = (myRooms ?? []).map((r: any) => r.room_id);

  let q = sb.from('chat_rooms').select('id,kind,title,group_id,created_at').order('created_at');
  if (me.role !== 'admin') {
    const ors: string[] = [];
    if (gids.length) ors.push(`group_id.in.(${gids.join(',')})`);
    if (myRoomIds.length) ors.push(`id.in.(${myRoomIds.join(',')})`);
    if (!ors.length) return [];
    q = q.or(ors.join(','));
  }
  const { data: rooms0, error } = await q;
  if (error) throw new HttpError(500, error.message);
  const rooms = rooms0 ?? [];
  if (!rooms.length) return [];

  // oxirgi xabarlar + o'qilmaganlar — bitta so'rovda
  const { data: latest } = await sb.from('messages')
    .select('room_id,body,kind,created_at,sender_id')
    .in('room_id', rooms.map((r: any) => r.id))
    .order('created_at', { ascending: false });
  const lastBy = new Map<string, any>();
  const allBy = new Map<string, any[]>();
  for (const m of latest ?? []) {
    if (!lastBy.has(m.room_id)) lastBy.set(m.room_id, m);
    const arr = allBy.get(m.room_id) ?? [];
    arr.push(m);
    allBy.set(m.room_id, arr);
  }
  const { data: reads } = await sb.from('chat_room_members')
    .select('room_id,last_read_at').eq('profile_id', me.id).in('room_id', rooms.map((r: any) => r.id));
  const readBy = new Map<string, string>();
  for (const r of reads ?? []) readBy.set(r.room_id, r.last_read_at);

  return rooms.map((r: any) => {
    const lastRead = readBy.get(r.id);
    const unread = (allBy.get(r.id) ?? []).filter((m) =>
      !lastRead || new Date(m.created_at) > new Date(lastRead)).length;
    return { ...r, last_message: lastBy.get(r.id) ?? null, unread };
  });
}

async function chatMessages(me: any, body: any) {
  if (!body.roomId) throw new HttpError(400, 'roomId kerak');
  const { data: mem } = await sb.from('chat_room_members').select('room_id')
    .eq('room_id', body.roomId).eq('profile_id', me.id).maybeSingle();
  if (!mem && me.role === 'student') throw new HttpError(403, 'Bu chatga ruxsat yo`q');

  // Eslatma: `reply:messages!messages_reply_to_fkey(...)` self-embed PostgREST'da
  // PGRST200 xatosini beradi va butun xabarlar ro'yxati bo'sh qaytadi — javoblar
  // alohida so'rovda olinadi.
  const { data, error } = await sb.from('messages')
    .select('id,room_id,sender_id,kind,body,file_url,reply_to,created_at,profiles!messages_sender_id_fkey(first_name,last_name,role,photo_url)')
    .eq('room_id', body.roomId).order('created_at', { ascending: true }).limit(300);
  if (error) throw new HttpError(500, error.message);
  const rows = data ?? [];

  const replyIds = [...new Set(rows.map((m: any) => m.reply_to).filter(Boolean))] as string[];
  const replyMap = new Map<string, any>();
  if (replyIds.length) {
    const { data: reps } = await sb.from('messages').select('id,body,kind,sender_id').in('id', replyIds);
    for (const r of reps ?? []) replyMap.set(r.id, r);
  }

  return await Promise.all(rows.map(async (m: any) => ({
    ...m,
    reply: m.reply_to ? replyMap.get(m.reply_to) ?? null : null,
    file_url: m.file_url ? await signed('receipts', m.file_url) : null,
  })));
}

async function chatSend(me: any, body: any) {
  if (!body.roomId) throw new HttpError(400, 'roomId kerak');
  if (!body.body && !body.fileBase64) throw new HttpError(400, 'Xabar bo`sh');
  const kind = ['text', 'image', 'voice', 'video', 'file'].includes(body.kind) ? body.kind : 'text';
  let fileUrl: string | null = body.fileUrl ?? null;
  if (body.fileBase64) {
    const path = `${body.roomId}/${crypto.randomUUID()}`;
    await uploadBase64('receipts', `chat/${path}`, body.fileBase64, body.mime || 'application/octet-stream');
    fileUrl = `chat/${path}`;
  }
  const { data, error } = await sb.from('messages').insert({
    room_id: body.roomId, sender_id: me.id, kind,
    body: body.body ?? null, file_url: fileUrl, reply_to: body.replyTo ?? null,
  }).select().single();
  if (error) throw new HttpError(500, error.message);
  await sb.from('chat_room_members').upsert(
    { room_id: body.roomId, profile_id: me.id, last_read_at: new Date().toISOString() },
    { onConflict: 'room_id,profile_id' },
  );
  await broadcastRoom(body.roomId, { id: data.id, sender_id: me.id, kind, at: data.created_at });
  if (me.role === 'student') {
    const staff = await staffTelegramIds();
    await notify(staff, `💬 <b>${me.first_name}</b>: ${(body.body ?? kind).slice(0, 300)}`);
  }
  return { ...data, file_url: fileUrl ? await signed('receipts', fileUrl) : null, profiles: {
    first_name: me.first_name, last_name: me.last_name, role: me.role, photo_url: me.photo_url,
  } };
}

async function chatDelete(me: any, body: any) {
  if (!body.messageId) throw new HttpError(400, 'messageId kerak');
  const { data: msg } = await sb.from('messages').select('id,sender_id,room_id,file_url').eq('id', body.messageId).maybeSingle();
  if (!msg) throw new HttpError(404, 'Xabar topilmadi');
  if (msg.sender_id !== me.id && !['teacher', 'admin'].includes(me.role)) {
    throw new HttpError(403, 'Faqat o`z xabaringizni o`chirasiz');
  }
  const { error } = await sb.from('messages').delete().eq('id', body.messageId);
  if (error) throw new HttpError(500, error.message);
  if (msg.file_url) { try { await sb.storage.from('receipts').remove([msg.file_url]); } catch { /* fayl allaqachon yo'q */ } }
  await broadcastRoom(msg.room_id, { id: msg.id, deleted: true });
  return { ok: true };
}

async function chatRead(me: any, body: any) {
  await sb.from('chat_room_members').upsert(
    { room_id: body.roomId, profile_id: me.id, last_read_at: new Date().toISOString() },
    { onConflict: 'room_id,profile_id' },
  );
  return { ok: true };
}

/* ---------------- natijalar ---------------- */
async function results(me: any) {
  const cat = await actionCatalog(me);
  const { data: penalties } = await sb.from('penalties').select('*').eq('student_id', me.id).order('created_at', { ascending: false });
  const categories = ['total', 'tests', 'recitation', 'attendance'];
  const boards: any = {};
  /* USTOZ IZOLYATSIYASI: o'qituvchi/yordamchi FAQAT o'z o'quvchilari jadvalini ko'radi.
     Admin — hamma; o'quvchi — umumiy musobaqa (motivatsiya uchun). */
  const isTeacherLike = ['teacher'].includes(String(me.role ?? '')) || isAssistant(me);
  const scope = isTeacherLike ? await ownedStudentIds(ownerOf(me)) : null;
  const scopeSet = scope ? new Set(scope) : null;
  for (const c of categories) {
    let topRows: any[] = [];
    if (!scopeSet) {
      const { data } = await sb.from('v_leaderboard').select('student_id,score')
        .eq('category', c).order('score', { ascending: false }).limit(10);
      topRows = data ?? [];
    } else if (scopeSet.size) {
      const { data } = await sb.from('v_leaderboard').select('student_id,score')
        .eq('category', c).in('student_id', [...scopeSet]).order('score', { ascending: false }).limit(500);
      topRows = (data ?? []).slice(0, 10);
    }
    const topIds = (topRows ?? []).map((r: any) => r.student_id);
    const { data: topProfiles } = topIds.length
      ? await sb.from('profiles').select('id,first_name,last_name,photo_url').in('id', topIds)
      : { data: [] as any[] };
    const profMap = new Map((topProfiles ?? []).map((p: any) => [p.id, p]));
    const top = (topRows ?? []).map((r: any) => ({ ...r, profiles: profMap.get(r.student_id) ?? null }));
    const { data: mine } = await sb.from('v_leaderboard').select('score').eq('category', c).eq('student_id', me.id).maybeSingle();
    let rank: number | null = null;
    if (mine) {
      let q = sb.from('v_leaderboard').select('student_id', { count: 'exact', head: true })
        .eq('category', c).gt('score', mine.score);
      if (scopeSet) q = scopeSet.size ? q.in('student_id', [...scopeSet]) : q.in('student_id', ['00000000-0000-0000-0000-000000000000']);
      const { count } = await q;
      rank = (count ?? 0) + 1;
    }
    boards[c] = { top: top ?? [], my_score: mine?.score ?? 0, my_rank: rank };
  }
  const { data: recitations } = await sb.from('recitations').select('*').eq('student_id', me.id).order('created_at', { ascending: false });
  return {
    total: cat.total, completed: cat.completed,
    penalties: penalties ?? [],
    penalty_points: (penalties ?? []).filter((p: any) => !p.waived).reduce((s: number, p: any) => s + p.points, 0),
    leaderboard: boards,
    recitations: recitations ?? [],
  };
}

/* ---------------- moliya ---------------- */
/** to'lov kartasi (admin yuklagan) — app_settings dan o'qiymiz */
async function paymentCard(): Promise<string | null> {
  try {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/app_settings?key=eq.payment_card&select=value&limit=1`, {
      headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, 'Content-Type': 'application/json' },
    });
    const j: any = await r.json();
    return j?.[0]?.value?.dataUrl ?? null;
  } catch { return null; }
}

async function finance(me: any) {
  const [{ data: payments }, { data: course }] = await Promise.all([
    sb.from('payments').select('*').eq('student_id', me.id).order('created_at', { ascending: false }),
    sb.from('courses').select('price_uzs,subscription_days').eq('is_active', true).limit(1).maybeSingle(),
  ]);
  return {
    subscription_end: me.subscription_end,
    is_blocked: me.is_blocked,
    price_uzs: course?.price_uzs ?? 0,
    period_days: course?.subscription_days ?? 30,
    card: await paymentCard(),
    payments: payments ?? [],
  };
}

async function paymentReceipt(me: any, body: any) {
  let path: string | null = null;
  if (body.fileBase64) {
    path = await uploadBase64(
      'receipts', `${me.id}/${Date.now()}.${(body.mime ?? 'image/jpeg').split('/')[1] ?? 'jpg'}`,
      body.fileBase64, body.mime ?? 'image/jpeg',
    );
  }
  const { data, error } = await sb.from('payments').insert({
    student_id: me.id, amount_uzs: body.amount ?? 0,
    method: body.method ?? 'manual', receipt_url: path, status: 'pending', period_days: body.periodDays ?? 30,
  }).select().single();
  if (error) throw new HttpError(500, error.message);
  /* to'lov cheki — o'quvchi ustoziga + adminlarga boradi */
  let staff = await staffTelegramIds();
  try {
    const { data: gm } = await sb.from('group_members').select('groups(teacher_id)').eq('student_id', me.id).limit(5);
    const ownerIds = [...new Set((gm ?? []).map((r: any) => r.groups?.teacher_id).filter(Boolean))];
    if (ownerIds.length) {
      const { data: own } = await sb.from('profiles').select('telegram_id').in('id', ownerIds as string[]);
      const { data: asst } = await sb.from('profiles').select('telegram_id').in('assistant_of', ownerIds as string[]);
      const extra = [...(own ?? []), ...(asst ?? [])].map((p: any) => Number(p.telegram_id)).filter(Boolean);
      staff = [...new Set([...staff, ...extra])];
    }
  } catch { /* jim — asosiy ro'yxat qoladi */ }
  const caption =
    `🧾 <b>${me.first_name} ${me.last_name ?? ''}</b> to'lov cheki yubordi\n` +
    `💰 ${Number(body.amount ?? 0).toLocaleString('ru-RU')} so'm · ${body.periodDays ?? 30} kun` +
    (me.username ? `\n👤 @${me.username}` : '') +
    `\n✅ Tasdiqlash: Admin panel → To'lovlar`;
  if (body.fileBase64) {
    try {
      const bytes = Uint8Array.from(atob(body.fileBase64), (c) => c.charCodeAt(0));
      await sendReceiptPhoto(staff, bytes, body.mime ?? 'image/jpeg', caption);
    } catch {
      await notify(staff, caption); // rasm bo'lmasa matn
    }
  } else {
    await notify(staff, caption);
  }
  return data;
}

/* ---------------- savol-javob ---------------- */
/** ustoz/admin: kutilayotgan va barcha savol-javoblar */
async function qaList(me: any, body: any) {
  requireStaff(me);
  const owner = scopeOwner(me, body);
  let q = sb.from('qa_threads')
    .select('id,question,answer,status,created_at,answered_at,student_id,teacher_id,lesson_id,profiles!qa_threads_student_id_fkey(first_name,last_name,username,telegram_id),lessons(title,order_index)')
    .eq('status', body.status ?? 'pending')
    .order('created_at', { ascending: false })
    .limit(100);
  /* ustoz maydoni: faqat o'z o'quvchilari savollari */
  if (owner) {
    const ids = await ownedStudentIds(owner);
    if (!ids.length) return [];
    q = q.in('student_id', ids);
  }
  const { data } = await q;
  return data ?? [];
}

/** ustoz/admin: javob yozish — o'quvchiga Telegram orqali yetkaziladi */
async function qaAnswer(me: any, body: any) {
  requireStaff(me);
  const answer = String(body.answer ?? '').trim();
  if (!answer) throw new HttpError(400, 'Javob bo‘sh');
  const owner = scopeOwner(me, body);
  const { data: thread } = await sb.from('qa_threads')
    .select('id,student_id,question,status').eq('id', body.threadId).maybeSingle();
  if (!thread) throw new HttpError(404, 'Savol topilmadi');
  if (owner) {
    const ids = await ownedStudentIds(owner);
    if (!ids.includes(String(thread.student_id))) throw new HttpError(403, 'Bu savol boshqa ustoz o‘quvchisiniki');
  }
  if (thread.status === 'answered') throw new HttpError(400, 'Bu savolga allaqachon javob yozilgan');
  await sb.from('qa_threads').update({
    answer, status: 'answered', answered_at: new Date().toISOString(), teacher_id: me.id,
  }).eq('id', thread.id);
  const { data: prof } = await sb.from('profiles').select('telegram_id,first_name').eq('id', thread.student_id).maybeSingle();
  if (prof?.telegram_id && BOT_TOKEN) {
    await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: prof.telegram_id,
        text: `✅ <b>Savolingizga javob</b>\n\n❓ ${String(thread.question ?? '').slice(0, 500)}\n\n✔️ ${answer}`,
        parse_mode: 'HTML',
      }),
    }).catch(() => null);
  }
  await sb.from('audit_logs').insert({ actor_id: me.id, action: 'qa_answered', entity: 'qa_thread', entity_id: thread.id });
  return { ok: true };
}

/** o'quvchi: o'zining savol-javoblari */
async function qaMine(me: any) {
  const { data } = await sb.from('qa_threads')
    .select('id,question,answer,status,created_at,answered_at,lesson_id,lessons(title,order_index)')
    .eq('student_id', me.id)
    .order('created_at', { ascending: false })
    .limit(50);
  return data ?? [];
}

/* ---------------- topshiriqlar (o'quvchi yuborgan ovoz/rasm/matn) ----------------
   O'quvchi botga ovoz/rasm yuborib «topshiriq» deb yozadi → student_submissions.
   Ustoz o'z o'quvchilarining topshiriqlarini ko'radi va qabul/redo qiladi. */
async function submissionsList(me: any, body: any) {
  requireStaff(me);
  const owner = scopeOwner(me, body);
  const status = String(body.status ?? 'pending');
  let q = sb.from('student_submissions')
    .select('id,user_id,profile_id,lesson_id,kind,file_id,file_url,caption,text,status,review_note,score,created_at,reviewed_at,profile:profiles!student_submissions_profile_id_fkey(first_name,last_name,username)')
    .eq('status', status)
    .order('created_at', { ascending: false })
    .limit(100);
  if (owner) {
    const ids = await ownedStudentIds(owner);
    if (!ids.length) return [];
    q = q.in('profile_id', ids);
  }
  const { data } = await q;
  const rows: any[] = data ?? [];
  /* telegram file_id → havola (tg-file submissions rejimi orqali) */
  return rows.map((r: any) => ({
    ...r,
    file_url: r.file_url ?? (r.file_id ? `${SUPABASE_URL}/functions/v1/tg-file?id=${encodeURIComponent(r.id)}` : null),
  }));
}

async function submissionReview(me: any, body: any) {
  requireStaff(me);
  const status = String(body.status ?? '');
  if (!['accepted', 'redo'].includes(status)) throw new HttpError(400, 'Holat noto‘g‘ri');
  const owner = scopeOwner(me, body);
  const { data: row } = await sb.from('student_submissions').select('id,profile_id,status,kind').eq('id', body.id).maybeSingle();
  if (!row) throw new HttpError(404, 'Topshiriq topilmadi');
  if (owner) {
    const ids = await ownedStudentIds(owner);
    if (!ids.includes(String(row.profile_id ?? ''))) throw new HttpError(403, 'Bu topshiriq boshqa ustoz o‘quvchisiniki');
  }
  await sb.from('student_submissions').update({
    status, review_note: String(body.note ?? '').trim() || null,
    reviewed_by: me.telegram_id ?? null, reviewed_at: new Date().toISOString(),
  }).eq('id', row.id);
  /* o'quvchiga Telegram orqali xabar */
  const { data: prof } = await sb.from('profiles').select('telegram_id,first_name').eq('id', row.profile_id).maybeSingle();
  if (prof?.telegram_id && BOT_TOKEN) {
    const note = String(body.note ?? '').trim();
    const verdict = status === 'accepted' ? '✅ <b>Topshiriqingiz qabul qilindi</b>' : '↺ <b>Topshiriqni qayta ishlash kerak</b>';
    await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: prof.telegram_id,
        text: `${verdict}${note ? `\n\n💬 ${note}` : ''}`,
        parse_mode: 'HTML',
      }),
    }).catch(() => null);
  }
  await sb.from('audit_logs').insert({ actor_id: me.id, action: 'submission_' + status, entity: 'student_submission', entity_id: row.id });
  return { ok: true };
}

/* ---------------- testlar ---------------- */
async function testGet(me: any, body: any) {
  const { data: test } = await sb.from('tests').select('*, lessons(title)').eq('id', body.testId).single();
  if (!test) throw new HttpError(404, 'Test topilmadi');
  const { data: attempt } = await sb.from('test_attempts').select('*')
    .eq('test_id', body.testId).eq('student_id', me.id).order('attempt_no', { ascending: false }).limit(1).maybeSingle();
  const finished = attempt && ['submitted', 'auto_finished'].includes(attempt.status);
  const { data: qs } = await sb.from('questions').select('id,body,options,audio_url,order_index').eq('test_id', body.testId).order('order_index');
  return {
    test, attempt: attempt ?? null,
    questions: finished && me.role === 'student' ? [] : (qs ?? []),
    blocked: !!finished && me.role === 'student',
    last_score: finished ? { score: attempt.score, max: attempt.max_score } : null,
  };
}

async function testStart(me: any, body: any) {
  const { data: test } = await sb.from('tests').select('*, tasks(deadline_at)').eq('id', body.testId).single();
  if (!test?.is_active) throw new HttpError(400, 'Test faol emas');
  const { data: existing } = await sb.from('test_attempts').select('*').eq('test_id', body.testId).eq('student_id', me.id).order('attempt_no', { ascending: false }).limit(1).maybeSingle();
  if (existing && existing.status === 'in_progress') return existing;
  if (existing) throw new HttpError(400, 'Qayta topshirish uchun o`qituvchi ruxsati kerak');
  const { data, error } = await sb.from('test_attempts').insert({
    test_id: body.testId, student_id: me.id, attempt_no: 1, started_at: new Date().toISOString(), status: 'in_progress',
  }).select().single();
  if (error) throw new HttpError(500, error.message);
  return data;
}

async function testSubmit(me: any, body: any) {
  const { data: attempt } = await sb.from('test_attempts').select('*, tests(kind, duration_sec, lesson_id, tasks(deadline_at))').eq('id', body.attemptId).single();
  if (!attempt || attempt.student_id !== me.id) throw new HttpError(403, 'Ruxsat yo`q');
  if (attempt.status !== 'in_progress') throw new HttpError(400, 'Urinish yopilgan');
  const answers = body.answers ?? {};
  let score = 0;
  let max = 0;
  if (attempt.tests?.kind === 'html') {
    // HTML test: sahifa postMessage orqali natijani yuboradi (0..max)
    max = Math.max(1, Math.min(1000, Number(body.htmlMax ?? 100) || 100));
    score = Math.max(0, Math.min(max, Number(body.htmlScore ?? 0) || 0));
  } else {
    const { data: qs } = await sb.from('questions').select('id,correct_index,points').eq('test_id', attempt.test_id);
    for (const q of qs ?? []) {
      max += q.points ?? 1;
      if (Number(answers[q.id]) === q.correct_index) score += q.points ?? 1;
    }
  }
  const deadline = attempt.tests?.tasks?.deadline_at;
  const onTime = deadline ? new Date() <= new Date(deadline) : true;
  const autoFinished = !!body.autoFinished;
  const { data, error } = await sb.from('test_attempts').update({
    finished_at: new Date().toISOString(), score, max_score: max, answers,
    status: autoFinished ? 'auto_finished' : 'submitted',
  }).eq('id', attempt.id).select().single();
  if (error) throw new HttpError(500, error.message);

  const stars = starsFor(score, max, onTime, false);
  await sb.from('lesson_progress').upsert({
    student_id: me.id, lesson_id: attempt.tests.lesson_id, tests_passed: true, score, stars,
    on_time: onTime, tasks_done: 1, completed: true, completed_at: new Date().toISOString(),
    watched_percent: 100, updated_at: new Date().toISOString(),
  }, { onConflict: 'student_id,lesson_id' });
  if (!onTime) {
    await sb.from('penalties').insert({ student_id: me.id, kind: 'deadline', reason: 'Test muddatidan kech topshirildi', points: 5 });
  }
  if (autoFinished) {
    await sb.from('penalties').insert({ student_id: me.id, kind: 'proctoring', reason: 'Proktoring: 3 ogohlantirish', points: 20 });
    const staff = await staffTelegramIds();
    await notify(staff, `🚨 <b>${me.first_name}</b> proktoring qoidasini 3 marta buzdi (test avtomatik yakunlandi)`);
  }
  return { ...data, stars, onTime };
}

async function proctoringLog(me: any, body: any) {
  await sb.from('proctoring_logs').insert({
    attempt_id: body.attemptId ?? null, student_id: me.id, event: body.event, detail: body.detail ?? {},
  });
  if (!body.attemptId) return { warnings: 0 };
  const { data: a } = await sb.from('test_attempts').select('warnings').eq('id', body.attemptId).single();
  const warnings = (a?.warnings ?? 0) + 1;
  await sb.from('test_attempts').update({ warnings }).eq('id', body.attemptId);
  return { warnings, autoFinish: warnings >= 3 };
}

async function testReset(me: any, body: any) {
  requireStaff(me);
  const owner = scopeOwner(me, body);
  if (owner) {
    const ids = await ownedStudentIds(owner);
    if (!ids.includes(String(body.studentId))) throw new HttpError(403, 'Bu o‘quvchi sizning guruhingizda emas');
  }
  await sb.from('test_attempts').update({ status: 'reset' })
    .eq('test_id', body.testId).eq('student_id', body.studentId).in('status', ['submitted', 'auto_finished']);
  await sb.from('audit_logs').insert({ actor_id: me.id, action: 'test_reset', entity: 'test', entity_id: body.testId, meta: { studentId: body.studentId } });
  return { ok: true };
}

/* ---------------- yodlash (recitation) ---------------- */
async function recitationTasks(me: any) {
  const cat = await actionCatalog(me);
  const lessonIds = cat.lessons.filter((l: any) => l.unlocked).map((l: any) => l.id);
  const { data: tasks } = await sb.from('tasks').select('*, lessons(title)').eq('kind', 'recitation').in('lesson_id', lessonIds.length ? lessonIds : ['00000000-0000-0000-0000-000000000000']);
  const { data: mine } = await sb.from('recitations').select('*').eq('student_id', me.id).order('created_at', { ascending: false });
  return { tasks: tasks ?? [], mine: mine ?? [] };
}

async function recitationSubmit(me: any, body: any) {
  if (!body.videoBase64) throw new HttpError(400, 'Video yuborilmadi');
  const path = `${me.id}/${Date.now()}.webm`;
  await uploadBase64('recitations', path, body.videoBase64, body.mime ?? 'video/webm');
  const { data, error } = await sb.from('recitations').insert({
    task_id: body.taskId ?? null, lesson_id: body.lessonId ?? null, student_id: me.id,
    video_url: path, duration_sec: body.durationSec ?? 0, status: 'pending',
  }).select().single();
  if (error) throw new HttpError(500, error.message);
  const staff = await staffTelegramIds();
  await notify(staff, `🎬 <b>${me.first_name}</b> yodlash videosini yubordi — tekshiruv navbatida`);
  return data;
}

/* ---------------- o'qituvchi ---------------- */
async function teacherQueue(me: any, body: any) {
  requireStaff(me);
  const owner = scopeOwner(me, body);
  const sids = owner ? await ownedStudentIds(owner) : null;
  if (owner && !sids!.length) return { recitations: [], progress: [], proctoring: [], attempts: [] };

  let rq = sb.from('recitations')
    .select('*, profiles(first_name,last_name,photo_url), tasks(title)')
    .eq('status', 'pending').order('created_at').limit(50);
  if (sids) rq = rq.in('student_id', sids);
  const { data: recs } = await rq;
  const withUrls = await Promise.all((recs ?? []).map(async (r: any) => ({ ...r, video_url: await signed('recitations', r.video_url) })));

  let pq = sb.from('lesson_progress')
    .select('*, profiles(first_name,last_name), lessons(title)').order('updated_at', { ascending: false }).limit(50);
  if (sids) pq = pq.in('student_id', sids);
  const { data: progress } = await pq;

  let lq = sb.from('proctoring_logs')
    .select('*, profiles(first_name,last_name)').order('created_at', { ascending: false }).limit(50);
  if (sids) lq = lq.in('student_id', sids);
  const { data: logs } = await lq;

  let aq = sb.from('test_attempts')
    .select('id,status,score,max_score,finished_at,profiles(first_name,last_name),tests(title,id)')
    .in('status', ['submitted', 'auto_finished']).order('finished_at', { ascending: false }).limit(50);
  if (sids) aq = aq.in('student_id', sids);
  const { data: attempts } = await aq;
  return { recitations: withUrls, progress: progress ?? [], proctoring: logs ?? [], attempts: attempts ?? [] };
}

async function teacherReview(me: any, body: any) {
  requireStaff(me);
  const owner = scopeOwner(me, body);
  if (owner) {
    const { data: rec } = await sb.from('recitations').select('student_id').eq('id', body.recitationId).maybeSingle();
    if (!rec) throw new HttpError(404, 'Yozuv topilmadi');
    const ids = await ownedStudentIds(owner);
    if (!ids.includes(String(rec.student_id))) throw new HttpError(403, 'Bu yozuv boshqa ustoz o‘quvchisiniki');
  }
  const { data, error } = await sb.from('recitations').update({
    status: body.status ?? 'approved', score: body.score ?? null, stars: body.stars ?? null,
    feedback: body.feedback ?? null, reviewed_by: me.id, reviewed_at: new Date().toISOString(),
  }).eq('id', body.recitationId).select().single();
  if (error) throw new HttpError(500, error.message);
  const { data: student } = await sb.from('profiles').select('telegram_id').eq('id', data.student_id).single();
  await notify([student?.telegram_id], `✅ Yodlashingiz tekshirildi: ${body.score ?? 0} ball, ${body.stars ?? 0}★`);
  return data;
}

async function teacherSessions(me: any, body: any) {
  requireStaff(me);
  const owner = scopeOwner(me, body);
  let q = sb.from('live_sessions')
    .select('id,title,starts_at,duration_min,group_id,attendance(id,status,duration_minutes,penalty_points,student_id,profiles(first_name,last_name))')
    .order('starts_at', { ascending: false }).limit(20);
  if (owner) {
    const gids = await ownedGroupIds(owner);
    if (!gids.length) return [];
    q = q.in('group_id', gids);
  }
  const { data } = await q;
  return data ?? [];
}

async function teacherAttendance(me: any, body: any) {
  requireStaff(me);
  const owner = scopeOwner(me, body);
  if (owner) {
    const { data: s } = await sb.from('live_sessions').select('group_id').eq('id', body.sessionId).maybeSingle();
    const gids = await ownedGroupIds(owner);
    if (!s || !gids.includes(String(s.group_id))) throw new HttpError(403, 'Bu dars boshqa ustoz guruhiniki');
  }
  const { data } = await sb.from('attendance').select('*, profiles(first_name,last_name,telegram_id)').eq('live_session_id', body.sessionId);
  return data ?? [];
}

async function teacherWaive(me: any, body: any) {
  requireStaff(me);
  const owner = scopeOwner(me, body);
  if (owner) {
    const { data: att } = await sb.from('attendance').select('student_id, live_session_id').eq('id', body.attendanceId).maybeSingle();
    if (!att) throw new HttpError(404, 'Davomat topilmadi');
    const ids = await ownedStudentIds(owner);
    if (!ids.includes(String(att.student_id))) throw new HttpError(403, 'Bu yozuv boshqa ustoz o‘quvchisiniki');
  }
  await sb.from('attendance').update({ waived: true, penalty_points: 0 }).eq('id', body.attendanceId);
  await sb.from('penalties').update({ waived: true, waived_by: me.id })
    .eq('student_id', body.studentId).eq('kind', 'attendance').eq('waived', false);
  await sb.from('audit_logs').insert({ actor_id: me.id, action: 'penalty_waived', entity: 'attendance', entity_id: body.attendanceId });
  return { ok: true };
}

async function teacherLessons(me: any, body: any) {
  requireStaff(me);
  const owner = scopeOwner(me, body);
  let q = sb.from('lessons').select('*, tasks(id,kind,title,deadline_at)').order('order_index');
  if (owner) q = q.or(`teacher_id.eq.${owner},teacher_id.is.null`);
  const { data: lessons } = await q;
  return lessons ?? [];
}

/* ---------------- dars saqlash (tg-api zaxira yo'li) ----------------
   Asosiy yo'l — tg-admin `lesson_save`; bu yerdagi nusxa eski murojaatlar uchun. */
async function lessonSave(me: any, body: any) {
  requireStaff(me);
  const owner = scopeOwner(me, body);
  if (!body.title) throw new HttpError(400, 'Dars nomi kerak');
  const payload: any = {
    title: body.title,
    description: body.description ?? null,
    video_url: body.videoUrl || null,
    pdf_url: body.pdfUrl || null,
    duration_min: Number(body.durationMin ?? 0),
    deadline_at: body.deadlineAt ? new Date(body.deadlineAt).toISOString() : null,
    is_published: body.published !== false,
  };
  if (body.id) {
    const { data: own } = await sb.from('lessons').select('id,teacher_id').eq('id', body.id).maybeSingle();
    if (!own) throw new HttpError(404, 'Dars topilmadi');
    if (owner && own.teacher_id && own.teacher_id !== owner) throw new HttpError(403, 'Bu dars boshqa ustozniki');
    if (me.role !== 'admin' && own.teacher_id && own.teacher_id !== ownerOf(me)) throw new HttpError(403, 'Bu dars boshqa ustozniki');
    const { data, error } = await sb.from('lessons').update(payload).eq('id', body.id).select().single();
    if (error) throw new HttpError(500, error.message);
    await sb.from('audit_logs').insert({ actor_id: me.id, action: 'lesson_updated', entity: 'lesson', entity_id: body.id });
    return data;
  }
  let moduleId = body.moduleId as string | undefined;
  if (!moduleId) {
    let mq = sb.from('modules').select('id').order('order_index');
    if (owner) mq = mq.or(`teacher_id.eq.${owner},teacher_id.is.null`);
    const { data: mods } = await mq.limit(10);
    moduleId = (mods ?? [])[0]?.id;
  }
  if (!moduleId) throw new HttpError(400, 'Modul topilmadi');
  const { data: last } = await sb.from('lessons').select('order_index').eq('module_id', moduleId)
    .order('order_index', { ascending: false }).limit(1).maybeSingle();
  const { data, error } = await sb.from('lessons').insert({
    ...payload,
    module_id: moduleId,
    teacher_id: owner || body.teacherId || null,
    order_index: Number(body.orderIndex ?? ((last?.order_index ?? 0) + 1)),
  }).select().single();
  if (error) throw new HttpError(500, error.message);
  await sb.from('audit_logs').insert({ actor_id: me.id, action: 'lesson_created', entity: 'lesson', entity_id: data.id });
  return data;
}

/* ---------------- admin ---------------- */
async function adminUsers(me: any) {
  requireAdmin(me);
  const { data } = await sb.from('profiles').select('*').order('created_at', { ascending: false }).limit(200);
  return data ?? [];
}

async function adminSetRole(me: any, body: any) {
  requireAdmin(me);
  await sb.from('profiles').update({ role: body.role, updated_at: new Date().toISOString() }).eq('id', body.userId);
  await sb.from('audit_logs').insert({ actor_id: me.id, action: 'role_changed', entity: 'profile', entity_id: body.userId, meta: { role: body.role } });
  return { ok: true };
}

async function adminBlock(me: any, body: any) {
  requireAdmin(me);
  await sb.from('profiles').update({ is_blocked: !!body.blocked }).eq('id', body.userId);
  await sb.from('audit_logs').insert({ actor_id: me.id, action: body.blocked ? 'user_blocked' : 'user_unblocked', entity: 'profile', entity_id: body.userId });
  return { ok: true };
}

async function adminPayments(me: any) {
  requireAdmin(me);
  const { data } = await sb.from('payments').select('*, profiles(first_name,last_name,telegram_id)').order('created_at', { ascending: false }).limit(100);
  return await Promise.all((data ?? []).map(async (p: any) => ({ ...p, receipt_url: await signed('receipts', p.receipt_url) })));
}

async function adminPaymentReview(me: any, body: any) {
  requireAdmin(me);
  const { data: p } = await sb.from('payments').select('*').eq('id', body.paymentId).single();
  if (!p) throw new HttpError(404, 'To`lov topilmadi');
  await sb.from('payments').update({ status: body.status, reviewed_by: me.id, reviewed_at: new Date().toISOString() }).eq('id', p.id);
  if (body.status === 'approved') {
    const { data: prof } = await sb.from('profiles').select('subscription_end,telegram_id').eq('id', p.student_id).single();
    const base = prof?.subscription_end && new Date(prof.subscription_end) > new Date() ? new Date(prof.subscription_end) : new Date();
    const end = new Date(base.getTime() + (p.period_days ?? 30) * 864e5).toISOString();
    await sb.from('profiles').update({ subscription_end: end }).eq('id', p.student_id);
    await notify([prof?.telegram_id], `✅ To'lov tasdiqlandi. Obuna: ${new Date(end).toLocaleDateString('uz-UZ')} gacha`);
  } else {
    const { data: prof } = await sb.from('profiles').select('telegram_id').eq('id', p.student_id).single();
    await notify([prof?.telegram_id], `❌ To'lov cheki rad etildi. Iltimos qayta yuboring.`);
  }
  await sb.from('audit_logs').insert({ actor_id: me.id, action: 'payment_' + body.status, entity: 'payment', entity_id: p.id });
  return { ok: true };
}

async function adminAnalytics(me: any) {
  requireAdmin(me);
  const count = async (t: string, fn?: (q: any) => any) => {
    let q = sb.from(t).select('id', { count: 'exact', head: true });
    if (fn) q = fn(q);
    const { count: c } = await q;
    return c ?? 0;
  };
  const [users, students, teachers, lessons, attempts, recitPending, paymentsPending, live] = await Promise.all([
    count('profiles'), count('profiles', (q) => q.eq('role', 'student')),
    count('profiles', (q) => q.eq('role', 'teacher')), count('lessons'),
    count('test_attempts', (q) => q.in('status', ['submitted', 'auto_finished'])),
    count('recitations', (q) => q.eq('status', 'pending')),
    count('payments', (q) => q.eq('status', 'pending')), count('live_sessions'),
  ]);
  const { data: debtors } = await sb.from('profiles').select('id,first_name,last_name,telegram_id,subscription_end')
    .lt('subscription_end', new Date().toISOString()).order('subscription_end').limit(50);
  const { data: audit } = await sb.from('audit_logs').select('*, profiles(first_name,last_name)').order('created_at', { ascending: false }).limit(30);
  const { data: subjects } = await sb.from('groups').select('id,name,schedule,group_members(count)');
  return {
    stats: { users, students, teachers, lessons, attempts, recitPending, paymentsPending, live },
    debtors: debtors ?? [], audit: audit ?? [], groups: subjects ?? [],
  };
}

/* ---------------- router ---------------- */

/** asosiy handler — loader shu funksiyani chaqiradi */
export default async function handle(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const body = await req.json().catch(() => ({}));
    const initData = body.initData ?? req.headers.get('x-telegram-init-data') ?? '';
    if (!initData) throw new HttpError(401, 'initData yo`q — ilovani Telegram ichida oching');
    const { tg, verified, variant } = await verifyInitData(initData);
    const me = await upsertProfile(tg);
    const action = body.action as string;

    const map: Record<string, (me: any, body: any) => Promise<unknown>> = {
      me: async () => ({ profile: me, verified, variant }),
      catalog: actionCatalog,
      lesson_complete: lessonComplete,
      live_list: liveList,
      live_join: liveJoin,
      live_leave: liveLeave,
      chat_rooms: chatRooms,
      chat_messages: chatMessages,
      chat_send: chatSend,
      chat_read: chatRead,
      chat_delete: chatDelete,
      look_get: lookGet,
      look_save: lookSave,
      results,
      finance,
      payment_receipt: paymentReceipt,
      qa_list: qaList,
      qa_answer: qaAnswer,
      qa_mine: qaMine,
      submissions_list: submissionsList,
      submission_review: submissionReview,
      test_get: testGet,
      test_start: testStart,
      test_submit: testSubmit,
      test_reset: testReset,
      proctoring_log: proctoringLog,
      recitation_tasks: recitationTasks,
      recitation_submit: recitationSubmit,
      teacher_queue: teacherQueue,
      teacher_review: teacherReview,
      teacher_sessions: teacherSessions,
      teacher_attendance: teacherAttendance,
      teacher_waive: teacherWaive,
      teacher_lessons: teacherLessons,
      lesson_save: lessonSave,
      admin_users: adminUsers,
      admin_set_role: adminSetRole,
      admin_block: adminBlock,
      admin_payments: adminPayments,
      admin_payment_review: adminPaymentReview,
      admin_analytics: adminAnalytics,
    };
    const BLOCKED_ALLOWED = ['me', 'finance', 'payment_receipt', 'chat_rooms', 'chat_messages', 'chat_send', 'chat_read'];
    if (me.is_blocked && !BLOCKED_ALLOWED.includes(action)) {
      throw new HttpError(403, 'Obuna muddati tugagan — faqat moliya bo`limi ochiq');
    }
    const fn = map[action];
    if (!fn) throw new HttpError(400, `Noma'lum action: ${action}`);
    return json({ ok: true, data: await fn(me, body) });
  } catch (e) {
    const err = e as HttpError;
    return json({ ok: false, error: err.message ?? 'Server xatosi' }, err.status ?? 500);
  }
}
