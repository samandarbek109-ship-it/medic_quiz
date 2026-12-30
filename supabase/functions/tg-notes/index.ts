// VAQTINCHALIK: dars qoidalarini «ustoz tushuntirayotgandek» tabiiy tilda qayta yozadi.
// ?run=1 bilan chaqiriladi. Ish tugagach o'chiriladi.
import { createClient } from 'npm:@supabase/supabase-js@2';

const sb = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  { auth: { persistSession: false } },
);
const AI_KEY = Deno.env.get('AI_API_KEY') ?? '';
const AI_MODEL = Deno.env.get('AI_MODEL') ?? 'gemini-3.5-flash-lite';
const AI_BASE = (Deno.env.get('AI_BASE_URL') ?? 'https://generativelanguage.googleapis.com/v1beta/openai').replace(/\/$/, '');

const SYS =
  'Sen arab tili o‘qituvchisisan va darsni og‘zaki, iliq, sodda tilda tushuntirasan. ' +
  'Faqat o‘zbek tilida (lotin) yoz. Markdown (** ## ```) ishlatma. Emoji ishlatma. ' +
  'Har bir qoida alohida qatorda, «1)», «2)» ko‘rinishida, 5-9 qator. ' +
  'Har qatorda: arabcha so‘z/gap — o‘zbekcha ma’nosi — bitta qisqa misol. ' +
  'Ortiqcha kirish-so‘z («Mana», «Albatta») yozma, to‘g‘ridan-to‘g‘ri qoidaga o‘t.';

async function ask(text: string): Promise<string> {
  const r = await fetch(`${AI_BASE}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${AI_KEY}` },
    body: JSON.stringify({
      model: AI_MODEL,
      messages: [{ role: 'system', content: SYS }, { role: 'user', content: text }],
      temperature: 0.5,
      max_tokens: 700,
    }),
  });
  const j: any = await r.json().catch(() => null);
  if (!r.ok) throw new Error(j?.error?.message ?? `AI ${r.status}`);
  return String(j?.choices?.[0]?.message?.content ?? '').trim()
    .replace(/\*\*/g, '').replace(/^#+\s*/gm, '').replace(/```/g, '').trim();
}

Deno.serve(async (req) => {
  const u = new URL(req.url);
  if (u.searchParams.get('run') !== '1') return new Response('tg-notes: ?run=1 kerak');
  const { data: lessons } = await sb.from('lessons').select('id,title,order_index').order('order_index');
  const out: any[] = [];
  for (const l of lessons ?? []) {
    try {
      const { data: old } = await sb.from('lesson_notes').select('body').eq('lesson_id', l.id).maybeSingle();
      const body = await ask(
        `Dars: ${l.title}\nMavjud qoralama (tozala, tuzat, tabiiy qilib qayta yoz):\n${String(old?.body ?? '').slice(0, 1200)}`,
      );
      if (!body || body.length < 60) { out.push({ n: l.order_index, skip: 'qisqa' }); continue; }
      const clean = body.replace(/\\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
      if (old) {
        await sb.from('lesson_notes').update({ body: clean, updated_at: new Date().toISOString() }).eq('lesson_id', l.id);
      } else {
        await sb.from('lesson_notes').insert({ lesson_id: l.id, body: clean });
      }
      out.push({ n: l.order_index, len: clean.length });
    } catch (e) {
      out.push({ n: l.order_index, error: String(e).slice(0, 120) });
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  return new Response(JSON.stringify({ done: out }, null, 1), { headers: { 'Content-Type': 'application/json' } });
});
