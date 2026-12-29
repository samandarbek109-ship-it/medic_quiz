// Supabase Edge Function: tg-pay
// To'lov cheki: rasm bazaga (receipts bucket) yuklanadi va ustoz/adminlarga
// TELEGRAMGA RASM BILAN yuboriladi (avval faqat matn ketardi).
// Faqat bitta action: payment_receipt.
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

const fmtSom = (n: number) => n.toLocaleString('ru-RU');

async function staffTelegramIds(): Promise<number[]> {
  const { data } = await sb.from('profiles').select('telegram_id').in('role', ['teacher', 'admin']).eq('is_blocked', false);
  return (data ?? []).map((r: any) => r.telegram_id).filter(Boolean);
}

async function sendText(tgIds: number[], text: string) {
  await Promise.all(tgIds.map((id) =>
    fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: id, text, parse_mode: 'HTML' }),
    }).catch(() => null)));
}

/** chek rasmini telegramga multipart bilan yuborish */
async function sendPhoto(tgIds: number[], bytes: Uint8Array, mime: string, caption: string) {
  const ext = mime.includes('png') ? 'png' : mime.includes('webp') ? 'webp' : 'jpg';
  await Promise.all(tgIds.map(async (id) => {
    try {
      const form = new FormData();
      form.append('chat_id', String(id));
      form.append('caption', caption);
      form.append('parse_mode', 'HTML');
      form.append('photo', new Blob([bytes], { type: mime || 'image/jpeg' }), `chek.${ext}`);
      const r = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendPhoto`, { method: 'POST', body: form });
      return r.ok;
    } catch { return null; }
  }));
}

async function paymentReceipt(me: any, body: any) {
  const mime = String(body.mime ?? 'image/jpeg');
  let path: string | null = null;
  let bytes: Uint8Array | null = null;

  if (body.fileBase64) {
    bytes = Uint8Array.from(atob(body.fileBase64), (c) => c.charCodeAt(0));
    if (bytes.length > 25 * 1024 * 1024) throw new HttpError(413, 'Rasm 25MB dan oshmasligi kerak');
    const ext = (mime.split('/')[1] ?? 'jpg').split(';')[0].replace(/[^a-z0-9]/gi, '') || 'jpg';
    const p = `receipts/${me.id}/${Date.now()}.${ext}`;
    const { error } = await sb.storage.from('receipts').upload(p, bytes, { contentType: mime, upsert: true });
    if (!error) path = p;
  }

  const { data, error } = await sb.from('payments').insert({
    student_id: me.id,
    amount_uzs: Number(body.amount ?? 0),
    method: body.method ?? 'manual',
    receipt_url: path,
    status: 'pending',
    period_days: Number(body.periodDays ?? 30),
  }).select().single();
  if (error) throw new HttpError(500, error.message);

  const staff = await staffTelegramIds();
  const caption =
    `🧾 <b>To‘lov cheki</b>\n` +
    `👤 ${me.first_name ?? ''} ${me.last_name ?? ''}\n`.replace(/\s+\n/, '\n') +
    (me.username ? `🔗 @${me.username}\n` : '') +
    `💰 ${fmtSom(Number(body.amount ?? 0))} so‘m · ${Number(body.periodDays ?? 30)} kun\n` +
    `🕒 ${new Date().toLocaleString('uz-UZ', { timeZone: 'Asia/Tashkent' })}`;

  if (bytes && BOT_TOKEN) {
    try { await sendPhoto(staff, bytes, mime, caption); } catch { await sendText(staff, caption); }
  } else {
    await sendText(staff, caption);
  }
  return data;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const body = await req.json().catch(() => ({}));
    const initData = body.initData ?? req.headers.get('x-telegram-init-data') ?? '';
    if (!initData) throw new HttpError(401, 'initData yo`q — ilovani Telegram ichida oching');
    const tg = await verifyInitData(initData);
    const { data: me } = await sb.from('profiles').select('*').eq('telegram_id', tg.id).maybeSingle();
    if (!me) throw new HttpError(404, 'Profil topilmadi — botga /start yuboring');
    if (body.action !== 'payment_receipt') throw new HttpError(400, `Noma'lum action: ${body.action}`);
    return json({ ok: true, data: await paymentReceipt(me, body) });
  } catch (e) {
    const err = e as HttpError;
    return json({ ok: false, error: err.message ?? 'Server xatosi' }, err.status ?? 500);
  }
});
