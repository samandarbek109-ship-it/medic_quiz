// Supabase Edge Function: tg-youtube-feed
// Ustozning YouTube kanali darslarini to'liq ro'yxat bilan qaytaradi (ochiq GET, kalitsiz).
// YouTube Data API kaliti kerak emas: kanal sahifasi + innertube "browse" davomi (continuation)
// orqali BARCHA videolar olinadi. Natija app_settings.youtube_videos ichida keshlanadi.
//   GET /functions/v1/tg-youtube-feed          → keshdan (yoki birinchi marta yig'ib)
//   GET /functions/v1/tg-youtube-feed?refresh=1 → majburan yangilash (60 s dan keyin)
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, content-type, x-client-info, apikey',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};
const sb = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  { auth: { persistSession: false } },
);

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const HEADERS = { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9' };
const CACHE_TTL = 3 * 60 * 60 * 1000; // 3 soat
const MIN_REFRESH = 5 * 1000;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=300' },
  });

const ENT: Record<string, string> = {
  '&amp;': '&', '&quot;': '"', '&#39;': "'", '&apos;': "'", '&lt;': '<', '&gt;': '>', '&nbsp;': ' ',
};
const unescape = (s: string) =>
  s
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_m, d) => String.fromCodePoint(Number(d)))
    .replace(/&(amp|quot|#39|apos|lt|gt|nbsp);/g, (m) => ENT[m] ?? m)
    .replace(/\\u([0-9a-fA-F]{4})/g, (_m, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\\"/g, '"')
    .replace(/\\n/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

type Video = {
  id: string;
  title: string;
  published: string;
  views: number;
  thumb: string;
  url: string;
  book: number | null;
  lesson: number | null;
  page: number | null;
};

/** "Madina 1-kitob 3-dars 5-sahifa" → {book:1, lesson:3, page:5} */
function metaOf(title: string): Pick<Video, 'book' | 'lesson' | 'page'> {
  const t = title.toLowerCase();
  const num = (re: RegExp) => {
    const m = t.match(re);
    return m ? Number(m[1]) : null;
  };
  const book = num(/(\d{1,2})\s*[-–]?\s*(?:kitob|китоб)/);
  const lesson = num(/(\d{1,3})\s*[-–]?\s*(?:dars|дарс|дарс|урок)/);
  const page = num(/(\d{1,3})\s*[-–]?\s*(?:sahifa|саҳифа|bet|стр)/);
  return { book, lesson, page };
}

/** chuqur qidiruv: obyekt ichidan birinchi shu kalitni topadi */
function findKey(obj: any, key: string, depth = 0): any {
  if (!obj || typeof obj !== 'object' || depth > 24) return null;
  if (Array.isArray(obj)) {
    for (const v of obj) {
      const r = findKey(v, key, depth + 1);
      if (r) return r;
    }
    return null;
  }
  if (obj[key]) return obj[key];
  for (const k of Object.keys(obj)) {
    const r = findKey(obj[k], key, depth + 1);
    if (r) return r;
  }
  return null;
}

function pushVideo(
  out: Video[], seen: Set<string>,
  id: string, title: string, published: string, views: number,
) {
  if (!/^[\w-]{11}$/.test(id) || seen.has(id) || !title) return;
  seen.add(id);
  out.push({
    id,
    title,
    published,
    views,
    thumb: `https://i.ytimg.com/vi/${id}/mqdefault.jpg`,
    url: `https://www.youtube.com/watch?v=${id}`,
    ...metaOf(title),
  });
}

const textOf = (o: any): string =>
  o?.simpleText ?? o?.runs?.map((r: any) => r?.text ?? '').join('') ?? o?.content ?? '';

/** innertube JSON obyektidan videolarni yig'ish (eski videoRenderer + yangi lockupViewModel) */
function collectJson(node: any, out: Video[], seen: Set<string>, depth = 0) {
  if (!node || typeof node !== 'object' || depth > 26) return;
  if (Array.isArray(node)) {
    for (const v of node) collectJson(v, out, seen, depth + 1);
    return;
  }
  const vr = node.videoRenderer;
  if (vr?.videoId) {
    pushVideo(
      out, seen, vr.videoId,
      unescape(textOf(vr.title)),
      textOf(vr.publishedTimeText),
      Number(String(textOf(vr.viewCountText)).replace(/\D/g, '') || 0),
    );
  }
  const lv = node.lockupViewModel;
  if (lv?.contentId) {
    const meta = lv.metadata?.lockupMetadataViewModel;
    const parts: any[] = [];
    for (const row of meta?.metadata?.metadataRows ?? []) {
      for (const part of row?.metadataParts ?? []) parts.push(String(part?.text?.content ?? ''));
    }
    const published = parts.find((p) => /ago|oldin|назад/i.test(p)) ?? '';
    const viewsRaw = parts.find((p) => /views|ko['’]rish|просмотр/i.test(p)) ?? '';
    pushVideo(out, seen, lv.contentId, unescape(textOf(meta?.title)), published, Number(viewsRaw.replace(/\D/g, '') || 0));
  }
  for (const k of Object.keys(node)) collectJson(node[k], out, seen, depth + 1);
}

/** ytInitialData / innertube javobidan keyingi sahifa tokeni */
function nextToken(data: any): string {
  const ci = findKey(data, 'continuationItemRenderer');
  const t = ci?.continuationEndpoint?.continuationCommand?.token;
  if (t) return t;
  const nc = findKey(data, 'nextContinuationData');
  return nc?.continuation ?? '';
}

/** zaxira yo'l: xom HTML/JSON matnidan regex bilan yig'ish */
function collect(text: string, out: Video[], seen: Set<string>) {
  for (const chunk of text.split('"videoRenderer":{"').slice(1)) {
    const id = chunk.match(/^"videoId":"([\w-]{11})"/)?.[1] ?? '';
    const title =
      chunk.match(/"title":\{"runs":\[\{"text":"((?:[^"\\]|\\.)*)"/)?.[1] ??
      chunk.match(/"title":\{"simpleText":"((?:[^"\\]|\\.)*)"/)?.[1] ?? '';
    pushVideo(out, seen, id, unescape(title), '', 0);
  }
  for (const chunk of text.split('"lockupViewModel":{').slice(1)) {
    const id = chunk.match(/"contentId":"([\w-]{11})"/)?.[1] ?? '';
    const title =
      chunk.match(/"lockupMetadataViewModel":\{"title":\{"content":"((?:[^"\\]|\\.)*)"/)?.[1] ??
      chunk.match(/"title":\{"content":"((?:[^"\\]|\\.)*)"/)?.[1] ?? '';
    pushVideo(out, seen, id, unescape(title), '', 0);
  }
}

async function scrapeAll(channelId: string, maxPages = 12): Promise<{ videos: Video[]; pages: number; error?: string }> {
  const out: Video[] = [];
  const seen = new Set<string>();
  let html = '';
  try {
    const res = await fetch(`https://www.youtube.com/channel/${channelId}/videos?hl=en&gl=US`, { headers: HEADERS });
    if (!res.ok) return { videos: [], pages: 0, error: `channel_http_${res.status}` };
    html = await res.text();
  } catch (e) {
    return { videos: [], pages: 0, error: `channel_fetch_${(e as Error).message}` };
  }

  let first: any = null;
  const raw = html.match(/ytInitialData\s*=\s*(\{[\s\S]*?\});\s*<\/script>/)?.[1];
  if (raw) {
    try { first = JSON.parse(raw); } catch { first = null; }
  }
  if (first) collectJson(first, out, seen);
  if (!out.length) collect(html, out, seen); // zaxira: regex

  const apiKey = html.match(/"INNERTUBE_API_KEY":"([^"]+)"/)?.[1] ?? '';
  const version = html.match(/"INNERTUBE_CLIENT_VERSION":"([^"]+)"/)?.[1] ?? '2.20250101.00.00';
  let token = first ? nextToken(first) : lastToken(html);
  let pages = 1;

  while (apiKey && token && pages < maxPages) {
    try {
      const res = await fetch(`https://www.youtube.com/youtubei/v1/browse?key=${apiKey}&prettyPrint=false`, {
        method: 'POST',
        headers: { ...HEADERS, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          context: { client: { clientName: 'WEB', clientVersion: version, hl: 'en', gl: 'US' } },
          continuation: token,
        }),
      });
      if (!res.ok) break;
      const body = await res.json().catch(() => null);
      if (!body) break;
      const before = out.length;
      collectJson(body, out, seen);
      pages += 1;
      const next = nextToken(body);
      if (!next || next === token) break;
      token = next;
      if (out.length === before) break; // yangi video yo'q — to'xtaymiz
      if (out.length > 600) break;
    } catch {
      break;
    }
  }

  return { videos: out, pages };
}

/** RSS zaxira: eng yangi 15 ta video */
async function fromRss(channelId: string): Promise<Video[]> {
  const res = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`, { headers: HEADERS });
  if (!res.ok) return [];
  const xml = await res.text();
  return [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map((m) => {
    const e = m[1];
    const id = e.match(/<yt:videoId>([^<]+)<\/yt:videoId>/)?.[1] ?? '';
    const title = unescape(e.match(/<title>([^<]*)<\/title>/)?.[1] ?? '');
    const published = e.match(/<published>([^<]+)<\/published>/)?.[1] ?? '';
    return {
      id,
      title,
      published,
      views: 0,
      thumb: `https://i.ytimg.com/vi/${id}/mqdefault.jpg`,
      url: `https://www.youtube.com/watch?v=${id}`,
      ...metaOf(title),
    } as Video;
  }).filter((v) => v.id);
}

async function loadChannel(): Promise<any> {
  const { data } = await sb.from('app_settings').select('value').eq('key', 'youtube_channel').maybeSingle();
  return data?.value ?? {};
}

async function loadCache(): Promise<{ at: number; videos: Video[]; pages?: number } | null> {
  const { data } = await sb.from('app_settings').select('value').eq('key', 'youtube_videos').maybeSingle();
  const v: any = data?.value;
  if (!v?.videos?.length) return null;
  return { at: new Date(v.at ?? 0).getTime(), videos: v.videos, pages: v.pages };
}

async function saveCache(videos: Video[], pages: number) {
  await sb.from('app_settings').upsert({
    key: 'youtube_videos',
    value: { at: new Date().toISOString(), pages, videos },
    updated_at: new Date().toISOString(),
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const url = new URL(req.url);
  const force = url.searchParams.get('refresh') === '1';
  try {
    const cfg = await loadChannel();
    if (!cfg?.channelId) return json({ ok: false, error: 'Kanal sozlanmagan', channel: null, videos: [] });
    const cached = await loadCache();
    const fresh = cached && Date.now() - cached.at < CACHE_TTL;

    const age = cached ? Date.now() - cached.at : Infinity;
    // kesh yangi bo'lsa qaytaramiz; ?refresh=1 bo'lsa (5 s dan keyin) majburan qayta yig'amiz
    if (cached && (age < MIN_REFRESH || (!force && fresh))) {
      return json({ ok: true, cached: true, at: cached.at, pages: cached.pages ?? null, channel: cfg, total: cached.videos.length, videos: cached.videos });
    }

    let { videos, pages, error } = await scrapeAll(cfg.channelId);
    if (!videos.length) {
      videos = await fromRss(cfg.channelId);
      if (videos.length && !error) error = 'rss_fallback';
      if (videos.length) {
        await saveCache(videos, 0);
        return json({ ok: true, cached: false, fallback: true, channel: cfg, total: videos.length, videos });
      }
      return json({ ok: false, error: error ?? 'Video topilmadi', channel: cfg, total: 0, videos: [] }, 200);
    }
    await saveCache(videos, pages);
    return json({ ok: true, cached: false, pages, channel: cfg, total: videos.length, videos });
  } catch (e) {
    return json({ ok: false, error: (e as Error).message ?? 'Server xatosi', videos: [] }, 200);
  }
});
