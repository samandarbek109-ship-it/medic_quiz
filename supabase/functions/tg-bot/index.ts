// Supabase Edge Function: tg-bot (v22 — loader + zaxira nusxa)
// Botning butun mantig'i `runtime.js` da (main.ts → scripts/build-bot.sh).
// 1) GitHub'dan yuklaydi  2) yuklanmasa — bazadagi zaxira nusxadan oladi.
// Shu tufayli GitHub/Internet uzilsa ham bot ishlashda davom etadi.
const RAW =
  'https://raw.githubusercontent.com/samandarbek109-ship-it/medic_quiz/arena/f5fcf18c-medic-quiz/supabase/functions/tg-bot/runtime.js';
const SB = Deno.env.get('SUPABASE_URL') ?? '';
const KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

type Mod = { default: (req: Request) => Promise<Response>; version?: string };

let mod: Mod | null = null;
let loading: Promise<Mod> | null = null;

const dbHeaders = () => ({
  apikey: KEY,
  Authorization: `Bearer ${KEY}`,
  'Content-Type': 'application/json',
});

/** runtime'ni bazadagi zaxiraga yozish / o'qish */
async function dbRuntime(save?: string): Promise<string | null> {
  if (!SB || !KEY) return null;
  try {
    if (save) {
      await fetch(`${SB}/rest/v1/app_settings`, {
        method: 'POST',
        headers: { ...dbHeaders(), Prefer: 'resolution=merge-duplicates' },
        body: JSON.stringify([{ key: 'bot_runtime', value: { js: save, v: Date.now() } }]),
      });
      return save;
    }
    const r = await fetch(`${SB}/rest/v1/app_settings?key=eq.bot_runtime&select=value&limit=1`, {
      headers: dbHeaders(),
    });
    const j: any = await r.json();
    const js = j?.[0]?.value?.js;
    return typeof js === 'string' && js.length > 1000 ? js : null;
  } catch {
    return null;
  }
}

async function load(): Promise<Mod> {
  if (mod) return mod;
  if (!loading) {
    loading = (async () => {
      let js = '';
      try {
        const r = await fetch(`${RAW}?t=${Date.now()}`, { cache: 'no-store' });
        if (r.ok) js = await r.text();
      } catch { /* GitHub yo'q — zaxiradan olamiz */ }
      if (!js || js.length < 5000) {
        js = (await dbRuntime()) ?? '';
        if (!js) throw new Error('runtime yuklanmadi (GitHub va zaxira bo‘sh)');
      } else {
        dbRuntime(js); // fonda zaxiraga saqlaymiz
      }
      const b64 = btoa(unescape(encodeURIComponent(js)));
      mod = (await import(`data:text/javascript;base64,${b64}`)) as Mod;
      return mod;
    })();
    loading.catch(() => { loading = null; });
  }
  return loading;
}

Deno.serve(async (req) => {
  const params = new URL(req.url).searchParams;
  if (params.has('reload')) { mod = null; loading = null; }
  const passthrough = ['boot', 'reload', 'hook', 'cron', 'preview'].some((k) => params.has(k));
  if (req.method === 'GET' && !passthrough) {
    try {
      const m = await load();
      return new Response(`tg-bot ok · ${m.version ?? 'v21'}`, {
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      });
    } catch (e) {
      return new Response(`tg-bot loader xato: ${String(e)}`, {
        status: 500,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      });
    }
  }
  try {
    const m = await load();
    return await m.default(req);
  } catch (e) {
    return new Response(`bot xatosi: ${String(e)}`, { status: 500 });
  }
});
