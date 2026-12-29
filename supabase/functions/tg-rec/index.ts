// Supabase Edge Function: tg-rec
// Jonli dars yozuvi — VAQT CHEKLOVI YO'Q.
// Yozuv 5 soniyalik bo'laklarga bo'linib Storage'ga yuboriladi (telefon xotirasida
// to'planmaydi), tugagach server bo'laklarni birlashtirib bitta fayl qaytaradi.
//   rec_chunk  { recId, index, fileBase64 }
//   rec_finish { recId, mime } -> { path, size, parts }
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
const BUCKET = 'receipts';
const PART_LIMIT = 300 * 1024 * 1024; // 300MB gacha birlashtiradi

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

const cleanId = (v: unknown) => String(v ?? '').replace(/[^a-zA-Z0-9-]/g, '').slice(0, 64);

async function recChunk(me: any, body: any) {
  const recId = cleanId(body.recId);
  if (!recId) throw new HttpError(400, 'recId kerak');
  if (!body.fileBase64) throw new HttpError(400, 'bo`lak bo`sh');
  const bytes = Uint8Array.from(atob(body.fileBase64), (c) => c.charCodeAt(0));
  const idx = String(Math.max(0, Number(body.index ?? 0))).padStart(5, '0');
  const path = `rec/${me.id}/${recId}/${idx}.part`;
  const { error } = await sb.storage.from(BUCKET).upload(path, bytes, {
    contentType: 'application/octet-stream', upsert: true,
  });
  if (error) throw new HttpError(500, error.message);
  return { index: Number(body.index ?? 0), size: bytes.length };
}

async function recFinish(me: any, body: any) {
  const recId = cleanId(body.recId);
  if (!recId) throw new HttpError(400, 'recId kerak');
  const { data: files, error } = await sb.storage.from(BUCKET)
    .list(`rec/${me.id}/${recId}`, { limit: 2000, sortBy: { column: 'name', order: 'asc' } });
  if (error) throw new HttpError(500, error.message);
  const parts = (files ?? []).filter((f: any) => f.name.endsWith('.part'));
  if (!parts.length) throw new HttpError(400, 'Yozuv bo`laklari topilmadi');

  const chunks: Uint8Array[] = [];
  let total = 0;
  for (const f of parts) {
    const { data } = await sb.storage.from(BUCKET).download(`rec/${me.id}/${recId}/${f.name}`);
    if (!data) continue;
    const buf = new Uint8Array(await data.arrayBuffer());
    chunks.push(buf);
    total += buf.length;
    if (total > PART_LIMIT) break;
  }
  if (!total) throw new HttpError(400, 'Yozuv bo`sh');

  const merged = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) { merged.set(c, off); off += c.length; }

  const mime = String(body.mime ?? 'video/webm');
  const ext = mime.includes('mp4') ? 'mp4' : mime.includes('audio') ? 'webm' : 'webm';
  const path = `chat/rec/${crypto.randomUUID()}.${ext}`;
  const { error: upErr } = await sb.storage.from(BUCKET).upload(path, merged, { contentType: mime });
  if (upErr) throw new HttpError(500, upErr.message);

  await sb.storage.from(BUCKET).remove(parts.map((f: any) => `rec/${me.id}/${recId}/${f.name}`));
  return { path, size: total, parts: chunks.length, mime };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const body = await req.json().catch(() => ({}));
    const initData = body.initData ?? req.headers.get('x-telegram-init-data') ?? '';
    if (!initData) throw new HttpError(401, 'initData yo`q — ilovani Telegram ichida oching');
    const tg = await verifyInitData(initData);
    const { data: me } = await sb.from('profiles').select('id,first_name,role').eq('telegram_id', tg.id).maybeSingle();
    if (!me) throw new HttpError(404, 'Profil topilmadi — botga /start yuboring');

    const map: Record<string, (me: any, body: any) => Promise<unknown>> = {
      rec_chunk: recChunk,
      rec_finish: recFinish,
    };
    const fn = map[body.action as string];
    if (!fn) throw new HttpError(400, `Noma'lum action: ${body.action}`);
    return json({ ok: true, data: await fn(me, body) });
  } catch (e) {
    const err = e as HttpError;
    return json({ ok: false, error: err.message ?? 'Server xatosi' }, err.status ?? 500);
  }
});
