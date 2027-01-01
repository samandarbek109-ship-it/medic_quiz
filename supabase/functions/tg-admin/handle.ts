// Supabase Edge Function: tg-admin
// Boshqaruv qatlami: admin/teacher amallari, guruhlar, dars CRUD, chat, obuna.
// tg-api bilan bir xil autentifikatsiya (Telegram initData HMAC-SHA256).
import { createClient } from 'npm:@supabase/supabase-js@2';

export const version = 'v5-tenant';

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

async function verifyInitData(initData: string): Promise<{ tg: any; verified: boolean }> {
  const params = new URLSearchParams(initData);
  const userRaw = params.get('user');
  if (!userRaw) throw new HttpError(401, 'initData ichida user yo`q');
  const tg = JSON.parse(userRaw);
  if (!BOT_TOKEN) return { tg, verified: false };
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
    if (hex(await sign(secret, build(skipSignature))) === hash) return { tg, verified: true };
  }
  throw new HttpError(401, 'initData imzosi noto`g`ri');
}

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
  const role = (count ?? 0) === 0 ? 'admin' : 'student';
  const subEnd = new Date(Date.now() + TRIAL_DAYS * 864e5).toISOString();
  const { data: created, error } = await sb
    .from('profiles')
    .insert({ ...patch, telegram_id: tg.id, role, subscription_end: subEnd })
    .select()
    .single();
  if (error) throw new HttpError(500, error.message);
  const { data: grp } = await sb.from('groups').select('id').eq('is_active', true).limit(1).maybeSingle();
  if (grp) {
    await sb.from('group_members').insert({ group_id: grp.id, student_id: created.id });
    const { data: room } = await sb.from('chat_rooms').select('id').eq('group_id', grp.id).limit(1).maybeSingle();
    if (room) await sb.from('chat_room_members').insert({ room_id: room.id, profile_id: created.id });
  }
  return created;
}

const isAssistant = (me: any) => !!me?.assistant_of;
const requireStaff = (me: any) => {
  if (!['teacher', 'admin'].includes(me.role) && !isAssistant(me)) {
    throw new HttpError(403, 'Ruxsat yo`q (o`qituvchi/admin kerak)');
  }
};
const requireAdmin = (me: any) => {
  if (me.role !== 'admin') throw new HttpError(403, 'Faqat admin uchun');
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

async function signed(bucket: string, path: string | null) {
  if (!path) return null;
  const { data } = await sb.storage.from(bucket).createSignedUrl(path, 3600);
  return data?.signedUrl ?? null;
}

/* ---------------- USTOZ ISH MAYDONI (tenant) ----------------
   Har bir ustoz — alohida ish maydoni: guruhlari, o'quvchilari, darslari,
   testlari, bo'limlari. Yordamchi (profiles.assistant_of) o'z ustozining
   maydonida ishlaydi. Admin hammasini ko'radi; `asUserId` bilan istalgan
   ustoz kabinetiga kiradi (o'sha maydon doirasida). */
const ownerOf = (me: any) => String(me?.assistant_of ?? me?.id ?? '');
function scopeOwner(me: any, body: any): string | null {
  if (me.role === 'admin') {
    const as = String(body?.asUserId ?? '').trim();
    return as || null;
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

const PLAN_KEYS = ['start', 'pro', 'business'];
const PLAN_DEFAULT: Record<string, { price_uzs: number; days: number }> = {
  start: { price_uzs: 49000, days: 30 },
  pro: { price_uzs: 99000, days: 30 },
  business: { price_uzs: 199000, days: 30 },
};

async function planPrices() {
  const { data } = await sb.from('plan_prices').select('plan,price_uzs,days');
  const out: Record<string, { price_uzs: number; days: number }> = { ...PLAN_DEFAULT };
  for (const r of data ?? []) {
    if (PLAN_KEYS.includes(String((r as any).plan))) {
      out[(r as any).plan] = { price_uzs: Number((r as any).price_uzs ?? 0), days: Number((r as any).days ?? 30) };
    }
  }
  return out;
}

/* ---------------- USTOZ STATISTIKASI (TolovCard uchun) ----------------
   Guruhlar / o'quvchilar / to'lagan va to'lamagan o'quvchilar / taxminiy daromad.
   Yordamchi o'z ustozining raqamlarini ko'radi. */
async function teacherStats(me: any, body: any) {
  requireStaff(me);
  const owner = scopeOwner(me, body);
  const { data: groups } = owner
    ? await sb.from('groups').select('id,name,group_members(student_id)').eq('teacher_id', owner)
    : await sb.from('groups').select('id,name,group_members(student_id)');
  const gids = (groups ?? []).map((g: any) => String(g.id));
  const studentIds = [...new Set((groups ?? []).flatMap((g: any) => (g.group_members ?? []).map((m: any) => String(m.student_id))))];
  let paid = 0, unpaid = 0, active = 0;
  let revenue = 0;
  if (studentIds.length) {
    const { data: profs } = await sb.from('profiles')
      .select('id,is_blocked,subscription_end,plan').in('id', studentIds).limit(5000);
    const now = Date.now();
    for (const pr of profs ?? []) {
      const end = (pr as any).subscription_end ? new Date((pr as any).subscription_end).getTime() : 0;
      const ok = end > now && !(pr as any).is_blocked;
      if (ok) { active += 1; paid += 1; } else unpaid += 1;
    }
    const { data: pays } = await sb.from('payments').select('amount_uzs')
      .in('student_id', studentIds).eq('status', 'approved').limit(5000);
    revenue = (pays ?? []).reduce((s: number, p: any) => s + Number(p.amount_uzs ?? 0), 0);
  }
  const course = await teacherCourseGet(me, body);
  return {
    groups: gids.length,
    total_students: studentIds.length,
    paid_students: paid,
    unpaid_students: unpaid,
    active_students: active,
    revenue,
    price_uzs: Number((course as any)?.price_uzs ?? 0),
  };
}

/* ---------------- YORDAMCHILAR (assistants) ----------------
   Ustoz o'z ish maydoniga yordamchi qo'shadi: yordamchi ustozning guruhlari,
   darslari, testlari va o'quvchilari bilan ishlaydi (ustoz kabineti huquqi). */
async function assistantsList(me: any, body: any) {
  requireStaff(me);
  const owner = scopeOwner(me, body);
  if (!owner) throw new HttpError(400, 'Ustoz tanlanmagan (asUserId kerak)');
  const { data } = await sb.from('profiles')
    .select('id,first_name,last_name,username,telegram_id,photo_url,role,created_at')
    .eq('assistant_of', owner).order('created_at');
  return data ?? [];
}

async function assistantAdd(me: any, body: any) {
  requireStaff(me);
  const owner = scopeOwner(me, body);
  if (!owner) throw new HttpError(400, 'Ustoz tanlanmagan (asUserId kerak)');
  const q = String(body.query ?? '').trim().replace(/^@/, '');
  if (!q) throw new HttpError(400, 'Telegram ID yoki @username kerak');
  const asNum = Number(q);
  let { data: target } = await sb.from('profiles')
    .select('id,role,first_name,last_name,username,telegram_id,assistant_of')
    .eq(Number.isFinite(asNum) && /^\d+$/.test(q) ? 'telegram_id' : 'username', Number.isFinite(asNum) && /^\d+$/.test(q) ? asNum : q)
    .maybeSingle();
  if (!target) throw new HttpError(404, 'Bunday foydalanuvchi topilmadi — avval botga /start yuborsin');
  if (target.id === owner) throw new HttpError(400, 'Bu ustozning o‘zi');
  if (target.role === 'admin') throw new HttpError(400, 'Adminni yordamchi qilib bo‘lmaydi');
  /* usta o'zi yordamchi bo'lolmaydi (maydon egasi aniq bo'lsin) */
  const { data: tOwned } = await sb.from('profiles').select('id').eq('assistant_of', target.id).limit(1).maybeSingle();
  if (tOwned) throw new HttpError(400, 'Bu foydalanuvchining o‘z yordamchilari bor — avval ularni chiqaring');
  if (target.assistant_of && target.assistant_of !== owner) throw new HttpError(400, 'Bu foydalanuvchi boshqa ustozning yordamchisi');
  const { data: updated, error } = await sb.from('profiles')
    .update({ assistant_of: owner, role: 'teacher', updated_at: new Date().toISOString() })
    .eq('id', target.id)
    .select('id,first_name,last_name,username,telegram_id,photo_url,role,assistant_of').single();
  if (error) throw new HttpError(500, error.message);
  await sb.from('audit_logs').insert({
    actor_id: me.id, action: 'assistant_added', entity: 'profile', entity_id: target.id, meta: { owner },
  });
  return updated;
}

async function assistantRemove(me: any, body: any) {
  requireStaff(me);
  const owner = scopeOwner(me, body);
  const userId = String(body.userId ?? '');
  if (!userId) throw new HttpError(400, 'userId kerak');
  const { data: target } = await sb.from('profiles').select('id,assistant_of,role').eq('id', userId).maybeSingle();
  if (!target) throw new HttpError(404, 'Foydalanuvchi topilmadi');
  if (owner && target.assistant_of !== owner) throw new HttpError(403, 'Bu sizning yordamchingiz emas');
  /* yordamchilikdan chiqarilgach — oddiy o'quvchi bo'lib qoladi (bo'sh ustoz kabineti qolmasin) */
  await sb.from('profiles')
    .update({ assistant_of: null, role: 'student', updated_at: new Date().toISOString() })
    .eq('id', userId);
  await sb.from('audit_logs').insert({ actor_id: me.id, action: 'assistant_removed', entity: 'profile', entity_id: userId });
  return { ok: true };
}

/** admin — ustozlar ro'yxati (kabinetga kirish / yordamchi boshqaruvi uchun) */
async function adminTeachers(me: any) {
  requireAdmin(me);
  const { data } = await sb.from('profiles')
    .select('id,first_name,last_name,username,photo_url,plan,subscription_end,assistant_of,teacher_token,is_blocked')
    .in('role', ['teacher', 'admin']).order('first_name');
  const ids = (data ?? []).map((t: any) => t.id);
  const { data: grps } = ids.length
    ? await sb.from('groups').select('teacher_id,group_members(student_id)').in('teacher_id', ids)
    : { data: [] as any[] };
  const students = new Set<string>();
  const groupsBy = new Map<string, number>();
  for (const g of grps ?? []) {
    groupsBy.set(String((g as any).teacher_id), (groupsBy.get(String((g as any).teacher_id)) ?? 0) + 1);
    for (const m of (g as any).group_members ?? []) students.add(String(m.student_id));
  }
  return (data ?? []).map((t: any) => ({ ...t, groups_count: groupsBy.get(t.id) ?? 0 }));
}

/* ---------------- FOYDALANUVCHILAR ---------------- */
async function adminUsers(me: any) {
  requireAdmin(me);
  const { data } = await sb.from('profiles').select('*').order('created_at', { ascending: false }).limit(500);
  const { data: gm } = await sb.from('group_members').select('student_id,groups(name)');
  const groupBy = new Map<string, string>();
  for (const row of gm ?? []) if (row.groups?.name) groupBy.set(row.student_id, row.groups.name);
  return (data ?? []).map((u: any) => ({ ...u, group_name: groupBy.get(u.id) ?? null }));
}

async function adminSetRole(me: any, body: any) {
  requireAdmin(me);
  if (!['student', 'teacher', 'admin'].includes(body.role)) throw new HttpError(400, 'Noto`g`ri rol');
  if (body.userId === me.id) throw new HttpError(400, 'O`z rolingizni o`zgartira olmaysiz');
  const { data: target } = await sb.from('profiles').select('role,telegram_id').eq('id', body.userId).single();
  if (!target) throw new HttpError(404, 'Foydalanuvchi topilmadi');
  if (target.role === 'admin' && body.role !== 'admin') {
    const { count } = await sb.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'admin');
    if ((count ?? 0) <= 1) throw new HttpError(400, 'Oxirgi adminni o`zgartirib bo`lmaydi');
  }
  await sb.from('profiles').update({ role: body.role, updated_at: new Date().toISOString() }).eq('id', body.userId);
  await sb.from('audit_logs').insert({ actor_id: me.id, action: 'role_changed', entity: 'profile', entity_id: body.userId, meta: { role: body.role } });
  await notify([target.telegram_id], `Sizning rolingiz o'zgardi: <b>${body.role}</b>`);
  return { ok: true };
}

async function adminBlock(me: any, body: any) {
  requireAdmin(me);
  if (body.userId === me.id) throw new HttpError(400, 'O`zingizni bloklay olmaysiz');
  await sb.from('profiles').update({ is_blocked: !!body.blocked }).eq('id', body.userId);
  await sb.from('audit_logs').insert({ actor_id: me.id, action: body.blocked ? 'user_blocked' : 'user_unblocked', entity: 'profile', entity_id: body.userId });
  return { ok: true };
}

async function subscriptionSet(me: any, body: any) {
  requireAdmin(me);
  const days = Number(body.days ?? 30);
  const { data: prof } = await sb.from('profiles').select('subscription_end,telegram_id').eq('id', body.userId).single();
  if (!prof) throw new HttpError(404, 'Foydalanuvchi topilmadi');
  /* days=0 → muddat o'zgarmaydi, faqat tarif almashadi */
  const keepEnd = days === 0 && prof.subscription_end;
  const base = body.reset || !(prof.subscription_end && new Date(prof.subscription_end) > new Date())
    ? new Date()
    : new Date(prof.subscription_end);
  const end = keepEnd ? String(prof.subscription_end) : new Date(base.getTime() + days * 864e5).toISOString();
  /* tarif: free | start | pro | business — ustozga sotiladigan obuna bosqichlari */
  const plan = ['free', 'start', 'pro', 'business'].includes(String(body.plan ?? ''))
    ? String(body.plan)
    : (days >= 365 ? 'business' : days >= 180 ? 'pro' : 'start');
  await sb.from('profiles').update({ subscription_end: end, is_blocked: false, plan }).eq('id', body.userId);
  await notify([prof.telegram_id], `Obuna yangilandi: <b>${plan.toUpperCase()}</b> · <b>${new Date(end).toLocaleDateString('uz-UZ')}</b> gacha`);
  await sb.from('audit_logs').insert({ actor_id: me.id, action: 'subscription_set', entity: 'profile', entity_id: body.userId, meta: { days, end } });
  return { ok: true, subscription_end: end, plan };
}

async function teacherStudents(me: any, body: any) {
  requireStaff(me);
  const owner = scopeOwner(me, body);
  if (!owner) {
    const { data } = await sb.from('profiles')
      .select('id,first_name,last_name,username,telegram_id,role,subscription_end,is_blocked,assistant_of')
      .order('first_name');
    return data ?? [];
  }
  const { data: groups } = await sb.from('groups')
    .select('id,name,group_members(profiles(id,first_name,last_name,username,telegram_id,role,assistant_of))')
    .eq('teacher_id', owner);
  const map = new Map<string, any>();
  for (const g of groups ?? []) {
    for (const m of g.group_members ?? []) {
      const pr = m.profiles;
      if (pr && !map.has(pr.id)) map.set(pr.id, { ...pr, group: g.name });
    }
  }
  return [...map.values()];
}

/* ---------------- GURUHLAR ---------------- */
async function groupsList(me: any, body: any) {
  requireStaff(me);
  // tenant izolyatsiya: ustoz (va yordamchisi) faqat o'z guruhlarini ko'radi,
  // admin — hammasini; `asUserId` bilan tanlangan ustoz maydonini ko'radi
  let q = sb.from('groups')
    .select('id,name,schedule,is_active,course_id,teacher_id,avatar,courses(title),teacher:profiles!groups_teacher_id_fkey(id,first_name,last_name),group_members(student_id,profiles(id,first_name,last_name,username,assistant_of))')
    .order('name');
  const owner = scopeOwner(me, body);
  if (owner) q = q.eq('teacher_id', owner);
  const { data } = await q;
  return data ?? [];
}

async function groupSave(me: any, body: any) {
  requireStaff(me);
  if (!body.name) throw new HttpError(400, 'Guruh nomi kerak');
  // ustoz faqat o'z guruhlarini boshqaradi — teacher_id o'ziga (yoki maydon egasiga) yoziladi
  const owner = scopeOwner(me, body);
  const teacherId = me.role === 'admin' ? (owner || body.teacherId || null) : ownerOf(me);
  const payload = {
    name: body.name,
    course_id: body.courseId || null,
    teacher_id: teacherId,
    schedule: body.schedule ?? null,
    avatar: body.avatar ?? null,
  };
  if (body.id) {
    if (me.role !== 'admin') {
      const { data: own } = await sb.from('groups').select('id,teacher_id').eq('id', body.id).maybeSingle();
      if (!own || (own.teacher_id && own.teacher_id !== ownerOf(me))) throw new HttpError(403, 'Bu guruh boshqa ustozniki');
    }
    const { data, error } = await sb.from('groups').update(payload).eq('id', body.id).select().single();
    if (error) throw new HttpError(500, error.message);
    await sb.from('audit_logs').insert({ actor_id: me.id, action: 'group_updated', entity: 'group', entity_id: body.id });
    return data;
  }
  const { data, error } = await sb.from('groups').insert(payload).select().single();
  if (error) throw new HttpError(500, error.message);
  await sb.from('chat_rooms').insert({ kind: 'group', group_id: data.id, title: `${body.name} — umumiy chat` });
  await sb.from('audit_logs').insert({ actor_id: me.id, action: 'group_created', entity: 'group', entity_id: data.id });
  return data;
}

async function groupMembersSet(me: any, body: any) {
  requireStaff(me);
  if (me.role !== 'admin') {
    const { data: own } = await sb.from('groups').select('id,teacher_id').eq('id', body.groupId).maybeSingle();
    if (!own || (own.teacher_id && own.teacher_id !== ownerOf(me))) throw new HttpError(403, 'Bu guruh boshqa ustozniki');
  }
  const ids: string[] = body.studentIds ?? [];
  await sb.from('group_members').delete().eq('group_id', body.groupId);
  if (ids.length) {
    const { error } = await sb.from('group_members').insert(ids.map((id) => ({ group_id: body.groupId, student_id: id })));
    if (error) throw new HttpError(500, error.message);
  }
  const { data: room } = await sb.from('chat_rooms').select('id').eq('group_id', body.groupId).maybeSingle();
  if (room) {
    await sb.from('chat_room_members').delete().eq('room_id', room.id);
    if (ids.length) await sb.from('chat_room_members').insert(ids.map((id) => ({ room_id: room.id, profile_id: id })));
  }
  await sb.from('audit_logs').insert({ actor_id: me.id, action: 'group_members_updated', entity: 'group', entity_id: body.groupId, meta: { count: ids.length } });
  return { ok: true, count: ids.length };
}

/** guruhdan chiqish — o'quvchi/ustoz guruhdan chiqadi (chat ham yo'qoladi) */
async function groupLeave(me: any, body: any) {
  const gid = String(body.groupId ?? '');
  if (!gid) throw new HttpError(400, 'groupId kerak');
  const { data: grp } = await sb.from('groups').select('id,teacher_id').eq('id', gid).maybeSingle();
  if (!grp) throw new HttpError(404, 'Guruh topilmadi');
  // ustoz o'z guruhidan chiqa olmaydi (admin bo'lsa mumkin)
  if (grp.teacher_id && grp.teacher_id !== me.id && grp.teacher_id !== ownerOf(me) && me.role !== 'admin') {
    throw new HttpError(403, 'Ustoz o‘z guruhidan chiqa olmaydi');
  }
  await sb.from('group_members').delete().eq('group_id', gid).eq('student_id', me.id);
  await sb.from('chat_rooms').delete().eq('group_id', gid).eq('kind', 'group').eq('title', `${grp.teacher_id ?? 'guruh'} — umumiy chat`).catch(() => null);
  const { data: room } = await sb.from('chat_rooms').select('id').eq('group_id', gid).limit(1).maybeSingle();
  if (room) await sb.from('chat_room_members').delete().eq('room_id', room.id).eq('profile_id', me.id);
  await sb.from('audit_logs').insert({ actor_id: me.id, action: 'group_left', entity: 'group', entity_id: gid });
  return { ok: true };
}

/* ---------------- USTOZ: shaxsiy sozlamalar ---------------- */
/** ustozning kurs narxi — uning guruhlariga biriktirilgan kurs (yoki faol kurs) */
async function teacherCourseGet(me: any, body: any) {
  requireStaff(me);
  const owner = scopeOwner(me, body);
  let courseId: string | null = null;
  if (owner) {
    const { data: g } = await sb.from('groups').select('course_id').eq('teacher_id', owner)
      .not('course_id', 'is', null).limit(1).maybeSingle();
    courseId = g?.course_id ?? null;
  }
  if (!courseId) {
    const { data: c } = await sb.from('courses').select('id').eq('is_active', true).order('created_at').limit(1).maybeSingle();
    courseId = c?.id ?? null;
  }
  if (!courseId) return { course_id: null, title: '', price_uzs: 0 };
  const { data: c } = await sb.from('courses').select('id,title,price_uzs').eq('id', courseId).maybeSingle();
  return { course_id: c?.id ?? null, title: c?.title ?? '', price_uzs: Number(c?.price_uzs ?? 0) };
}

async function teacherCourseSet(me: any, body: any) {
  requireStaff(me);
  const owner = scopeOwner(me, body);
  const price = Math.max(0, Math.round(Number(body.price_uzs ?? 0)));
  if (owner) {
    // ustoz faqat o'z kursining narxini o'zgartira oladi
    const { data: g } = await sb.from('groups').select('course_id').eq('teacher_id', owner)
      .not('course_id', 'is', null).limit(1).maybeSingle();
    const courseId = g?.course_id ?? body.courseId;
    if (!courseId) throw new HttpError(400, 'Kurs topilmadi — avval guruh yarating');
    const { data: c } = await sb.from('courses').select('id').eq('id', courseId).maybeSingle();
    if (!c) throw new HttpError(404, 'Kurs topilmadi');
    await sb.from('courses').update({ price_uzs: price }).eq('id', courseId);
  } else {
    const courseId = body.courseId;
    if (!courseId) throw new HttpError(400, 'courseId kerak');
    await sb.from('courses').update({ price_uzs: price }).eq('id', courseId);
  }
  await sb.from('audit_logs').insert({ actor_id: me.id, action: 'course_price_set', entity: 'course', entity_id: body.courseId ?? null, meta: { price_uzs: price } });
  return { ok: true, price_uzs: price };
}

/** ustozning shaxsiy havolasi (o'z talabalarini qo'shish uchun) */
async function teacherLinkGet(me: any, body: any) {
  requireStaff(me);
  // havola doim ish maydoni egasiga tegishli (yordamchi bo'lsa — ustoziga)
  const ownerId = scopeOwner(me, body) || ownerOf(me);
  const { data: owner } = await sb.from('profiles').select('id,teacher_token').eq('id', ownerId).maybeSingle();
  let token = String(owner?.teacher_token ?? '').trim();
  if (!token) {
    token = 't_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
    await sb.from('profiles').update({ teacher_token: token }).eq('id', ownerId);
  }
  const appUrl = Deno.env.get('WEBAPP_URL') ?? '';
  const link = appUrl ? `${appUrl.replace(/\/$/, '')}/?invite=${token}` : `/?invite=${token}`;
  return { token, link };
}

/** admin — muayyan ustozning shaxsiy havolasini olar (yangi ustoz qilganda) */
async function adminTeacherLink(me: any, body: any) {
  requireAdmin(me);
  const { data: t } = await sb.from('profiles').select('id,teacher_token,first_name,last_name').eq('id', body.userId).maybeSingle();
  if (!t) throw new HttpError(404, 'Ustoz topilmadi');
  let token = String(t.teacher_token ?? '').trim();
  if (!token) {
    token = 't_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
    await sb.from('profiles').update({ teacher_token: token }).eq('id', t.id);
  }
  const appUrl = Deno.env.get('WEBAPP_URL') ?? '';
  const link = appUrl ? `${appUrl.replace(/\/$/, '')}/?invite=${token}` : `/?invite=${token}`;
  return { token, link, name: `${t.first_name} ${t.last_name}`.trim() };
}

/** havola bilan kelgan o'quvchi — ustozning guruhiga qo'shiladi */
async function inviteJoin(me: any, body: any) {
  const token = String(body.token ?? '').trim();
  if (!token) throw new HttpError(400, 'Havola topilmadi');
  const { data: tokenOwner } = await sb.from('profiles')
    .select('id,role,first_name,last_name,assistant_of').eq('teacher_token', token).maybeSingle();
  const valid = tokenOwner && (tokenOwner.role === 'teacher' || tokenOwner.role === 'admin' || !!tokenOwner.assistant_of);
  if (!valid) throw new HttpError(404, 'Havola faol emas — ustoz bilan bog‘laning');
  /* yordamchi havolasi — o'quvchi ustozning guruhiga qo'shiladi */
  const ownerId = tokenOwner!.assistant_of ?? tokenOwner!.id;
  const { data: teacher } = ownerId === tokenOwner!.id
    ? { data: tokenOwner }
    : await sb.from('profiles').select('id,role,first_name,last_name').eq('id', ownerId).maybeSingle();
  if (!teacher) throw new HttpError(404, 'Havola faol emas — ustoz bilan bog‘laning');
  let groupId: string | null = null;
  const { data: g } = await sb.from('groups').select('id').eq('teacher_id', teacher.id).order('created_at').limit(1).maybeSingle();
  if (g) {
    groupId = g.id;
  } else {
    const { data: ng } = await sb.from('groups').insert({ name: `${teacher.first_name} — guruh`, teacher_id: teacher.id }).select('id').single();
    groupId = ng.id;
    await sb.from('chat_rooms').insert({ kind: 'group', group_id: groupId, title: `${teacher.first_name} — umumiy chat` });
  }
  const { error } = await sb.from('group_members').upsert({ group_id: groupId, student_id: me.id }, { onConflict: 'group_id,student_id' });
  if (error) throw new HttpError(500, error.message);
  const { data: room } = await sb.from('chat_rooms').select('id').eq('group_id', groupId).maybeSingle();
  if (room) await sb.from('chat_room_members').upsert({ room_id: room.id, profile_id: me.id }, { onConflict: 'room_id,profile_id' }).catch(() => null);
  return { ok: true, group: groupId, teacher: `${teacher.first_name} ${teacher.last_name}`.trim() };
}

/* ---------------- DARSLAR ---------------- */
async function modulesList(me: any, body: any) {
  requireStaff(me);
  let q = sb.from('modules').select('id,title,order_index,course_id,teacher_id,courses(title)').order('order_index');
  const owner = scopeOwner(me, body);
  // ustoz o'z bo'limlarini + umumiy (teacher_id null) bo'limlarni ko'radi
  if (owner) q = q.or(`teacher_id.eq.${owner},teacher_id.is.null`);
  const { data } = await q;
  return data ?? [];
}

async function teacherLessons(me: any, body: any) {
  requireStaff(me);
  let q = sb.from('lessons')
    .select('id,module_id,title,description,video_url,pdf_url,order_index,duration_min,deadline_at,is_published,teacher_id,modules(title),tasks(id,kind,title,deadline_at,max_score)')
    .order('order_index');
  // tenant izolyatsiya: ustoz faqat o'z darsini + umumiy (admin) darslarni ko'radi, admin — hammasini
  const owner = scopeOwner(me, body);
  if (owner) q = q.or(`teacher_id.eq.${owner},teacher_id.is.null`);
  const { data } = await q;
  return data ?? [];
}

async function upsertTask(lessonId: string, task: any) {
  if (!task?.title) return;
  const payload: any = {
    lesson_id: lessonId,
    kind: ['task', 'test', 'recitation'].includes(task.kind) ? task.kind : 'task',
    title: task.title,
    description: task.description ?? null,
    deadline_at: task.deadlineAt ? new Date(task.deadlineAt).toISOString() : null,
    max_score: Number(task.maxScore ?? 100),
  };
  if (task.id) await sb.from('tasks').update(payload).eq('id', task.id);
  else await sb.from('tasks').insert(payload);
}

async function lessonSave(me: any, body: any) {
  requireStaff(me);
  const owner = scopeOwner(me, body);
  if (me.role !== 'admin' && body.id) {
    const { data: own } = await sb.from('lessons').select('id,teacher_id').eq('id', body.id).maybeSingle();
    if (!own) throw new HttpError(404, 'Dars topilmadi');
    if (own.teacher_id && own.teacher_id !== ownerOf(me)) throw new HttpError(403, 'Bu dars boshqa ustozniki');
  }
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
    const { data, error } = await sb.from('lessons').update(payload).eq('id', body.id).select().single();
    if (error) throw new HttpError(500, error.message);
    if (body.task) await upsertTask(body.id, body.task);
    await sb.from('audit_logs').insert({ actor_id: me.id, action: 'lesson_updated', entity: 'lesson', entity_id: body.id });
    return data;
  }
  let moduleId = body.moduleId as string | undefined;
  if (owner && moduleId) {
    const { data: mod } = await sb.from('modules').select('id,teacher_id').eq('id', moduleId).maybeSingle();
    if (!mod) throw new HttpError(404, 'Bo`lim topilmadi');
    if (mod.teacher_id && mod.teacher_id !== owner) throw new HttpError(403, 'Bu bo`lim boshqa ustozniki');
  }
  if (!moduleId) {
    let mq = sb.from('modules').select('id,teacher_id').order('order_index');
    if (owner) mq = mq.or(`teacher_id.eq.${owner},teacher_id.is.null`);
    const { data: mods } = await mq.limit(20);
    moduleId = (mods ?? [])[0]?.id;
  }
  if (!moduleId) throw new HttpError(400, 'Modul topilmadi');
  const { data: last } = await sb.from('lessons').select('order_index').eq('module_id', moduleId)
    .order('order_index', { ascending: false }).limit(1).maybeSingle();
  const { data, error } = await sb.from('lessons').insert({
    ...payload,
    module_id: moduleId,
    teacher_id: me.role === 'admin' ? (owner || body.teacherId || null) : ownerOf(me),
    order_index: Number(body.orderIndex ?? ((last?.order_index ?? 0) + 1)),
  }).select().single();
  if (error) throw new HttpError(500, error.message);
  if (body.task) await upsertTask(data.id, body.task);
  await sb.from('audit_logs').insert({ actor_id: me.id, action: 'lesson_created', entity: 'lesson', entity_id: data.id });
  /* XABAR: faqat shu darsning o'quvchilari — ustozning guruhlari (yoki admin
     umumiy dars yaratgan bo'lsa — hamma). Boshqa ustoz o'quvchilariga xabar bormaydi. */
  const lessonOwner = me.role === 'admin' ? (owner || null) : ownerOf(me);
  let tgIds: number[] = [];
  if (lessonOwner) {
    const sids = await ownedStudentIds(lessonOwner);
    if (sids.length) {
      const { data: sp } = await sb.from('profiles').select('telegram_id').in('id', sids).eq('is_blocked', false);
      tgIds = (sp ?? []).map((x: any) => Number(x.telegram_id)).filter(Boolean);
    }
  } else {
    const { data: students } = await sb.from('profiles').select('telegram_id').eq('role', 'student').eq('is_blocked', false);
    tgIds = (students ?? []).map((x: any) => Number(x.telegram_id)).filter(Boolean);
  }
  if (tgIds.length) await notify(tgIds, `Yangi dars qo'shildi: <b>${body.title}</b>`);
  return data;
}

async function lessonDelete(me: any, body: any) {
  requireStaff(me);
  if (me.role !== 'admin') {
    const { data: own } = await sb.from('lessons').select('id,teacher_id').eq('id', body.id).maybeSingle();
    if (!own || (own.teacher_id && own.teacher_id !== ownerOf(me))) throw new HttpError(403, 'Ruxsat yo`q');
  }
  const { error } = await sb.from('lessons').delete().eq('id', body.id);
  if (error) throw new HttpError(500, error.message);
  await sb.from('audit_logs').insert({ actor_id: me.id, action: 'lesson_deleted', entity: 'lesson', entity_id: body.id });
  return { ok: true };
}

/* ---------------- MOLIYA ---------------- */
async function adminPayments(me: any) {
  requireAdmin(me);
  const { data } = await sb.from('payments')
    .select('*, profiles(first_name,last_name,telegram_id,subscription_end)')
    .order('created_at', { ascending: false }).limit(200);
  return await Promise.all((data ?? []).map(async (p: any) => ({ ...p, receipt_url: await signed('receipts', p.receipt_url) })));
}

async function adminPaymentReview(me: any, body: any) {
  requireAdmin(me);
  const { data: p } = await sb.from('payments').select('*').eq('id', body.paymentId).single();
  if (!p) throw new HttpError(404, 'To`lov topilmadi');
  await sb.from('payments').update({ status: body.status, reviewed_by: me.id, reviewed_at: new Date().toISOString() }).eq('id', p.id);
  const { data: prof } = await sb.from('profiles').select('subscription_end,telegram_id').eq('id', p.student_id).single();
  if (body.status === 'approved') {
    const base = prof?.subscription_end && new Date(prof.subscription_end) > new Date() ? new Date(prof.subscription_end) : new Date();
    const end = new Date(base.getTime() + (p.period_days ?? 30) * 864e5).toISOString();
    await sb.from('profiles').update({ subscription_end: end, is_blocked: false }).eq('id', p.student_id);
    await notify([prof?.telegram_id], `To'lov tasdiqlandi ✅\nObuna: <b>${new Date(end).toLocaleDateString('uz-UZ')}</b> gacha`);
  } else {
    await notify([prof?.telegram_id], 'To`lov cheki rad etildi. Iltimos qayta yuboring.');
  }
  await sb.from('audit_logs').insert({ actor_id: me.id, action: 'payment_' + body.status, entity: 'payment', entity_id: p.id });
  return { ok: true };
}

/* ---------------- CHAT ---------------- */
async function chatRooms(me: any, body: any) {
  const { data: memberships } = me.role === 'student'
    ? await sb.from('group_members').select('group_id').eq('student_id', me.id)
    : { data: [] as any[] };
  const gids: string[] = (memberships ?? []).map((m: any) => m.group_id);
  // ustoz/yordamchi — faqat o'z guruhlari xonalari; admin hammasini ko'radi
  const owner = scopeOwner(me, body);
  if (me.role !== 'student' && owner) {
    const ids = await ownedGroupIds(owner);
    for (const g of ids) if (!gids.includes(g)) gids.push(g);
  }
  let q = sb.from('chat_rooms').select('id,kind,title,group_id,created_at');
  if (me.role === 'student' && gids.length) q = q.or(`group_id.in.(${gids.join(',')}),kind.eq.dm`);
  else if (owner && gids.length) q = q.or(`group_id.in.(${gids.join(',')}),kind.eq.dm`);
  else if (owner && !gids.length) q = q.eq('kind', 'dm');
  const { data: rooms0 } = await q;
  const out: any[] = [];
  for (const r of rooms0 ?? []) {
    const { data: mem } = await sb.from('chat_room_members').select('last_read_at')
      .eq('room_id', r.id).eq('profile_id', me.id).maybeSingle();
    if (r.kind === 'dm' && me.role !== 'admin' && !mem) continue;
    const { data: last } = await sb.from('messages').select('body,kind,created_at,sender_id')
      .eq('room_id', r.id).order('created_at', { ascending: false }).limit(1).maybeSingle();
    const { count } = await sb.from('messages').select('id', { count: 'exact', head: true })
      .eq('room_id', r.id).gt('created_at', mem?.last_read_at ?? '1970-01-01');
    out.push({ ...r, last_message: last ?? null, unread: count ?? 0 });
  }
  return out;
}

async function chatDmOpen(me: any, body: any) {
  const otherId = body.userId;
  if (!otherId) throw new HttpError(400, 'userId kerak');
  const { data: other } = await sb.from('profiles').select('id,first_name,last_name,role').eq('id', otherId).single();
  if (!other) throw new HttpError(404, 'Foydalanuvchi topilmadi');
  if (other.id === me.id) throw new HttpError(400, 'O`zingizga yozolmaysiz');
  if (me.role === 'student' && !['teacher', 'admin'].includes(other.role)) {
    throw new HttpError(403, 'O`quvchilar bir-biriga yoza olmaydi — faqat o`qituvchi/admin');
  }
  const { data: mine } = await sb.from('chat_room_members').select('room_id').eq('profile_id', me.id);
  const myRoomIds = (mine ?? []).map((r: any) => r.room_id);
  if (myRoomIds.length) {
    const { data: shared } = await sb.from('chat_room_members').select('room_id')
      .in('room_id', myRoomIds).eq('profile_id', otherId);
    for (const row of shared ?? []) {
      const { data: room } = await sb.from('chat_rooms').select('id,kind,title')
        .eq('id', row.room_id).eq('kind', 'dm').maybeSingle();
      if (room) return room;
    }
  }
  const { data: room, error } = await sb.from('chat_rooms')
    .insert({ kind: 'dm', title: `${me.first_name} ↔ ${other.first_name}`, created_by: me.id })
    .select().single();
  if (error) throw new HttpError(500, error.message);
  await sb.from('chat_room_members').insert([
    { room_id: room.id, profile_id: me.id },
    { room_id: room.id, profile_id: otherId },
  ]);
  return room;
}

/* ---------------- STATISTIKA ---------------- */
async function adminAnalytics(me: any) {
  requireAdmin(me);
  const count = async (t: string, fn?: (q: any) => any) => {
    let q = sb.from(t).select('id', { count: 'exact', head: true });
    if (fn) q = fn(q);
    const { count: c } = await q;
    return c ?? 0;
  };
  const [users, students, teachers, admins, lessons, attempts, recitPending, paymentsPending, paymentsSum, live, groups] = await Promise.all([
    count('profiles'), count('profiles', (q) => q.eq('role', 'student')),
    count('profiles', (q) => q.eq('role', 'teacher')), count('profiles', (q) => q.eq('role', 'admin')),
    count('lessons'), count('test_attempts', (q) => q.in('status', ['submitted', 'auto_finished'])),
    count('recitations', (q) => q.eq('status', 'pending')),
    count('payments', (q) => q.eq('status', 'pending')), count('groups'), count('live_sessions'),
    count('groups'),
  ]);
  const { data: paid } = await sb.from('payments').select('amount_uzs').eq('status', 'approved');
  const revenue = (paid ?? []).reduce((s: number, p: any) => s + (p.amount_uzs ?? 0), 0);
  const { data: debtors } = await sb.from('profiles')
    .select('id,first_name,last_name,telegram_id,subscription_end')
    .lt('subscription_end', new Date().toISOString()).order('subscription_end').limit(100);
  const { data: audit } = await sb.from('audit_logs')
    .select('*, profiles(first_name,last_name)').order('created_at', { ascending: false }).limit(50);
  const { data: groupsRows } = await sb.from('groups')
    .select('id,name,schedule,group_members(count),teacher:profiles!groups_teacher_id_fkey(first_name,last_name)');
  return {
    stats: { users, students, teachers, admins, groups, lessons, attempts, recitPending, paymentsPending, live, revenue },
    debtors: debtors ?? [], audit: audit ?? [], groups: groupsRows ?? [],
  };
}

/* ---------------- REKLAMA (bannerlar) ---------------- */
/** faol bannerlar — ilovada hamma ko'radi */
async function adList() {
  const { data } = await sb.from('ads')
    .select('id,title,body,image_url,link_url,sort,created_at')
    .eq('is_active', true).order('sort', { ascending: false }).order('created_at', { ascending: false }).limit(20);
  return data ?? [];
}

/** barcha bannerlar — admin panel uchun */
async function adAll(me: any) {
  requireAdmin(me);
  const { data } = await sb.from('ads').select('*')
    .order('sort', { ascending: false }).order('created_at', { ascending: false }).limit(100);
  return data ?? [];
}

async function adSave(me: any, body: any) {
  requireAdmin(me);
  const title = String(body.title ?? '').trim();
  if (!title) throw new HttpError(400, 'Sarlavha kerak');
  const payload: any = {
    title: title.slice(0, 120),
    body: body.body ? String(body.body).slice(0, 400) : null,
    image_url: body.imageUrl ? String(body.imageUrl) : null,
    link_url: body.linkUrl ? String(body.linkUrl) : null,
    is_active: body.active !== false,
    sort: Number(body.sort ?? 0),
  };
  if (body.id) {
    const { data, error } = await sb.from('ads').update(payload).eq('id', body.id).select().single();
    if (error) throw new HttpError(500, error.message);
    await sb.from('audit_logs').insert({ actor_id: me.id, action: 'ad_updated', entity: 'ad', entity_id: body.id });
    return data;
  }
  const { data, error } = await sb.from('ads').insert({ ...payload, created_by: me.id }).select().single();
  if (error) throw new HttpError(500, error.message);
  await sb.from('audit_logs').insert({ actor_id: me.id, action: 'ad_created', entity: 'ad', entity_id: data.id });
  return data;
}

async function adDelete(me: any, body: any) {
  requireAdmin(me);
  if (!body.id) throw new HttpError(400, 'id kerak');
  const { error } = await sb.from('ads').delete().eq('id', body.id);
  if (error) throw new HttpError(500, error.message);
  await sb.from('audit_logs').insert({ actor_id: me.id, action: 'ad_deleted', entity: 'ad', entity_id: body.id });
  return { ok: true };
}

/* ---------------- OBONA NARXI VA TO'LOV KARTASI ---------------- */
const SB_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SB_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

/** app_settings (system jadval) dan qiymat o'qish — loader'dagi kabi raw REST */
async function appSetting(key: string): Promise<any> {
  try {
    const r = await fetch(`${SB_URL}/rest/v1/app_settings?key=eq.${key}&select=value&limit=1`, {
      headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}`, 'Content-Type': 'application/json' },
    });
    const j: any = await r.json();
    return j?.[0]?.value ?? null;
  } catch { return null; }
}

/** tariflar narxi — hamma rol o'qiy oladi (obuna sahifasi uchun) */
async function plansGet(_me: any) {
  const { data: course } = await sb.from('courses').select('price_uzs,subscription_days,title')
    .eq('is_active', true).order('created_at', { ascending: false }).limit(1).maybeSingle();
  return {
    plans: await planPrices(),
    price_uzs: course?.price_uzs ?? 0,
    subscription_days: course?.subscription_days ?? 30,
    title: course?.title ?? null,
  };
}

/** faol kurs obuna narxi + muddati + to'lov kartasi */
async function adminPlansGet(me: any) {
  requireAdmin(me);
  const { data: course } = await sb.from('courses').select('price_uzs,subscription_days,title')
    .eq('is_active', true).order('created_at', { ascending: false }).limit(1).maybeSingle();
  const card = await appSetting('payment_card');
  return {
    price_uzs: course?.price_uzs ?? 0,
    subscription_days: course?.subscription_days ?? 30,
    title: course?.title ?? null,
    card: card?.dataUrl ?? null,
    plans: await planPrices(),
    default_look: await appSetting('default_look'),
  };
}

/** obuna narxi va muddatini o'zgartirish (faqat admin) */
async function adminPlansSet(me: any, body: any) {
  requireAdmin(me);
  /* 1) kurs (o'quvchi) narxi — faqat price_uzs yoki subscription_days berilganda */
  if (body.price_uzs !== undefined || body.subscription_days !== undefined) {
    const price = Math.max(0, Math.round(Number(body.price_uzs ?? 0) || 0));
    const days = Math.min(3650, Math.max(1, Math.round(Number(body.subscription_days ?? 30) || 30)));
    const { data: course } = await sb.from('courses').select('id').eq('is_active', true)
      .order('created_at', { ascending: false }).limit(1).maybeSingle();
    if (!course) throw new HttpError(404, 'Faol kurs topilmadi');
    await sb.from('courses').update({ price_uzs: price, subscription_days: days }).eq('id', course.id);
    await sb.from('audit_logs').insert({
      actor_id: me.id, action: 'subscription_price_set', entity: 'course', entity_id: course.id,
      meta: { price_uzs: price, subscription_days: days },
    });
  }
  /* 2) ustoz tariflari narxi (start / pro / business) */
  if (Array.isArray(body.plans)) {
    const rows: any[] = [];
    for (const p of body.plans) {
      const key = String(p?.plan ?? '');
      if (!PLAN_KEYS.includes(key)) continue;
      rows.push({
        plan: key,
        price_uzs: Math.max(0, Math.round(Number(p?.price_uzs ?? 0) || 0)),
        days: Math.min(3650, Math.max(1, Math.round(Number(p?.days ?? 30) || 30))),
        updated_at: new Date().toISOString(),
      });
    }
    if (rows.length) {
      const { error } = await sb.from('plan_prices').upsert(rows, { onConflict: 'plan' });
      if (error) throw new HttpError(500, error.message);
      await sb.from('audit_logs').insert({
        actor_id: me.id, action: 'plan_prices_set', entity: 'plan_prices', entity_id: null, meta: { plans: rows },
      });
    }
  }
  return { ok: true, plans: await planPrices() };
}

/* ---------------- ILOVA STANDART KO'RINISHI (default_look) ---------------- */
const LOOK_BGS = ['theme', 'madina', 'sea', 'waterfall', 'mountain', 'meadow', 'white', 'black', 'photo'];
const LOOK_THEMES = ['aura-day', 'aura-night', 'royal', 'sand', 'mint'];
const LOOK_DENS = ['compact', 'normal', 'large'];

function cleanLook(raw: any) {
  const l = raw ?? {};
  return {
    theme: LOOK_THEMES.includes(String(l.theme)) ? String(l.theme) : 'aura-night',
    bg: LOOK_BGS.includes(String(l.bg)) ? String(l.bg) : 'theme',
    density: LOOK_DENS.includes(String(l.density)) ? String(l.density) : 'normal',
  };
}

/** foydalanuvchi uchun ko'rinish: serverdagi standart + o'zining tanlovi */
async function lookGet(me: any) {
  const d = await appSetting('default_look');
  return { default: cleanLook(d), mine: me.look_pref ?? null };
}

/** foydalanuvchi ko'rinishi — profilga saqlanadi (qurilmalar orasida ko'chadi) */
async function lookSave(me: any, body: any) {
  const value = cleanLook(body.look);
  await sb.from('profiles').update({ look_pref: value, updated_at: new Date().toISOString() }).eq('id', me.id);
  return { ok: true, look: value };
}

async function adminDefaultLookSet(me: any, body: any) {
  requireAdmin(me);
  const value = cleanLook(body.look);
  try {
    await fetch(`${SB_URL}/rest/v1/app_settings`, {
      method: 'POST',
      headers: {
        apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}`, 'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates',
      },
      body: JSON.stringify([{ key: 'default_look', value, updated_at: new Date().toISOString() }]),
    });
  } catch (e) {
    throw new HttpError(500, 'Sozlamani saqlay olmadim: ' + String(e));
  }
  await sb.from('audit_logs').insert({ actor_id: me.id, action: 'default_look_set', entity: 'app_settings', entity_id: 'default_look', meta: value });
  return { ok: true, default_look: value };
}

/** to'lov kartasi — admin yuklaydigan rasm (data URL) */
async function adminCardGet(me: any) {
  requireAdmin(me);
  const card = await appSetting('payment_card');
  return { card: card?.dataUrl ?? null, updated_at: card?.updated_at ?? null };
}

async function adminCardSet(me: any, body: any) {
  requireAdmin(me);
  const dataUrl = String(body.card ?? '').trim();
  if (!/^data:image\/(png|jpe?g|webp);base64,/i.test(dataUrl)) {
    throw new HttpError(400, 'Rasm bo‘lishi kerak (png/jpg/webp)');
  }
  const b64 = dataUrl.split(',')[1] ?? '';
  // ~2.5 MB limit
  if (b64.length > 3_400_000) throw new HttpError(400, 'Rasm juda katta (2.5 MB dan kam bo‘lishi kerak)');
  const value = { dataUrl, updated_at: new Date().toISOString() };
  try {
    await fetch(`${SB_URL}/rest/v1/app_settings`, {
      method: 'POST',
      headers: {
        apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}`, 'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates',
      },
      body: JSON.stringify([{ key: 'payment_card', value }]),
    });
  } catch (e) {
    throw new HttpError(500, 'Kartani saqlay olmadim: ' + String(e));
  }
  await sb.from('audit_logs').insert({ actor_id: me.id, action: 'payment_card_set', entity: 'app_settings', entity_id: 'payment_card' });
  return { ok: true, card: dataUrl };
}

/* ---------------- ROUTER ---------------- */
export default async function handle(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const body = await req.json().catch(() => ({}));
    const initData = body.initData ?? req.headers.get('x-telegram-init-data') ?? '';
    if (!initData) throw new HttpError(401, 'initData yo`q — ilovani Telegram ichida oching');
    const { tg, verified } = await verifyInitData(initData);
    const me = await upsertProfile(tg);
    if (me.is_blocked) throw new HttpError(403, 'Hisob bloklangan');
    const action = body.action as string;

    const map: Record<string, (me: any, body: any) => Promise<unknown>> = {
      me: async () => ({ profile: me, verified }),
      chat_rooms: chatRooms,
      chat_dm_open: chatDmOpen,
      teacher_students: teacherStudents,
      teacher_stats: teacherStats,
      assistants_list: assistantsList,
      assistant_add: assistantAdd,
      assistant_remove: assistantRemove,
      admin_teachers: adminTeachers,
      groups_list: groupsList,
      group_save: groupSave,
      group_members_set: groupMembersSet,
      group_leave: groupLeave,
      teacher_course_get: teacherCourseGet,
      teacher_course_set: teacherCourseSet,
      teacher_link_get: teacherLinkGet,
      admin_teacher_link: adminTeacherLink,
      invite_join: inviteJoin,
      modules_list: modulesList,
      teacher_lessons: teacherLessons,
      lesson_save: lessonSave,
      lesson_delete: lessonDelete,
      admin_users: adminUsers,
      admin_set_role: adminSetRole,
      admin_block: adminBlock,
      admin_payments: adminPayments,
      admin_payment_review: adminPaymentReview,
      admin_analytics: adminAnalytics,
      subscription_set: subscriptionSet,
      plans_get: plansGet,
      admin_plans_get: adminPlansGet,
      admin_plans_set: adminPlansSet,
      admin_card_get: adminCardGet,
      admin_card_set: adminCardSet,
      admin_default_look_set: adminDefaultLookSet,
      look_get: lookGet,
      look_save: lookSave,
      ad_list: adList,
      ad_all: adAll,
      ad_save: adSave,
      ad_delete: adDelete,
    };
    const fn = map[action];
    if (!fn) throw new HttpError(400, 'Noma`lum action: ' + action);
    return json({ ok: true, data: await fn(me, body) });
  } catch (e) {
    const err = e as HttpError;
    return json({ ok: false, error: err.message ?? 'Server xatosi' }, err.status ?? 500);
  }
}
