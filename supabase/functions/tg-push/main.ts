// Supabase Edge Function: tg-push
// Darsni Telegram guruhlarga yuborish (video dars + qoida + kitob/PDF + ilova tugmasi).
//   lesson_push { lessonId, chatId? }  — faqat ustoz/admin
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

/** Telegram WebApp initData imzosini tekshirish (HMAC-SHA256) */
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

async function tgApi(method: string, payload: unknown): Promise<any> {
  if (!BOT) return null;
  try {
    const r = await fetch(`https://api.telegram.org/bot${BOT}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return await r.json().catch(() => null);
  } catch { return null; }
}

const cutText = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

/* ---------------- USTOZ ISH MAYDONI (tenant) ---------------- */
const isAssistant = (me: any) => !!me?.assistant_of;
const ownerOf = (me: any) => String(me?.assistant_of ?? me?.id ?? '');
function scopeOwner(me: any, body: any): string | null {
  if (me.role === 'admin' && !isAssistant(me)) return String(body?.asUserId ?? '').trim() || null;
  return ownerOf(me);
}

async function lessonPush(me: any, body: any) {
  const lessonId = String(body.lessonId ?? '');
  if (!lessonId) throw new HttpError(400, 'lessonId kerak');
  const owner = scopeOwner(me, body);

  const { data: lesson } = await sb.from('lessons')
    .select('id,title,video_url,page_url,pdf_url,order_index,teacher_id').eq('id', lessonId).maybeSingle();
  if (!lesson) throw new HttpError(404, 'Dars topilmadi');
  if (owner && lesson.teacher_id && lesson.teacher_id !== owner) {
    throw new HttpError(403, 'Bu dars boshqa ustozniki');
  }

  const [{ data: note }, { data: links }] = await Promise.all([
    sb.from('lesson_notes').select('body').eq('lesson_id', lessonId).maybeSingle(),
    sb.from('lesson_tests').select('test_id').eq('lesson_id', lessonId).limit(5),
  ]);
  const hasTest = !!((links ?? []).length);

  let chats = (await sb.from('bot_groups').select('chat_id,title,kind')).data ?? [];
  const onlyChat = Number(body.chatId ?? 0);
  if (onlyChat) chats = chats.filter((c: any) => Number(c.chat_id) === onlyChat);
  if (!chats.length) return { sent: 0, chats: 0, note: 'Bot hali biror guruhga qo‘shilmagan' };

  const video = String(lesson.video_url ?? '').trim();
  const pdf = String(lesson.pdf_url ?? '').trim();
  const rules = cutText(String(note?.body ?? '').trim(), 1500);
  const head = `📚 <b>${lesson.title}</b>`;
  const tail =
    (rules ? `\n\n📖 <b>Qoida</b>\n${rules}` : '') +
    (hasTest ? '\n\n📝 <b>Test:</b> ilovada shu dars ichida (📝 Test tugmasi)' : '') +
    (pdf ? `\n\n📄 <b>Kitob:</b> ${pdf}` : '');

  const page = String(lesson.page_url ?? '').trim();
  const videoSrc = video.startsWith('tg:') ? video.slice(3) : video;
  const FN = `${Deno.env.get('SUPABASE_URL')}/functions/v1`;
  const pageLink = page ? `${FN}/tg-file?lesson=${lessonId}&kind=page` : '';
  const videoLink = video
    ? /^https?:/i.test(video) ? video : `${FN}/tg-file?lesson=${lessonId}&kind=video`
    : '';
  const row: any[] = [];
  if (videoLink) row.push({ text: '🎬 Video', url: videoLink });
  if (pageLink) row.push({ text: '📄 Sahifa', url: pageLink });
  const kb = {
    inline_keyboard: [
      ...(row.length ? [row] : []),
      [{ text: '📖 Darsni ilovada ochish', url: APP }],
    ],
  };
  let sent = 0;

  for (const c of chats) {
    let ok = false;
    if (video) {
      const r = await tgApi('sendVideo', {
        chat_id: c.chat_id,
        video: videoSrc,
        caption: cutText(`${head}\n🎥 Video dars  ·  📄 Sahifa`, 1000),
        parse_mode: 'HTML',
        supports_streaming: true,
        reply_markup: kb,
      });
      ok = !!r?.ok;
      if (!ok) {
        const r2 = await tgApi('sendMessage', {
          chat_id: c.chat_id,
          text: cutText(`${head}\n\n🎥 <b>Video dars</b>\n${video}${tail}`, 3900),
          parse_mode: 'HTML',
          disable_web_page_preview: false,
          reply_markup: kb,
        });
        ok = !!r2?.ok;
      }
    }
    if (!ok) {
      const r3 = await tgApi('sendMessage', {
        chat_id: c.chat_id,
        text: cutText(`${head}${tail || '\n\nDars ilovada ochiladi.'}`, 3900),
        parse_mode: 'HTML',
        reply_markup: kb,
      });
      ok = !!r3?.ok;
    }
    if (page) {
      const src = page.startsWith('tg:') ? page.slice(3) : page;
      const capPage = cutText(`📄 <b>Sahifa</b> · ${lesson.title}\n<a href="${pageLink}">kattalashtirib ochish ↗</a>`, 900);
      const ph = await tgApi('sendPhoto', {
        chat_id: c.chat_id, photo: src, caption: capPage, parse_mode: 'HTML',
      });
      if (!ph?.ok) {
        await tgApi('sendDocument', {
          chat_id: c.chat_id, document: src, caption: capPage, parse_mode: 'HTML',
        });
      }
      await new Promise((r) => setTimeout(r, 200));
    }
    if (pdf) {
      await tgApi('sendDocument', {
        chat_id: c.chat_id,
        document: pdf,
        caption: cutText(`📄 ${lesson.title} — kitob`, 900),
        parse_mode: 'HTML',
      });
    }
    if (ok) sent += 1;
    await new Promise((r) => setTimeout(r, 120));
  }

  await sb.from('audit_logs').insert({
    actor_id: me.id, action: 'lesson_pushed', entity: 'lesson', entity_id: lessonId,
    meta: { chats: chats.length, sent },
  }).then(() => {}, () => {});

  return { sent, chats: chats.length, video: !!video, page: !!page, pdf: !!pdf, rules: !!rules };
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

    const map: Record<string, (me: any, body: any) => Promise<unknown>> = { lesson_push: lessonPush };
    const fn = map[body.action as string];
    if (!fn) throw new HttpError(400, `Noma'lum action: ${body.action}`);
    return json({ ok: true, data: await fn(me, body) });
  } catch (e) {
    const err = e as HttpError;
    return json({ ok: false, error: err.message ?? 'Server xatosi' }, err.status ?? 500);
  }
}
