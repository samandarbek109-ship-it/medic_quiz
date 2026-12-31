// Supabase Edge Function: tg-admin (v3 — loader)
// Boshqaruv qatlamining kodi `handle.ts` da; u `runtime.js` ga yig'iladi
// (scripts/build-admin.sh) va shu loader uni GitHub'dan yuklab ishga tushiradi.
// Ya'ni admin/billing kodini yangilash = push (qayta deploy shart emas).
const RAW =
  'https://raw.githubusercontent.com/samandarbek109-ship-it/medic_quiz/arena/e8f55ca6-medic-quiz/supabase/functions/tg-admin/runtime.js';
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

/** runtime'ni bazadagi zaxiraga yozish / o'qish (GitHub uzilsa ham ishlaydi) */
async function dbRuntime(save?: string): Promise<string | null> {
  if (!SB || !KEY) return null;
  try {
    if (save) {
      await fetch(`${SB}/rest/v1/app_settings`, {
        method: 'POST',
        headers: { ...dbHeaders(), Prefer: 'resolution=merge-duplicates' },
        body: JSON.stringify([{ key: 'admin_runtime', value: { js: save, v: Date.now() } }]),
      });
      return save;
    }
    const r = await fetch(`${SB}/rest/v1/app_settings?key=eq.admin_runtime&select=value&limit=1`, {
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
  const url = new URL(req.url);
  if (url.searchParams.has('reload')) { mod = null; loading = null; }
  if (req.method === 'GET') {
    try {
      const m = await load();
      return new Response(`tg-admin ok · ${m.version ?? 'v3'}`, {
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      });
    } catch (e) {
      return new Response(`tg-admin loader xato: ${String(e)}`, {
        status: 500,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      });
    }
  }
  try {
    const m = await load();
    return await m.default(req);
  } catch (e) {
    return new Response(JSON.stringify({ ok: false, error: 'Server xatosi: ' + String(e) }), {
      status: 500,
      headers: { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json' },
    });
  }
});
