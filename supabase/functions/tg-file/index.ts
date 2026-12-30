// Supabase Edge Function: tg-file
// Telegram'ga yuklangan faylni (lessons.video_url / page_url / pdf_url = "tg:<file_id>")
// brauzerga uzatadi: getFile → 302 → api.telegram.org/file/bot<token>/<path>
// Token mijozga ko'rinmaydi. Har so'rovda yangi havola olinadi (Telegram havolalari eskiradi).
import { createClient } from 'npm:@supabase/supabase-js@2';

const BOT = Deno.env.get('BOT_TOKEN') ?? '';
const sb = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
});

const COL: Record<string, string> = { video: 'video_url', page: 'page_url', pdf: 'pdf_url' };

Deno.serve(async (req) => {
  const u = new URL(req.url);
  const lessonId = u.searchParams.get('lesson') ?? '';
  const kind = u.searchParams.get('kind') ?? 'video';
  const col = COL[kind] ?? 'video';
  if (!lessonId) return new Response('lesson kerak', { status: 400 });

  const { data } = await sb.from('lessons').select(col).eq('id', lessonId).maybeSingle();
  const raw = String((data as any)?.[col] ?? '').trim();

  if (!raw) return new Response('yo‘q', { status: 404 });
  /* havola bo'lsa — to'g'ridan-to'g'ri */
  if (!raw.startsWith('tg:')) {
    return new Response(null, { status: 302, headers: { Location: raw, 'Cache-Control': 'no-store' } });
  }

  const fileId = raw.slice(3);
  const j: any = await fetch(`https://api.telegram.org/bot${BOT}/getFile?file_id=${encodeURIComponent(fileId)}`)
    .then((r) => r.json())
    .catch(() => null);
  const path = j?.result?.file_path;
  if (!path) return new Response('file topilmadi', { status: 404 });

  return new Response(null, {
    status: 302,
    headers: {
      Location: `https://api.telegram.org/file/bot${BOT}/${path}`,
      'Cache-Control': 'public, max-age=900',
    },
  });
});
