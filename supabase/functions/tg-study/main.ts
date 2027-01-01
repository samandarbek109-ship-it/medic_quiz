// Supabase Edge Function: tg-study
// Dars/test kontenti (o'qituvchi yuklaydi) + reyting (Telegram rasmlari bilan).
// Kichik va tez: faqat shu ishlar uchun alohida funksiya.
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
  const build = (skipSig: boolean) =>
    [...params.entries()]
      .filter(([k]) => k !== 'hash' && !(skipSig && k === 'signature'))
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([k, v]) => `${k}=${v}`)
      .join('\n');
  for (const skipSig of [false, true]) {
    if (hex(await sign(secret, build(skipSig))) === hash) return tg;
  }
  throw new HttpError(401, 'initData imzosi noto`g`ri');
}

const isAssistant = (me: any) => !!me?.assistant_of;
const requireStaff = (me: any) => {
  if (!['teacher', 'admin'].includes(me.role) && !isAssistant(me)) {
    throw new HttpError(403, 'Ruxsat yo`q (o`qituvchi/admin kerak)');
  }
};

/* ---------------- USTOZ ISH MAYDONI (tenant) ----------------
   Ustoz / yordamchi faqat o'z darslari va testlarini boshqaradi.
   `asUserId` — admin tanlagan ustoz kabineti. */
const ownerOf = (me: any) => String(me?.assistant_of ?? me?.id ?? '');
function scopeOwner(me: any, body: any): string | null {
  if (me.role === 'admin' && !isAssistant(me)) {
    return String(body?.asUserId ?? '').trim() || null;
  }
  return ownerOf(me);
}
/** maydon doirasidagi darslar: ustoz o'zi yaratgan + umumiy (teacher_id null) */
async function scopedLessonIds(owner: string): Promise<string[]> {
  const { data } = await sb.from('lessons').select('id').or(`teacher_id.eq.${owner},teacher_id.is.null`);
  return (data ?? []).map((l: any) => String(l.id));
}
/** dars ustoz maydoniga tegishlimi */
async function lessonAllowed(owner: string, lessonId: string): Promise<boolean> {
  const { data } = await sb.from('lessons').select('id,teacher_id').eq('id', lessonId).maybeSingle();
  if (!data) return false;
  return !data.teacher_id || data.teacher_id === owner;
}

/* ---------------- dars fayli (video / pdf / audio) ---------------- */
async function assetUpload(me: any, body: any) {
  requireStaff(me);
  if (!body.fileBase64) throw new HttpError(400, 'fileBase64 kerak');
  const mime = String(body.mime || 'application/octet-stream');
  const bytes = Uint8Array.from(atob(body.fileBase64), (c) => c.charCodeAt(0));
  if (bytes.length > 40 * 1024 * 1024) throw new HttpError(413, 'Fayl 40MB dan oshmasligi kerak');
  const ext = (mime.split('/')[1] ?? 'bin').split(';')[0].replace(/[^a-z0-9]/gi, '') || 'bin';
  const path = `lessons/${crypto.randomUUID()}.${ext}`;
  const { error } = await sb.storage.from('receipts').upload(path, bytes, { contentType: mime, upsert: true });
  if (error) throw new HttpError(500, error.message);
  const { data } = await sb.storage.from('receipts').createSignedUrl(path, 60 * 60 * 24 * 365);
  return { path, url: data?.signedUrl ?? null, mime, size: bytes.length };
}

/* ---------------- testlar ---------------- */
async function testsList(me: any, body: any) {
  requireStaff(me);
  const owner = scopeOwner(me, body);
  // `html` bu yerga kirmaydi (katta matn) — tahrirlashda test_html orqali olinadi
  let q = sb.from('tests')
    .select('id,lesson_id,title,kind,duration_sec,max_plays,is_active,created_at,teacher_id,questions(id,body,options,correct_index,points,order_index)')
    .order('created_at', { ascending: false }).limit(300);
  if (owner) {
    const lids = await scopedLessonIds(owner);
    const parts = [`teacher_id.eq.${owner}`];
    if (lids.length) parts.push(`lesson_id.in.(${lids.slice(0, 200).join(',')})`);
    q = q.or(parts.join(','));
  }
  const { data, error } = await q;
  if (error) throw new HttpError(500, error.message);
  return data ?? [];
}

/** HTML testning kodini olish (faqat o'qituvchi/admin) */
async function testHtml(me: any, body: any) {
  requireStaff(me);
  if (!body.testId) throw new HttpError(400, 'testId kerak');
  const { data, error } = await sb.from('tests').select('id,title,kind,html,lesson_id,teacher_id').eq('id', body.testId).maybeSingle();
  if (error) throw new HttpError(500, error.message);
  if (!data) throw new HttpError(404, 'Test topilmadi');
  const owner = scopeOwner(me, body);
  if (owner && data.teacher_id && data.teacher_id !== owner) throw new HttpError(403, 'Bu test boshqa ustozniki');
  const { lesson_id, teacher_id, ...rest } = data as any;
  return rest;
}

async function testSave(me: any, body: any) {
  requireStaff(me);
  if (!body.lessonId) throw new HttpError(400, 'Dars tanlanmagan');
  if (!body.title) throw new HttpError(400, 'Test nomi kerak');
  const kind = body.kind === 'html' ? 'html' : 'quiz';
  const owner = scopeOwner(me, body);
  if (owner && !(await lessonAllowed(owner, String(body.lessonId)))) {
    throw new HttpError(403, 'Bu dars boshqa ustozniki');
  }

  let payload: any = {
    lesson_id: body.lessonId,
    title: body.title,
    kind,
    duration_sec: Number(body.durationSec ?? 600),
    max_plays: Number(body.maxPlays ?? 3),
    is_active: true,
    teacher_id: owner || (me.role === 'admin' ? (body.teacherId || null) : ownerOf(me)),
  };

  let qs: any[] = [];
  if (kind === 'html') {
    const html = String(body.html ?? '');
    if (html.length < 20) throw new HttpError(400, 'HTML kod bo`sh');
    if (html.length > 400_000) throw new HttpError(413, 'HTML juda katta (400KB dan oshmasin)');
    payload = { ...payload, html };
  } else {
    payload = { ...payload, html: null };
    qs = (Array.isArray(body.questions) ? body.questions : []).filter(
      (q: any) => q && String(q.body ?? '').trim() && Array.isArray(q.options) && q.options.filter((o: any) => String(o ?? '').trim()).length >= 2,
    );
    if (!qs.length) throw new HttpError(400, 'Kamida bitta savol va 2 variant kiriting');
  }

  let testId: string = body.id ?? '';
  if (testId) {
    const { data: existing } = await sb.from('tests').select('id,teacher_id,lesson_id').eq('id', testId).maybeSingle();
    if (!existing) throw new HttpError(404, 'Test topilmadi');
    if (owner && existing.teacher_id && existing.teacher_id !== owner) throw new HttpError(403, 'Bu test boshqa ustozniki');
    /* mavjud testda egasi o'zgarmaydi (umumiy testni tortib olmaymiz) */
    const { teacher_id: _own, ...patch } = payload;
    const { error } = await sb.from('tests').update(patch).eq('id', testId);
    if (error) throw new HttpError(500, error.message);
    await sb.from('questions').delete().eq('test_id', testId);
  } else {
    const { data, error } = await sb.from('tests').insert(payload).select('id').single();
    if (error) throw new HttpError(500, error.message);
    testId = data.id;
  }
  if (!qs.length) return { id: testId, questions: 0, kind };
  const rows = qs.map((q: any, i: number) => ({
    test_id: testId,
    body: String(q.body).trim(),
    options: q.options.map((o: any) => String(o ?? '').trim()).filter(Boolean),
    correct_index: Math.max(0, Math.min(Number(q.correctIndex ?? 0), q.options.length - 1)),
    points: Number(q.points ?? 1),
    order_index: i,
  }));
  const { error: qerr } = await sb.from('questions').insert(rows);
  if (qerr) throw new HttpError(500, qerr.message);
  return { id: testId, questions: rows.length, kind };
}

async function testDelete(me: any, body: any) {
  requireStaff(me);
  if (!body.testId) throw new HttpError(400, 'testId kerak');
  const owner = scopeOwner(me, body);
  if (owner) {
    const { data: t } = await sb.from('tests').select('id,teacher_id,lesson_id').eq('id', body.testId).maybeSingle();
    if (!t) throw new HttpError(404, 'Test topilmadi');
    if (t.teacher_id && t.teacher_id !== owner) throw new HttpError(403, 'Bu test boshqa ustozniki');
    if (!t.teacher_id && t.lesson_id && !(await lessonAllowed(owner, String(t.lesson_id)))) {
      throw new HttpError(403, 'Bu test boshqa ustoz darsiga tegishli');
    }
  }
  await sb.from('questions').delete().eq('test_id', body.testId);
  const { error } = await sb.from('tests').delete().eq('id', body.testId);
  if (error) throw new HttpError(500, error.message);
  return { ok: true };
}

/* ---------------- HTML test natijasi ---------------- */
function starsFor(score: number, max: number) {
  const pct = max > 0 ? (score / max) * 100 : 0;
  return pct >= 90 ? 3 : pct >= 75 ? 2 : pct > 0 ? 1 : 0;
}

async function htmlTestSubmit(me: any, body: any) {
  if (!body.attemptId) throw new HttpError(400, 'attemptId kerak');
  const { data: attempt } = await sb.from('test_attempts')
    .select('*, tests(kind, lesson_id)').eq('id', body.attemptId).maybeSingle();
  if (!attempt || attempt.student_id !== me.id) throw new HttpError(403, 'Ruxsat yo`q');
  if (attempt.status !== 'in_progress') throw new HttpError(400, 'Urinish yopilgan');
  if (attempt.tests?.kind !== 'html') throw new HttpError(400, 'Bu HTML test emas');

  const max = Math.max(1, Math.min(1000, Number(body.max ?? 100) || 100));
  const score = Math.max(0, Math.min(max, Number(body.score ?? 0) || 0));
  const { data, error } = await sb.from('test_attempts').update({
    finished_at: new Date().toISOString(),
    score, max_score: max,
    answers: { html: true },
    status: 'submitted',
  }).eq('id', attempt.id).select().single();
  if (error) throw new HttpError(500, error.message);

  const stars = starsFor(score, max);
  if (attempt.tests?.lesson_id) {
    await sb.from('lesson_progress').upsert({
      student_id: me.id, lesson_id: attempt.tests.lesson_id, tests_passed: true, score, stars,
      on_time: true, tasks_done: 1, completed: true, completed_at: new Date().toISOString(),
      watched_percent: 100, updated_at: new Date().toISOString(),
    }, { onConflict: 'student_id,lesson_id' });
  }
  return { ...data, stars, onTime: true };
}

/* ---------------- reyting (Telegram rasmi + ball) ---------------- */
/** ustoz maydoni: guruhlari → o'quvchilari */
async function ownedStudentIds(owner: string): Promise<string[]> {
  const { data: gr } = await sb.from('groups').select('id').eq('teacher_id', owner);
  const gids = (gr ?? []).map((g: any) => String(g.id));
  if (!gids.length) return [];
  const { data: mem } = await sb.from('group_members').select('student_id').in('group_id', gids);
  return [...new Set((mem ?? []).map((r: any) => String(r.student_id)))];
}

async function rating(me: any, body: any) {
  const limit = Math.min(Number(body?.limit ?? 50), 100);
  /* USTOZ IZOLYATSIYASI: o'qituvchi/yordamchi faqat o'z o'quvchilari reytingini ko'radi. */
  const teacherLike = String(me?.role ?? '') === 'teacher' || isAssistant(me);
  const emptyId = '00000000-0000-0000-0000-000000000000';
  const scope = teacherLike ? await ownedStudentIds(ownerOf(me)) : null;
  const ids = scope ? (scope.length ? scope : [emptyId]) : null;
  let qP = sb.from('profiles').select('id,first_name,last_name,photo_url,username').eq('role', 'student');
  let qA = sb.from('test_attempts').select('student_id,score,max_score,status,tests(title)').in('status', ['submitted', 'auto_finished']);
  let qL = sb.from('lesson_progress').select('student_id,stars,completed');
  if (ids) {
    qP = qP.in('id', ids);
    qA = qA.in('student_id', ids);
    qL = qL.in('student_id', ids);
  }
  const [{ data: profs }, { data: atts }, { data: prog }] = await Promise.all([
    qP.limit(5000), qA.limit(30000), qL.limit(30000),
  ]);

  const agg = new Map<string, { score: number; tests: number; stars: number; lessons: number }>();
  const row = (id: string) => {
    if (!agg.has(id)) agg.set(id, { score: 0, tests: 0, stars: 0, lessons: 0 });
    return agg.get(id)!;
  };
  for (const a of atts ?? []) {
    const r = row(a.student_id);
    r.score += Number(a.score ?? 0);
    r.tests += 1;
  }
  for (const p of prog ?? []) {
    const r = row(p.student_id);
    r.stars += Number(p.stars ?? 0);
    if (p.completed) r.lessons += 1;
  }

  const profById = new Map((profs ?? []).map((p: any) => [p.id, p]));
  const list = [...agg.entries()]
    .map(([id, v]) => ({
      id,
      name: `${profById.get(id)?.first_name ?? ''} ${profById.get(id)?.last_name ?? ''}`.trim() || 'O‘quvchi',
      photo_url: profById.get(id)?.photo_url ?? null,
      username: profById.get(id)?.username ?? null,
      test_score: Math.round(v.score),
      tests: v.tests,
      stars: v.stars,
      lessons: v.lessons,
      total: Math.round(v.score) + v.stars * 5 + v.lessons * 2,
    }))
    .sort((a, b) => b.total - a.total);

  const top = list.slice(0, limit).map((r, i) => ({ ...r, rank: i + 1 }));
  const mine = list.findIndex((r) => r.id === me.id);
  return {
    top,
    total_students: list.length,
    me: mine >= 0
      ? { ...list[mine], rank: mine + 1 }
      : { id: me.id, name: me.first_name ?? 'Siz', photo_url: me.photo_url ?? null, total: 0, test_score: 0, tests: 0, stars: 0, lessons: 0, rank: null },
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
    const tg = await verifyInitData(initData);
    const { data: me } = await sb.from('profiles').select('*').eq('telegram_id', tg.id).maybeSingle();
    if (!me) throw new HttpError(404, 'Profil topilmadi — botga /start yuboring');

    const map: Record<string, (me: any, body: any) => Promise<unknown>> = {
      asset_upload: assetUpload,
      tests_list: testsList,
      test_save: testSave,
      test_html: testHtml,
      html_test_submit: htmlTestSubmit,
      test_delete: testDelete,
      rating,
    };
    const fn = map[body.action as string];
    if (!fn) throw new HttpError(400, `Noma'lum action: ${body.action}`);
    return json({ ok: true, data: await fn(me, body) });
  } catch (e) {
    const err = e as HttpError;
    return json({ ok: false, error: err.message ?? 'Server xatosi' }, err.status ?? 500);
  }
}
