// Supabase Edge Function: tg-agent
// AI agentlar tizimi:
//  · agent_brief   — o'quvchiga shaxsiy murabbiy (natijalar + motivatsiya + reja)
//  · agent_teams   — har bir guruh chatiga «AI Ustoz» agentini avtomatik qo'shish
//  · agent_catalog — guruhlar va agentlar holati (ustoz/admin uchun)
//  · agent_cmd     — bosh agent: ustoz buyrug'ini guruh agentlariga taqsimlab bajaradi
//  · group_agent   — guruh ichida agentga savol → agent guruhga javob yozadi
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
const BOT = Deno.env.get('BOT_TOKEN') ?? '';
const KEY = Deno.env.get('AI_API_KEY') ?? Deno.env.get('GEMINI_API_KEY') ?? '';
const MODEL = Deno.env.get('AI_MODEL') ?? 'gemini-3.5-flash-lite';
const BASE = (Deno.env.get('GEMINI_NATIVE') ?? 'https://generativelanguage.googleapis.com/v1beta').replace(/\/$/, '');
const AGENT_NAME = 'AI Ustoz';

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

/* ---------------- AI ---------------- */
async function ask(prompt: string, system: string, maxTokens = 900): Promise<string> {
  if (!KEY) throw new Error('AI kaliti sozlanmagan');
  const res = await fetch(`${BASE}/models/${MODEL}:generateContent?key=${KEY}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.75, maxOutputTokens: maxTokens },
    }),
  });
  const out: any = await res.json().catch(() => null);
  if (!res.ok) throw new Error(out?.error?.message ?? `AI xatosi (${res.status})`);
  const text = (out?.candidates?.[0]?.content?.parts ?? []).map((p: any) => p?.text ?? '').join('').trim();
  if (!text) throw new Error('AI bo‘sh javob qaytardi');
  return text;
}

const SYSTEM_UZ =
  'Sen «AI Ustoz» — arab tili va tibbiyot fanlaridan o‘qituvchining yordamchisisan. ' +
  'Har doim o‘zbek tilida (lotin yozuvida) yozasan. Qisqa, iliq, aniq va dalda beruvchi bo‘l. ' +
  'Raqamlarni o‘ylab topmaysan — faqat berilgan ma’lumotdan foydalanasan. Emoji kam ishlat. ' +
  'QAT’IY: diniy ibora, duo, duo-tabrik, «alaykum», «barakalla», «inshaalloh» kabi so‘zlarni ISHLATMA — ' +
  'oddiy, jonli, odamzod kabi gapir: «Salom», «Zo‘r», «Yaxshi», «Rahmat» kabi so‘zlar bilan.';

/* ---------------- auth ---------------- */
async function auth(req: Request, body: any) {
  const botKey = req.headers.get('x-bot-key') ?? '';
  if (BOT && botKey === BOT) {
    const tid = Number(body.telegramId ?? 0);
    if (!tid) throw new HttpError(400, 'telegramId kerak');
    const { data: me } = await sb.from('profiles').select('*').eq('telegram_id', tid).maybeSingle();
    if (!me) throw new HttpError(404, 'Profil topilmadi');
    return me;
  }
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
    if (Math.abs(Date.now() / 1000 - authDate) > 86400) throw new HttpError(401, 'initData muddati o`tgan');
    const secret = await sign(enc.encode('WebAppData'), BOT);
    const build = (skip: boolean) =>
      [...params.entries()]
        .filter(([k]) => k !== 'hash' && !(skip && k === 'signature'))
        .sort(([a], [b]) => (a < b ? -1 : 1))
        .map(([k, v]) => `${k}=${v}`).join('\n');
    let ok = false;
    for (const skip of [false, true]) if (hex(await sign(secret, build(skip))) === hash) ok = true;
    if (!ok) throw new HttpError(401, 'imzo noto‘g‘ri');
  }
  const { data: me } = await sb.from('profiles').select('*').eq('telegram_id', tg.id).maybeSingle();
  if (!me) throw new HttpError(404, 'Profil topilmadi — botga /start yuboring');
  return me;
}

const isStaff = (me: any) => ['admin', 'teacher'].includes(me.role) || !!me?.assistant_of;

/* ---------------- agent profili ---------------- */
async function agentProfile() {
  const { data } = await sb.from('profiles').select('id').eq('telegram_id', -777001).maybeSingle();
  if (data?.id) return data.id;
  const { data: created, error } = await sb.from('profiles').insert({
    telegram_id: -777001, first_name: AGENT_NAME, username: 'ai_ustoz', role: 'teacher',
  }).select('id').single();
  if (error) throw new HttpError(500, error.message);
  return created.id;
}

/* ---------------- 1) o'quvchi uchun murabbiy ---------------- */
async function brief(me: any) {
  const [{ data: prog }, { data: atts }, { data: pts }, { data: lessons }] = await Promise.all([
    sb.from('lesson_progress').select('lesson_id,completed,tests_passed,stars,score,updated_at').eq('student_id', me.id),
    sb.from('test_attempts').select('score,max_score,status,finished_at,tests(title,lesson_id)')
      .eq('student_id', me.id).in('status', ['submitted', 'auto_finished'])
      .order('finished_at', { ascending: false }).limit(20),
    sb.from('study_points').select('points').eq('student_id', me.id).limit(2000),
    sb.from('lessons').select('id,title,module_id,duration_min').order('order_index').limit(60),
  ]);

  const doneIds = new Set((prog ?? []).filter((p: any) => p.completed).map((p: any) => p.lesson_id));
  const next = (lessons ?? []).find((l: any) => !doneIds.has(l.id)) ?? null;
  const quiz = (atts ?? []).reduce((s: number, a: any) => s + Number(a.score ?? 0), 0);
  const cards = (pts ?? []).reduce((s: number, p: any) => s + Number(p.points ?? 0), 0);
  const stars = (prog ?? []).reduce((s: number, p: any) => s + Number(p.stars ?? 0), 0);
  const last = (atts ?? [])[0] ?? null;

  const facts = [
    `O‘quvchi: ${[me.first_name, me.last_name].filter(Boolean).join(' ') || 'o‘quvchi'}`,
    `Test ballari: ${quiz} · flehkard ballari: ${cards} · yulduzlar: ${stars}`,
    `Yakunlangan darslar: ${doneIds.size} / ${(lessons ?? []).length}`,
    last ? `Oxirgi test: ${last.tests?.title ?? 'test'} — ${last.score}/${last.max_score}` : 'Hali test topshirilmagan',
    next ? `Keyingi ochiq dars: ${next.title}` : 'Barcha darslar yakunlangan',
  ].join('\n');

  let text = '';
  try {
    text = await ask(
      `${facts}\n\nShu ma’lumot asosida o‘quvchiga 5-7 qatordan iborat shaxsiy xabar yoz:\n` +
      '1) erishgan yutuqlarini aytib, samimiy maqtov;\n' +
      '2) bitta aniq keyingi qadam (qaysi dars, qaysi test yoki nechta karta);\n' +
      '3) rag‘batlantiruvchi yakuniy gap. Faqat matn, ro‘yxat belgilarisiz.',
      SYSTEM_UZ, 500,
    );
  } catch {
    text = `Salom, ${me.first_name ?? 'do‘stim'}! ` +
      `Hozirgacha ${quiz} test bali va ${cards} flehkard bali to‘pladingiz (${stars} yulduz). ` +
      (next ? `Keyingi qadam: «${next.title}» darsini ochib, testini ishlang — har savol 10 ball. ` : 'Barcha darslar yakunlangan, zo‘r! ') +
      'Har kuni 5 daqiqa — va natija ancha yuqori bo‘ladi. Sizga ishonaman!';
  }

  return {
    text,
    stats: { quiz, cards, stars, done: doneIds.size, total: (lessons ?? []).length, next: next?.title ?? null, nextId: next?.id ?? null },
  };
}

/* ---------------- 2) guruh agentlarini ta'minlash ---------------- */
async function teams(me: any) {
  if (!isStaff(me)) throw new HttpError(403, 'Faqat ustoz/admin');
  const agentId = await agentProfile();
  const { data: rooms } = await sb.from('chat_rooms').select('id,kind,group_id,title');
  const groupRooms = (rooms ?? []).filter((r: any) => r.group_id || r.kind === 'group');
  const { data: existing } = await sb.from('chat_room_members').select('room_id').eq('profile_id', agentId);
  const have = new Set((existing ?? []).map((e: any) => e.room_id));

  const missing = groupRooms.filter((r: any) => !have.has(r.id)).map((r: any) => ({ room_id: r.id, profile_id: agentId }));
  if (missing.length) await sb.from('chat_room_members').insert(missing);

  return { rooms: groupRooms.length, joined: missing.length, agentId };
}

/* ---------------- 3) guruhlar ro'yxati ---------------- */
async function catalog(me: any) {
  if (!isStaff(me)) throw new HttpError(403, 'Faqat ustoz/admin');
  const agentId = await agentProfile();
  const [{ data: groups }, { data: rooms }, { data: mem }] = await Promise.all([
    sb.from('groups').select('id,name,is_active').order('created_at'),
    sb.from('chat_rooms').select('id,kind,group_id,title'),
    sb.from('chat_room_members').select('room_id').eq('profile_id', agentId),
  ]);
  const have = new Set((mem ?? []).map((m: any) => m.room_id));
  const out = (groups ?? []).map((g: any) => {
    const room = (rooms ?? []).find((r: any) => r.group_id === g.id);
    return { id: g.id, name: g.name, active: g.is_active, roomId: room?.id ?? null, hasAgent: room ? have.has(room.id) : false };
  });
  return { groups: out, agentId, withAgent: out.filter((g) => g.hasAgent).length };
}

/* ---------------- 4) bosh agent: buyruqni guruhlarga taqsimlash ---------------- */
async function broadcastRoom(roomId: string, payload: Record<string, unknown> = {}) {
  try {
    const url = Deno.env.get('SUPABASE_URL')!;
    const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    await fetch(`${url}/realtime/v1/api/broadcast`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` },
      body: JSON.stringify({ messages: [{ topic: `room:${roomId}`, event: 'msg', payload, private: false }] }),
    });
  } catch { /* ixtiyoriy */ }
}

async function postToRoom(agentId: string, roomId: string, text: string) {
  const { data, error } = await sb.from('messages')
    .insert({ room_id: roomId, sender_id: agentId, kind: 'text', body: text.slice(0, 3500) })
    .select('id').single();
  if (error) throw new HttpError(500, error.message);
  await broadcastRoom(roomId, { id: data.id });
  return data.id;
}

async function cmd(me: any, body: any) {
  if (!isStaff(me)) throw new HttpError(403, 'Faqat ustoz/admin');
  const text = String(body.text ?? '').trim();
  if (!text) throw new HttpError(400, 'text kerak');
  const agentId = await agentProfile();

  // guruhlar (ustoz / yordamchi faqat o'z maydonidagi guruhlar; admin — `asUserId` bilan istalgani)
  const ownerOf = (m: any) => String(m?.assistant_of ?? m?.id ?? '');
  const owner = me.role === 'admin' && !me?.assistant_of ? (String(body?.asUserId ?? '').trim() || null) : ownerOf(me);
  let q = sb.from('groups').select('id,name,teacher_id,chat_rooms(id)');
  if (owner) q = q.eq('teacher_id', owner);
  const { data: groups } = await q;
  const list = (groups ?? []).map((g: any) => ({
    id: g.id, name: g.name, roomId: g.chat_rooms?.[0]?.id ?? g.chat_rooms?.id ?? null,
  }));
  if (!list.length) return { answer: 'Hozircha guruh yo‘q — avval guruh yarating.', done: [] };

  let plan: any = null;
  try {
    const raw = await ask(
      `Guruhlar: ${list.map((g) => `${g.name}`).join(', ')}.\n` +
      `Ustoz buyrug‘i: «${text}»\n\n` +
      'Vazifani JSON ko‘rinishida qaytar (faqat JSON):\n' +
      '{"action":"message"|"poll"|"none","target":"all"|"group_name","text":"guruhga yuboriladigan matn",' +
      '"question":"so‘rovnoma savoli (poll bo‘lsa)","options":["v1","v2"]}\n' +
      'Qoidalar: matn o‘zbek tilida, qisqa va aniq; dars jadvali, eslatma, topshiriq yoki motivatsiya bo‘lsin.',
      'Sen ustozning bosh agentisan. Faqat JSON qaytarasan, izohsiz.', 600,
    );
    plan = JSON.parse(raw.replace(/```json|```/g, '').trim());
  } catch {
    plan = null;
  }

  if (!plan || plan.action === 'none' || !plan.text && plan.action === 'message') {
    return { answer: 'Buyruqdan aniq vazifa ajratolmadim. Masalan: «barcha guruhlarga: ertaga dars 20:00 da» yoki «1-guruhga test eslatmasi yubor».', done: [] };
  }

  const target = String(plan.target ?? 'all');
  const chosen = target === 'all' ? list : list.filter((g) => g.name.toLowerCase().includes(target.toLowerCase()));
  const rooms = (chosen.length ? chosen : list).filter((g) => g.roomId);
  if (!rooms.length) return { answer: 'Guruh chatlari topilmadi.', done: [] };

  const done: { group: string; ok: boolean }[] = [];
  for (const g of rooms) {
    try {
      if (plan.action === 'poll') {
        const options = (Array.isArray(plan.options) ? plan.options : []).map((o: any) => String(o)).slice(0, 6);
        if (options.length >= 2) {
          await sb.from('polls').insert({ group_id: g.id, room_id: g.roomId, question: String(plan.question ?? 'Savol'), options, created_by: me.id });
          await postToRoom(agentId, g.roomId, `📊 So‘rovnoma: ${plan.question ?? ''}\n${options.map((o: string, i: number) => `${i + 1}. ${o}`).join('\n')}`);
        } else {
          await postToRoom(agentId, g.roomId, String(plan.text ?? plan.question ?? ''));
        }
      } else {
        await postToRoom(agentId, g.roomId, String(plan.text ?? ''));
      }
      done.push({ group: g.name, ok: true });
    } catch {
      done.push({ group: g.name, ok: false });
    }
  }

  const okCount = done.filter((d) => d.ok).length;
  return {
    answer: `✅ Bosh agent vazifani bajardi: ${okCount}/${done.length} guruhga yuborildi.` +
      `\n\n${done.map((d) => `${d.ok ? '✓' : '✕'} ${d.group}`).join('\n')}` +
      `\n\nYuborilgan matn: «${String(plan.text ?? plan.question ?? '').slice(0, 240)}»`,
    done,
  };
}

/* ---------------- 4b) sahifa matni + dars bo'yicha ballar ---------------- */
const photo = (p?: string | null) => (!p ? null : /^https?:\/\//i.test(p) ? p : null);

async function lessonNote(me: any, body: any) {
  const lessonId = String(body.lessonId ?? '');
  if (!lessonId) throw new HttpError(400, 'lessonId kerak');
  const { data } = await sb.from('lesson_notes').select('body').eq('lesson_id', lessonId).maybeSingle();
  return { body: data?.body ?? null };
}

async function lessonPoints(me: any, body: any) {
  const lessonId = String(body.lessonId ?? '');
  if (!lessonId) throw new HttpError(400, 'lessonId kerak');
  const { data: tests } = await sb.from('tests').select('id').eq('lesson_id', lessonId);
  const ids = (tests ?? []).map((t: any) => t.id);
  if (!ids.length) return { rows: [], me: null };
  const [{ data: atts }, { data: profs }, { data: cards }] = await Promise.all([
    sb.from('test_attempts').select('student_id,score,max_score')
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
      score: v.score, max: v.max, tries: v.tries, cards: v.cards, total: v.score + v.cards,
    };
  }).sort((a, b) => b.total - a.total).map((r, i) => ({ ...r, rank: i + 1 }));
  return { rows: list.slice(0, 12), me: list.find((r) => r.id === me.id) ?? null };
}

/* ---------------- 5) guruh agenti (guruh ichida javob) ---------------- */
async function groupAgent(me: any, body: any) {
  const roomId = String(body.roomId ?? '');
  const question = String(body.text ?? '').trim();
  if (!roomId || !question) throw new HttpError(400, 'roomId va text kerak');

  const { data: mem } = await sb.from('chat_room_members')
    .select('room_id').eq('room_id', roomId).eq('profile_id', me.id).maybeSingle();
  if (!mem && !isStaff(me)) throw new HttpError(403, 'Bu guruhga ruxsat yo‘q');

  const agentId = await agentProfile();
  await sb.from('chat_room_members').upsert({ room_id: roomId, profile_id: agentId }, { onConflict: 'room_id,profile_id' });
  if (isStaff(me)) await postToRoom(agentId, roomId, `🎯 Yangi topshiriq: ${question}`);

  const { data: recent } = await sb.from('messages')
    .select('body,sender_id,created_at').eq('room_id', roomId)
    .order('created_at', { ascending: false }).limit(10);

  const ctx = (recent ?? []).reverse()
    .filter((m: any) => m.body).map((m: any) => `${m.sender_id === agentId ? 'Agent' : 'A’zo'}: ${m.body}`).join('\n');

  let answer = '';
  try {
    answer = await ask(
      `Guruh suhbati (oxirgi xabarlar):\n${ctx || '(bo‘sh)'}\n\n` +
      `Savol/topshiriq: «${question}»\n\n` +
      'Guruhga qisqa (3-6 qator) foydali javob yoz. Arab tili yoki tibbiyot mavzusi bo‘lsa — misol bilan tushuntir.',
      SYSTEM_UZ, 700,
    );
  } catch {
    answer = 'Hozir javob bera olmadim, birozdan keyin qayta so‘rang.';
  }

  const id = await postToRoom(agentId, roomId, answer);
  return { answer, messageId: id };
}

/** asosiy handler — loader shu funksiyani chaqiradi */
export default async function handle(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const body = await req.json().catch(() => ({}));
    const me = await auth(req, body);
    const map: Record<string, (me: any, body: any) => Promise<unknown>> = {
      agent_brief: brief,
      agent_teams: teams,
      agent_catalog: catalog,
      agent_cmd: cmd,
      group_agent: groupAgent,
      lesson_note: lessonNote,
      lesson_points: lessonPoints,
    };
    const fn = map[body.action as string];
    if (!fn) throw new HttpError(400, `Noma'lum action: ${body.action}`);
    return json({ ok: true, data: await fn(me, body) });
  } catch (e) {
    const err = e as HttpError;
    return json({ ok: false, error: err.message ?? 'Server xatosi' }, err.status ?? 500);
  }
}
