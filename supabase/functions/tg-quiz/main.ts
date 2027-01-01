// Supabase Edge Function: tg-quiz
// Dars ichidagi quiz-testlar, flehkardlar va musobaqa ballari.
// Kichik va tez: bitta so'rov — bitta javob (og'ir join yo'q).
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

async function auth(req: Request, body: any) {
  const initData = body.initData ?? req.headers.get('x-telegram-init-data') ?? '';
  if (!initData) throw new HttpError(401, 'initData yo`q');
  const params = new URLSearchParams(initData);
  const userRaw = params.get('user');
  if (!userRaw) throw new HttpError(401, 'user yo`q');
  const tg = JSON.parse(userRaw);
  if (BOT_TOKEN) {
    const hash = params.get('hash') ?? '';
    const authDate = Number(params.get('auth_date') ?? 0);
    if (!hash) throw new HttpError(401, 'hash yo`q');
    if (Math.abs(Date.now() / 1000 - authDate) > 86400) throw new HttpError(401, 'initData muddati o`tgan');
    const secret = await sign(enc.encode('WebAppData'), BOT_TOKEN);
    const build = (skipSig: boolean) =>
      [...params.entries()]
        .filter(([k]) => k !== 'hash' && !(skipSig && k === 'signature'))
        .sort(([a], [b]) => (a < b ? -1 : 1))
        .map(([k, v]) => `${k}=${v}`).join('\n');
    let ok = false;
    for (const skip of [false, true]) if (hex(await sign(secret, build(skip))) === hash) ok = true;
    if (!ok) throw new HttpError(401, 'initData imzosi noto`g`ri');
  }
  const { data: me } = await sb.from('profiles')
    .select('id,first_name,last_name,username,photo_url,role,assistant_of')
    .eq('telegram_id', tg.id).maybeSingle();
  if (!me) throw new HttpError(404, 'Profil topilmadi — botga /start yuboring');
  return me;
}

/* yordamchi (profiles.assistant_of) ham ustoz huquqi bilan ishlaydi */
const isStaff = (me: any) => ['admin', 'teacher'].includes(String(me?.role ?? '')) || !!me?.assistant_of;

const photo = (p?: string | null) => (!p ? null : /^https?:\/\//i.test(p) ? p : null);

/** Bazadagi matndagi xom teglar, "\n" literal va entitylarni tozalash.
 *  multiline=true bo'lsa qatorlar saqlanadi (qoida matni uchun). */
function cleanText(v: unknown, multiline = false): string {
  let s = String(v ?? '')
    .replace(/\\"/g, '"')
    .replace(/<\/?[a-zA-Z][^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
  s = multiline
    ? s.replace(/\\r\\n/g, '\n').replace(/\\n/g, '\n').replace(/[ \t]+\n/g, '\n')
    : s.replace(/\\n/g, ' ').replace(/\s+/g, ' ').trim();
  return s;
}
const cleanList = (v: unknown): string[] =>
  (Array.isArray(v) ? v : []).map((o: any) => cleanText(o));

function starsFor(score: number, max: number) {
  const pct = max > 0 ? (score / max) * 100 : 0;
  return pct >= 90 ? 3 : pct >= 75 ? 2 : pct > 0 ? 1 : 0;
}

/** darsga bog'langan faol testlar: to'plamlar (kitob bo'limlari) birinchi */
async function lessonTestRows(lessonId: string) {
  const { data: links } = await sb.from('lesson_tests').select('test_id').eq('lesson_id', lessonId);
  const linkedIds = (links ?? []).map((l: any) => String(l.test_id));
  const filter = linkedIds.length
    ? `lesson_id.eq.${lessonId},id.in.(${linkedIds.join(',')})`
    : `lesson_id.eq.${lessonId}`;
  const { data } = await sb.from('tests')
    .select('id,lesson_id,title,kind,duration_sec,is_active,html,created_at,book_no,section_no')
    .or(filter).eq('is_active', true).limit(30);
  const list = (data ?? []).filter((t: any) => !t.html && t.kind !== 'html');
  return list.sort((a: any, b: any) => {
    const ab = a.book_no == null ? 1 : 0;
    const bb = b.book_no == null ? 1 : 0;
    if (ab !== bb) return ab - bb;
    return Number(a.book_no ?? 0) - Number(b.book_no ?? 0) || Number(a.section_no ?? 0) - Number(b.section_no ?? 0);
  });
}

/** darsdagi faol testni topish (orqaga moslik uchun) */
async function activeTest(lessonId: string) {
  const list = await lessonTestRows(lessonId);
  return list[0] ?? null;
}

/* ---------------- 1) dars testi ---------------- */
async function lessonQuiz(me: any, body: any) {
  const lessonId = String(body.lessonId ?? '');
  if (!lessonId) throw new HttpError(400, 'lessonId kerak');
  const list = await lessonTestRows(lessonId);
  const { data: prog } = await sb.from('lesson_progress')
    .select('tests_passed,score,stars').eq('student_id', me.id).eq('lesson_id', lessonId).maybeSingle();

  const wanted = body.testId ? list.find((t: any) => String(t.id) === String(body.testId)) : null;
  const test = wanted ?? list[0] ?? null;
  if (!test) return { test: null, questions: [], best: prog ?? null, sets: [] };

  const ids = list.map((t: any) => String(t.id));
  const [{ data: qs }, { data: counts }] = await Promise.all([
    sb.from('questions').select('id,body,options,points,audio_url,order_index,correct_index')
      .eq('test_id', test.id).order('order_index'),
    sb.from('questions').select('test_id').in('test_id', ids).limit(2000),
  ]);
  const cnt = new Map<string, number>();
  for (const c of counts ?? []) cnt.set(String(c.test_id), (cnt.get(String(c.test_id)) ?? 0) + 1);

  return {
    test: { id: test.id, title: test.title, duration_sec: test.duration_sec },
    sets: list.map((t: any) => ({
      id: t.id,
      title: t.title,
      book_no: t.book_no ?? null,
      count: cnt.get(String(t.id)) ?? 0,
    })),
    questions: (qs ?? []).map((q: any) => ({
      id: q.id,
      body: cleanText(q.body),
      options: cleanList(q.options),
      correct: Number(q.correct_index ?? 0),
      points: Number(q.points ?? 1),
      audio_url: q.audio_url ?? null,
    })),
    best: prog ?? null,
  };
}

/* ---------------- 2) javobni tekshirish + ball ---------------- */
async function quizSubmit(me: any, body: any) {
  const testId = String(body.testId ?? '');
  const answers: number[] = Array.isArray(body.answers) ? body.answers.map((a: any) => Number(a)) : [];
  if (!testId) throw new HttpError(400, 'testId kerak');
  const { data: test } = await sb.from('tests').select('id,lesson_id,title,html').eq('id', testId).maybeSingle();
  if (!test) throw new HttpError(404, 'Test topilmadi');
  const { data: qs } = await sb.from('questions')
    .select('id,correct_index,points,order_index').eq('test_id', testId).order('order_index');
  const list = qs ?? [];
  if (!list.length) throw new HttpError(400, 'Testda savollar yo‘q');

  let score = 0, max = 0, correct = 0;
  const detail = list.map((q: any, i: number) => {
    const pts = Number(q.points ?? 1);
    max += pts;
    const ok = answers[i] === q.correct_index;
    if (ok) { score += pts; correct += 1; }
    return { id: q.id, ok, correct: q.correct_index, given: answers[i] ?? null };
  });

  const { count } = await sb.from('test_attempts')
    .select('id', { count: 'exact', head: true })
    .eq('test_id', testId).eq('student_id', me.id);
  const now = new Date().toISOString();
  await sb.from('test_attempts').insert({
    test_id: testId, student_id: me.id, attempt_no: (count ?? 0) + 1,
    started_at: now, finished_at: now, score, max_score: max, status: 'submitted',
    answers: detail, warnings: 0,
  });

  const pct = max ? Math.round((score / max) * 100) : 0;
  const stars = starsFor(score, max);
  const { data: prev } = await sb.from('lesson_progress')
    .select('completed,watched_percent,tasks_done').eq('student_id', me.id).eq('lesson_id', test.lesson_id).maybeSingle();
  await sb.from('lesson_progress').upsert({
    student_id: me.id,
    lesson_id: test.lesson_id,
    completed: prev?.completed ?? false,
    watched_percent: prev?.watched_percent ?? 0,
    tasks_done: prev?.tasks_done ?? 0,
    tests_passed: pct >= 60 || !!prev?.completed,
    score: Math.max(score, 0),
    stars: Math.max(stars, 0),
    updated_at: now,
  }, { onConflict: 'student_id,lesson_id' });

  return { score, max, pct, correct, total: list.length, stars, detail };
}

/* ---------------- 3) flehkardlar ---------------- */
async function cardsList(me: any, body: any) {
  const lessonId = String(body.lessonId ?? '');
  if (!lessonId) throw new HttpError(400, 'lessonId kerak');
  const { data: custom } = await sb.from('flashcards')
    .select('id,front,back,order_index').eq('lesson_id', lessonId).order('order_index');
  let cards = (custom ?? []).map((c: any) => ({ id: c.id, front: cleanText(c.front), back: cleanText(c.back) }));
  if (!cards.length) {
    // o'qituvchi karta kiritmagan bo'lsa — dars savollaridan avtomatik karta
    const test = await activeTest(lessonId);
    if (test) {
      const { data: qs } = await sb.from('questions')
        .select('id,body,options,correct_index,order_index').eq('test_id', test.id).order('order_index');
      cards = (qs ?? [])
        .filter((q: any) => Array.isArray(q.options) && q.options[q.correct_index])
        .map((q: any) => ({ id: `q-${q.id}`, front: cleanText(q.body), back: cleanText(q.options[q.correct_index]) }));
    }
  }
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { data: done } = await sb.from('study_points')
    .select('ref_id').eq('student_id', me.id).eq('kind', 'card').gte('created_at', since);
  const doneSet = new Set((done ?? []).map((d: any) => d.ref_id));
  return { cards: cards.map((c: any) => ({ ...c, done: doneSet.has(c.id) })) };
}

/** karta ko'rildi — kuniga bir marta 1 ball */
async function cardSwipe(me: any, body: any) {
  const cardId = String(body.cardId ?? '');
  const lessonId = body.lessonId ? String(body.lessonId) : null;
  if (!cardId) throw new HttpError(400, 'cardId kerak');
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { data: prev } = await sb.from('study_points')
    .select('id').eq('student_id', me.id).eq('kind', 'card').eq('ref_id', cardId)
    .gte('created_at', since).limit(1).maybeSingle();
  if (prev) return { awarded: 0 };
  await sb.from('study_points').insert({ student_id: me.id, kind: 'card', ref_id: cardId, lesson_id: lessonId, points: 1 });
  return { awarded: 1 };
}

/* ---------------- 3b) sahifa matni ---------------- */
async function lessonNote(me: any, body: any) {
  const lessonId = String(body.lessonId ?? '');
  if (!lessonId) throw new HttpError(400, 'lessonId kerak');
  const { data } = await sb.from('lesson_notes').select('body').eq('lesson_id', lessonId).maybeSingle();
  return { body: data?.body ? cleanText(data.body, true) : null };
}

/* ---------------- 3c) dars bo'yicha kim qancha ball olgan ---------------- */
async function lessonPoints(me: any, body: any) {
  const lessonId = String(body.lessonId ?? '');
  if (!lessonId) throw new HttpError(400, 'lessonId kerak');
  const lessonTests = await lessonTestRows(lessonId);
  const ids = lessonTests.map((t: any) => String(t.id));
  if (!ids.length) return { rows: [], me: null };

  const [{ data: atts }, { data: profs }, { data: cards }] = await Promise.all([
    sb.from('test_attempts').select('student_id,score,max_score,status')
      .in('test_id', ids).in('status', ['submitted', 'auto_finished']).limit(5000),
    sb.from('profiles').select('id,first_name,last_name,username,photo_url').limit(3000),
    sb.from('study_points').select('student_id,points').eq('kind', 'card').eq('lesson_id', lessonId).limit(5000),
  ]);

  const agg = new Map<string, { score: number; max: number; tries: number; cards: number }>();
  const row = (id: string) => {
    if (!agg.has(id)) agg.set(id, { score: 0, max: 0, tries: 0, cards: 0 });
    return agg.get(id)!;
  };
  for (const a of atts ?? []) {
    const r = row(a.student_id);
    r.score = Math.max(r.score, Number(a.score ?? 0));
    r.max = Math.max(r.max, Number(a.max_score ?? 0));
    r.tries += 1;
  }
  for (const c of cards ?? []) row(c.student_id).cards += Number(c.points ?? 0);

  const byId = new Map((profs ?? []).map((p: any) => [p.id, p]));
  const list = [...agg.entries()].map(([id, v]) => {
    const p: any = byId.get(id) ?? {};
    return {
      id,
      name: [p.first_name, p.last_name].filter(Boolean).join(' ') || p.username || 'O‘quvchi',
      photo_url: photo(p.photo_url),
      score: v.score, max: v.max, tries: v.tries, cards: v.cards,
      total: v.score + v.cards,
    };
  }).sort((a, b) => b.total - a.total).map((r, i) => ({ ...r, rank: i + 1 }));

  return { rows: list.slice(0, 12), me: list.find((r) => r.id === me.id) ?? null };
}

/* ---------------- 3d) kim qaysi javobni belgilagan (faqat ustoz/admin) ---------------- */
async function lessonAnswers(me: any, body: any) {
  if (!isStaff(me)) {
    throw new HttpError(403, 'Bu bo‘lim faqat ustoz/admin uchun');
  }
  const lessonId = String(body.lessonId ?? '');
  if (!lessonId) throw new HttpError(400, 'lessonId kerak');
  const list = await lessonTestRows(lessonId);
  const ids = list.map((t: any) => String(t.id));
  if (!ids.length) return { rows: [], attempts: 0 };

  const [{ data: qs }, { data: atts }, { data: tg }] = await Promise.all([
    sb.from('questions').select('id,body,options,correct_index,order_index').in('test_id', ids).order('order_index').limit(600),
    sb.from('test_attempts').select('student_id,answers,score,max_score,finished_at')
      .in('test_id', ids).in('status', ['submitted', 'auto_finished'])
      .order('finished_at', { ascending: false }).limit(1200),
    sb.from('quiz_answers').select('question_id,name,is_correct,choice').eq('lesson_id', lessonId).limit(3000),
  ]);

  const studentIds = [...new Set((atts ?? []).map((a: any) => String(a.student_id)))];
  const nameOf = new Map<string, string>();
  if (studentIds.length) {
    const { data: profs } = await sb.from('profiles')
      .select('id,first_name,last_name,username').in('id', studentIds).limit(1000);
    for (const p of profs ?? []) {
      nameOf.set(String((p as any).id),
        [(p as any).first_name, (p as any).last_name].filter(Boolean).join(' ') || (p as any).username || 'O‘quvchi');
    }
  }

  type Pick = { name: string; given: number | null; ok: boolean; src: string };
  const picks = new Map<string, Pick[]>();
  const push = (qid: string, pick: Pick) => {
    if (!picks.has(qid)) picks.set(qid, []);
    picks.get(qid)!.push(pick);
  };
  const seen = new Set<string>();
  for (const a of atts ?? []) {
    const key = `${a.student_id}`;
    if (seen.has(key)) continue;          // eng oxirgi urinish hisobga olinadi
    seen.add(key);
    const name = nameOf.get(key) ?? 'O‘quvchi';
    for (const d of (a.answers ?? []) as any[]) {
      if (!d?.id) continue;
      push(String(d.id), { name, given: d.given ?? null, ok: !!d.ok, src: 'ilova' });
    }
  }
  for (const t of tg ?? []) {
    push(String(t.question_id), { name: t.name ?? 'A’zo', given: (t as any).choice ?? null, ok: !!t.is_correct, src: 'telegram' });
  }

  const rows = (qs ?? [])
    .filter((q: any) => picks.has(String(q.id)))
    .map((q: any) => ({
      id: q.id,
      body: cleanText(q.body),
      options: cleanList(q.options),
      correct: Number(q.correct_index ?? 0),
      picks: (picks.get(String(q.id)) ?? []).slice(0, 40),
    }));

  return { rows: rows.slice(0, 40), attempts: (atts ?? []).length };
}

/* ---------------- 4) musobaqa jadvali ---------------- */
/** ustoz maydoni: guruhlari → o'quvchilari (yordamchi uchun ustoz id si) */
const ownerKey = (me: any) => String(me?.assistant_of ?? me?.id ?? '');
async function ownedStudents(owner: string): Promise<string[]> {
  const { data: gr } = await sb.from('groups').select('id').eq('teacher_id', owner);
  const gids = (gr ?? []).map((g: any) => String(g.id));
  if (!gids.length) return [];
  const { data: mem } = await sb.from('group_members').select('student_id').in('group_id', gids);
  return [...new Set((mem ?? []).map((r: any) => String(r.student_id)))];
}
async function pointsBoard(me: any, body: any) {
  const limit = Math.min(Number(body.limit ?? 50), 100);
  /* USTOZ IZOLYATSIYASI: o'qituvchi/yordamchi faqat o'z o'quvchilarini ko'radi.
     Admin va o'quvchi — umumiy jadval (o'quvchiga motivatsiya uchun ochiq). */
  const teacherLike = String(me?.role ?? '') === 'teacher' || !!me?.assistant_of;
  let scope: string[] | null = null;
  if (teacherLike) scope = await ownedStudents(ownerKey(me));
  const emptyId = '00000000-0000-0000-0000-000000000000';
  const ids = scope ? (scope.length ? scope : [emptyId]) : null;
  let qP = sb.from('profiles').select('id,first_name,last_name,username,photo_url');
  let qA = sb.from('test_attempts').select('student_id,score').in('status', ['submitted', 'auto_finished']);
  let qS = sb.from('study_points').select('student_id,points');
  let qL = sb.from('lesson_progress').select('student_id,stars');
  if (ids) {
    qP = qP.in('id', ids);
    qA = qA.in('student_id', ids);
    qS = qS.in('student_id', ids);
    qL = qL.in('student_id', ids);
  }
  const [{ data: profs }, { data: atts }, { data: pts }, { data: prog }] = await Promise.all([
    qP.limit(3000), qA.limit(20000), qS.limit(20000), qL.limit(20000),
  ]);
  const agg = new Map<string, { quiz: number; cards: number; stars: number; tests: number }>();
  const row = (id: string) => {
    if (!agg.has(id)) agg.set(id, { quiz: 0, cards: 0, stars: 0, tests: 0 });
    return agg.get(id)!;
  };
  for (const a of atts ?? []) { const r = row(a.student_id); r.quiz += Number(a.score ?? 0); r.tests += 1; }
  for (const p of pts ?? []) { const r = row(p.student_id); r.cards += Number(p.points ?? 0); }
  for (const p of prog ?? []) { const r = row(p.student_id); r.stars += Number(p.stars ?? 0); }

  const byId = new Map((profs ?? []).map((p: any) => [p.id, p]));
  const list = [...agg.entries()].map(([id, v]) => {
    const p: any = byId.get(id) ?? {};
    return {
      id,
      name: [p.first_name, p.last_name].filter(Boolean).join(' ') || p.username || 'O‘quvchi',
      photo_url: photo(p.photo_url),
      points: v.quiz + v.cards + v.stars,
      quiz: v.quiz, cards: v.cards, stars: v.stars, tests: v.tests,
    };
  }).filter((r) => r.points > 0)
    .sort((a, b) => b.points - a.points)
    .map((r, i) => ({ ...r, rank: i + 1 }));

  const meRow = list.find((r) => r.id === me.id) ?? null;
  return { top: list.slice(0, limit), me: meRow, total: list.length };
}

/** asosiy handler — loader shu funksiyani chaqiradi */
export default async function handle(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const body = await req.json().catch(() => ({}));
    const me = await auth(req, body);
    const map: Record<string, (me: any, body: any) => Promise<unknown>> = {
      lesson_quiz: lessonQuiz,
      lesson_note: lessonNote,
      lesson_points: lessonPoints,
      lesson_answers: lessonAnswers,
      quiz_submit: quizSubmit,
      cards_list: cardsList,
      card_swipe: cardSwipe,
      points_board: pointsBoard,
    };
    const fn = map[body.action as string];
    if (!fn) throw new HttpError(400, `Noma'lum action: ${body.action}`);
    return json({ ok: true, data: await fn(me, body) });
  } catch (e) {
    const err = e as HttpError;
    return json({ ok: false, error: err.message ?? 'Server xatosi' }, err.status ?? 500);
  }
}
