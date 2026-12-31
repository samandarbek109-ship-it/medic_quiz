// Supabase Edge Function: tg-youtube
// Ustozning YouTube kanali darslarini ilovaga olib keladi.
// YouTube Data API kaliti kerak emas — kanal RSS oqimi (videos.xml) ishlatiladi.
// Actions: youtube_get (hamma), youtube_set (o'qituvchi/admin).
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
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function sign(key: Uint8Array, data: string) {
  const k = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(data)));
}
const hex = (buf: Uint8Array) => [...buf].map((b) => b.toString(16).padStart(2, '0')).join('');

/** Telegram initData imzosini tekshiradi (bot token bilan HMAC). */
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

const requireStaff = (me: any) => {
  /* ustoz yordamchisi (profiles.assistant_of) ham ustoz huquqida */
  if (!['teacher', 'admin'].includes(me.role) && !me?.assistant_of) throw new HttpError(403, 'Ruxsat yo`q (o`qituvchi/admin kerak)');
};

const ENT: Record<string, string> = {
  '&amp;': '&', '&quot;': '"', '&#39;': "'", '&apos;': "'", '&lt;': '<', '&gt;': '>', '&nbsp;': ' ',
};
const unescape = (s: string) => s
  .replace(/&#x([0-9a-fA-F]+);/g, (_m, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_m, d) => String.fromCodePoint(Number(d)))
  .replace(/&(amp|quot|#39|apos|lt|gt|nbsp);/g, (m) => ENT[m] ?? m)
  .replace(/\\"/g, '"')
  .replace(/\\n/g, ' ')
  .replace(/\s+/g, ' ')
  .trim();

/** @handle, havola yoki UC... dan kanal identifikatorini ajratib oladi. */
function parseChannelInput(input: string): { kind: 'id' | 'handle'; value: string } | null {
  const s = String(input ?? '').trim();
  if (!s) return null;
  const id = s.match(/UC[\w-]{22}/);
  if (id) return { kind: 'id', value: id[0] };
  const t = s
    .replace(/^https?:\/\//i, '')
    .replace(/^(www\.|m\.)?youtube\.com\/?/i, '')
    .replace(/^\/+/, '');
  const at = t.match(/^@([\w.\-]+)/);
  if (at) return { kind: 'handle', value: at[1] };
  const cu = t.match(/^(?:c|user|channel)\/([\w.\-]+)/i);
  if (cu) return { kind: 'handle', value: cu[1] };
  const bare = t.match(/^([\w.\-]+)$/);
  if (bare) return { kind: 'handle', value: bare[1] };
  return null;
}

async function resolveChannel(input: string): Promise<{ id: string; title?: string } | null> {
  const parsed = parseChannelInput(input);
  if (!parsed) return null;
  if (parsed.kind === 'id') return { id: parsed.value };

  const urls = [
    `https://www.youtube.com/@${parsed.value}`,
    `https://www.youtube.com/c/${parsed.value}`,
    `https://www.youtube.com/user/${parsed.value}`,
  ];
  for (const u of urls) {
    try {
      const res = await fetch(u, {
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 'Accept-Language': 'en-US,en' },
        redirect: 'follow',
      });
      if (!res.ok) continue;
      const html = await res.text();
      const id =
        html.match(/"channelId":"(UC[\w-]{22})"/)?.[1] ??
        html.match(/channel_id=(UC[\w-]{22})/)?.[1] ??
        html.match(/"externalId":"(UC[\w-]{22})"/)?.[1];
      if (id) {
        const title = unescape(html.match(/<meta property="og:title" content="([^"]*)"/)?.[1] ?? '');
        return { id, title: title || undefined };
      }
    } catch {
      // keyingi variantni sinaymiz
    }
  }
  return null;
}

let cache: { at: number; data: any } | null = null;
const TTL = 10 * 60 * 1000;

async function loadConfig(): Promise<any> {
  const { data } = await sb.from('app_settings').select('value').eq('key', 'youtube_channel').maybeSingle();
  return data?.value ?? {};
}

async function youtubeGet(_me: any, body: any) {
  if (cache && Date.now() - cache.at < TTL) return cache.data;
  const cfg = await loadConfig();
  if (!cfg?.channelId) return { channel: null, videos: [] };

  const list = async (playlistId: string) => {
    const res = await fetch(`https://www.youtube.com/feeds/videos.xml?playlist_id=${playlistId}`, {
      headers: { 'User-Agent': 'Mozilla/5.0', 'Accept-Language': 'en-US,en' },
    });
    return res.ok ? res.text() : '';
  };
  const uploads = String(cfg.channelId).startsWith('UC')
    ? `UU${String(cfg.channelId).slice(2)}`
    : '';
  let xml = '';
  try {
    const res = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${cfg.channelId}`, {
      headers: { 'User-Agent': 'Mozilla/5.0', 'Accept-Language': 'en-US,en' },
    });
    xml = res.ok ? await res.text() : '';
  } catch {
    xml = '';
  }
  if (!xml && uploads) xml = await list(uploads);

  const videos = [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)]
    .map((m) => {
      const e = m[1];
      const id = e.match(/<yt:videoId>([^<]+)<\/yt:videoId>/)?.[1] ?? '';
      const title = unescape(e.match(/<title>([^<]*)<\/title>/)?.[1] ?? '');
      const published = e.match(/<published>([^<]+)<\/published>/)?.[1] ?? '';
      const views = e.match(/views="(\d+)"/)?.[1] ?? '0';
      return {
        id,
        title,
        published,
        views: Number(views),
        thumb: `https://i.ytimg.com/vi/${id}/mqdefault.jpg`,
        url: `https://www.youtube.com/watch?v=${id}`,
      };
    })
    .filter((v) => v.id);

  const out = { channel: cfg, videos: videos.slice(0, Math.min(Number(body?.limit ?? 30), 50)) };
  cache = { at: Date.now(), data: out };
  return out;
}

async function youtubeSet(me: any, body: any) {
  requireStaff(me);
  const input = String(body.input ?? '').trim();
  if (!input) throw new HttpError(400, 'Kanal havolasi yoki @handle kerak');

  const resolved = await resolveChannel(input);
  if (!resolved) {
    throw new HttpError(400, 'Kanal topilmadi. YouTube kanal havolasini yoki kanal ID sini (UC...) yuboring');
  }
  const value = {
    channelId: resolved.id,
    title: resolved.title ?? null,
    input,
    setBy: me.telegram_id ?? null,
    setAt: new Date().toISOString(),
  };
  const { error } = await sb
    .from('app_settings')
    .upsert({ key: 'youtube_channel', value, updated_at: new Date().toISOString() });
  if (error) throw new HttpError(500, error.message);
  cache = null;
  return value;
}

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

    const actions: Record<string, (me: any, body: any) => Promise<unknown>> = {
      youtube_get: youtubeGet,
      youtube_set: youtubeSet,
    };
    const fn = actions[body.action as string];
    if (!fn) throw new HttpError(400, `Noma'lum action: ${body.action}`);
    return json({ ok: true, data: await fn(me, body) });
  } catch (e) {
    const err = e as HttpError;
    return json({ ok: false, error: err.message ?? 'Server xatosi' }, err.status ?? 500);
  }
}
