// Supabase Edge Function: tg-bot (v20.0 — loader)
// Botning to'liq mantig'i repo'dagi `runtime.js` dan yuklanadi.
// Fayl: supabase/functions/tg-bot/runtime.js (main.ts dan yig'iladi)
// Shu sabab kod yangilanganda qayta deploy shart emas — push yetarli.
const RAW =
  'https://raw.githubusercontent.com/samandarbek109-ship-it/medic_quiz/main/supabase/functions/tg-bot/runtime.js';

type Mod = { default: (req: Request) => Promise<Response>; version?: string };

let mod: Mod | null = null;
let loading: Promise<Mod> | null = null;

async function load(): Promise<Mod> {
  if (mod) return mod;
  if (!loading) {
    loading = (async () => {
      const r = await fetch(`${RAW}?t=${Math.floor(Date.now() / 300000)}`, { cache: 'no-store' });
      if (!r.ok) throw new Error(`runtime yuklanmadi: ${r.status}`);
      const js = await r.text();
      const b64 = btoa(unescape(encodeURIComponent(js)));
      mod = (await import(`data:text/javascript;base64,${b64}`)) as Mod;
      return mod;
    })();
    loading.catch(() => { loading = null; });
  }
  return loading;
}

Deno.serve(async (req) => {
  if (req.method === 'GET') {
    const p = new URL(req.url).searchParams;
    if (p.has('reload')) { mod = null; loading = null; }
    try {
      const m = await load();
      return new Response(`tg-bot ok · ${m.version ?? 'v20'}`, {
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
