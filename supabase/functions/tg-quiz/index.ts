// Supabase Edge Function: tg-quiz
// Dars ichidagi quiz-testlar, flehkardlar va musobaqa ballari.
// Kichik va tez: bitta so'rov — bitta javob (og'ir join yo'q).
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
    .select('id,first_name,last_name,username,photo_url,role')
    .eq('telegram_id', tg.id).maybeSingle();
  if (!me) throw new HttpError(404, 'Profil topilmadi — botga /start yuboring');
  return me;
}

const photo = (p?: string | null) => (!p ? null : /^https?:\/\//i.test(p) ? p : null);

function starsFor(score: number, max: number) {
  const pct = max > 0 ? (score / max) * 100 : 0;
  return pct >= 90 ? 3 : pct >= 75 ? 2 : pct > 0 ? 1 : 0;
}

/** darsdagi faol testni topish */
async function activeTest(lessonId: string) {
  const { data } = await sb.from('tests')
    .select('id,lesson_id,title,kind,duration_sec,is_active,html,created_at')
    .eq('lesson_id', lessonId).eq('is_active', true)
    .order('created_at', { ascending: true }).limit(5);
  const list = (data ?? []).filter((t: any) => !t.html && t.kind !== 'html');
  return list[0] ?? null;
}

/* ---------------- 1) dars testi ---------------- */
async function lessonQuiz(me: any, body: any) {
  const lessonId = String(body.lessonId ?? '');
  if (!lessonId) throw new HttpError(400, 'lessonId kerak');
  const test = await activeTest(lessonId);
  const { data: prog } = await sb.from('lesson_progress')
    .select('tests_passed,score,stars').eq('student_id', me.id).eq('lesson_id', lessonId).maybeSingle();
  if (!test) return { test: null, questions: [], best: prog ?? null };
  const { data: qs } = await sb.from('questions')
    .select('id,body,options,points,audio_url,order_index')
    .eq('test_id', test.id).order('order_index');
  return {
    test: { id: test.id, title: test.title, duration_sec: test.duration_sec },
    questions: (qs ?? []).map((q: any) => ({
      id: q.id, body: q.body, options: q.options ?? [], points: Number(q.points ?? 10), audio_url: q.audio_url ?? null,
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
    const pts = Number(q.points ?? 10);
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
  let cards = (custom ?? []).map((c: any) => ({ id: c.id, front: c.front, back: c.back }));
  if (!cards.length) {
    // o'qituvchi karta kiritmagan bo'lsa — dars savollaridan avtomatik karta
    const test = await activeTest(lessonId);
    if (test) {
      const { data: qs } = await sb.from('questions')
        .select('id,body,options,correct_index,order_index').eq('test_id', test.id).order('order_index');
      cards = (qs ?? [])
        .filter((q: any) => Array.isArray(q.options) && q.options[q.correct_index])
        .map((q: any) => ({ id: `q-${q.id}`, front: q.body, back: String(q.options[q.correct_index]) }));
    }
  }
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { data: done } = await sb.from('study_points')
    .select('ref_id').eq('student_id', me.id).eq('kind', 'card').gte('created_at', since);
  const doneSet = new Set((done ?? []).map((d: any) => d.ref_id));
  return { cards: cards.map((c: any) => ({ ...c, done: doneSet.has(c.id) })) };
}

/** karta ko'rildi — kuniga bir marta 2 ball */
async function cardSwipe(me: any, body: any) {
  const cardId = String(body.cardId ?? '');
  const lessonId = body.lessonId ? String(body.lessonId) : null;
  if (!cardId) throw new HttpError(400, 'cardId kerak');
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { data: prev } = await sb.from('study_points')
    .select('id').eq('student_id', me.id).eq('kind', 'card').eq('ref_id', cardId)
    .gte('created_at', since).limit(1).maybeSingle();
  if (prev) return { awarded: 0 };
  await sb.from('study_points').insert({ student_id: me.id, kind: 'card', ref_id: cardId, lesson_id: lessonId, points: 2 });
  return { awarded: 2 };
}

/* ---------------- 3b) sahifa matni ---------------- */
async function lessonNote(me: any, body: any) {
  const lessonId = String(body.lessonId ?? '');
  if (!lessonId) throw new HttpError(400, 'lessonId kerak');
  const { data } = await sb.from('lesson_notes').select('body').eq('lesson_id', lessonId).maybeSingle();
  return { body: data?.body ?? null };
}

/* ---------------- 3c) dars bo'yicha kim qancha ball olgan ---------------- */
async function lessonPoints(me: any, body: any) {
  const lessonId = String(body.lessonId ?? '');
  if (!lessonId) throw new HttpError(400, 'lessonId kerak');
  const { data: tests } = await sb.from('tests').select('id').eq('lesson_id', lessonId);
  const ids = (tests ?? []).map((t: any) => t.id);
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

/* ---------------- 4) musobaqa jadvali ---------------- */
async function pointsBoard(me: any, body: any) {
  const limit = Math.min(Number(body.limit ?? 50), 100);
  const [{ data: profs }, { data: atts }, { data: pts }, { data: prog }] = await Promise.all([
    sb.from('profiles').select('id,first_name,last_name,username,photo_url').limit(3000),
    sb.from('test_attempts').select('student_id,score').in('status', ['submitted', 'auto_finished']).limit(20000),
    sb.from('study_points').select('student_id,points').limit(20000),
    sb.from('lesson_progress').select('student_id,stars').limit(20000),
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
      points: v.quiz + v.cards + v.stars * 5,
      quiz: v.quiz, cards: v.cards, stars: v.stars, tests: v.tests,
    };
  }).filter((r) => r.points > 0)
    .sort((a, b) => b.points - a.points)
    .map((r, i) => ({ ...r, rank: i + 1 }));

  const meRow = list.find((r) => r.id === me.id) ?? null;
  return { top: list.slice(0, limit), me: meRow, total: list.length };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const body = await req.json().catch(() => ({}));
    const me = await auth(req, body);
    const map: Record<string, (me: any, body: any) => Promise<unknown>> = {
      lesson_quiz: lessonQuiz,
      lesson_note: lessonNote,
      lesson_points: lessonPoints,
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
});
