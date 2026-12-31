// Supabase Edge Function: universal loader (tg-api, tg-study, tg-manage, tg-live,
// tg-push, tg-quiz, tg-agent, tg-chat, tg-youtube).
// Funksiya kodi `main.ts` da; u `runtime.js` ga yig'iladi (./scripts/build-fn.sh <slug>).
// Loader `runtime.js` ni GitHub'dan yuklaydi, uzilsa bazadagi zaxira nusxadan oladi.
// Funksiya nomi so'rov URL'idan olinadi — shu sababli bitta loader hammasiga mos.
// Kodni yangilash = push (qayta deploy shart emas).
const RAW_BASE =
  'https://raw.githubusercontent.com/samandarbek109-ship-it/medic_quiz/main/supabase/functions';
const SB = Deno.env.get('SUPABASE_URL') ?? '';
const KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

type Mod = { default: (req: Request) => Promise<Response>; version?: string };

const mods: Record<string, Mod> = {};
const loading: Record<string, Promise<Mod> | undefined> = {};

const dbHeaders = () => ({
  apikey: KEY,
  Authorization: `Bearer ${KEY}`,
  'Content-Type': 'application/json',
});

/** runtime'ni bazadagi zaxiraga yozish / o'qish (GitHub uzilsa ham ishlaydi) */
async function dbRuntime(slug: string, save?: string): Promise<string | null> {
  if (!SB || !KEY) return null;
  const key = `fn_${slug.replace(/-/g, '_')}`;
  try {
    if (save) {
      await fetch(`${SB}/rest/v1/app_settings`, {
        method: 'POST',
        headers: { ...dbHeaders(), Prefer: 'resolution=merge-duplicates' },
        body: JSON.stringify([{ key, value: { js: save, v: Date.now() } }]),
      });
      return save;
    }
    const r = await fetch(`${SB}/rest/v1/app_settings?key=eq.${key}&select=value&limit=1`, { headers: dbHeaders() });
    const j: any = await r.json();
    const js = j?.[0]?.value?.js;
    return typeof js === 'string' && js.length > 1000 ? js : null;
  } catch {
    return null;
  }
}

async function load(slug: string): Promise<Mod> {
  if (mods[slug]) return mods[slug];
  if (!loading[slug]) {
    loading[slug] = (async () => {
      let js = '';
      try {
        const r = await fetch(`${RAW_BASE}/${slug}/runtime.js?t=${Date.now()}`, { cache: 'no-store' });
        if (r.ok) js = await r.text();
      } catch { /* GitHub yo'q — zaxiradan olamiz */ }
      if (!js || js.length < 5000) {
        js = (await dbRuntime(slug)) ?? '';
        if (!js) throw new Error('runtime yuklanmadi (GitHub va zaxira bo‘sh)');
      } else {
        dbRuntime(slug, js); // fonda zaxiraga saqlaymiz
      }
      const b64 = btoa(unescape(encodeURIComponent(js)));
      const m = (await import(`data:text/javascript;base64,${b64}`)) as Mod;
      mods[slug] = m;
      return m;
    })();
    loading[slug].catch(() => { loading[slug] = undefined; });
  }
  return loading[slug]!;
}

Deno.serve(async (req) => {
  const url = new URL(req.url);
  /* Supabase edge runtime URL'ni ichkarida qisqartirishi mumkin
     (/functions/v1/tg-api → /tg-api) — shuning uchun oxirgi bo'lak olinadi */
  const segs = url.pathname.split('/').filter(Boolean);
  const slug = String(segs[segs.length - 1] ?? 'fn').toLowerCase().replace(/[^a-z0-9-]/g, '');
  if (url.searchParams.has('reload')) { delete mods[slug]; loading[slug] = undefined; }
  if (req.method === 'GET') {
    try {
      const m = await load(slug);
      return new Response(`${slug} ok · ${m.version ?? 'v1'}`, {
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      });
    } catch (e) {
      return new Response(`${slug} loader xato: ${String(e)}`, {
        status: 500,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      });
    }
  }
  try {
    const m = await load(slug);
    return await m.default(req);
  } catch (e) {
    return new Response(JSON.stringify({ ok: false, error: 'Server xatosi: ' + String(e) }), {
      status: 500,
      headers: { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json' },
    });
  }
});
