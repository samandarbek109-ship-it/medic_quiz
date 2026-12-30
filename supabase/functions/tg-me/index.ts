// Shaxsiy AI yordamchi bot (BOT_TOKEN_2) — v2.
// Webhook o'zini o'zi o'rnatadi: https://<project>.supabase.co/functions/v1/tg-me
// BOT_TOKEN_2 sir (secret) qo'shilishi bilan darhol ishlaydi.
import { createClient } from 'npm:@supabase/supabase-js@2';

const BOT = Deno.env.get('BOT_TOKEN_2') ?? '';
const MAIN = Deno.env.get('BOT_TOKEN') ?? '';
const APP = Deno.env.get('WEBAPP_URL') ?? '';
const SB_URL = Deno.env.get('SUPABASE_URL') ?? '';
const FN = `${SB_URL}/functions/v1`;

const sb = createClient(SB_URL, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
});

const api = (method: string, payload: unknown) =>
  fetch(`https://api.telegram.org/bot${BOT}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  }).then((r) => r.json().catch(() => null)).catch(() => null);

const cut = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

async function ask(text: string, name: string, uid: number): Promise<string> {
  try {
    const r = await fetch(`${FN}/tg-ai`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-bot-key': MAIN },
      body: JSON.stringify({ action: 'chat', telegramId: uid, name, text }),
    });
    const j: any = await r.json().catch(() => null);
    return j?.ok ? String(j.data?.answer ?? '') : '';
  } catch { return ''; }
}

let booted = false;
async function boot() {
  if (booted || !BOT) return;
  booted = true;
  await Promise.all([
    api('setWebhook', { url: `${FN}/tg-me`, allowed_updates: ['message', 'edited_message'] }),
    api('setMyName', { name: 'Arena yordamchi' }),
    api('setMyDescription', { description: 'Platforma, darslar va testlar bo‘yicha yordamchi. Savolingizni yozing.' }),
    api('setMyCommands', { commands: [
      { command: 'start', description: 'Boshlash' },
      { command: 'yordam', description: 'Nimalar qila olaman' },
    ] }),
  ]);
}

const kb = () => ({ inline_keyboard: [[{ text: '📖 Ilovani ochish', web_app: { url: APP } }]] });

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response(BOT ? 'tg-me ok' : 'BOT_TOKEN_2 yo‘q');
  const update: any = await req.json().catch(() => null);
  if (!update) return new Response('ok');
  await boot();

  const msg = update.message ?? update.edited_message;
  if (!msg?.chat?.id) return new Response('ok');
  const chatId = Number(msg.chat.id);
  const text = String(msg.text ?? '').trim();
  const uid = Number(msg.from?.id ?? chatId);
  const name = String(msg.from?.first_name ?? 'Aziz');
  if (!text) return new Response('ok');

  if (/^\/start/.test(text)) {
    await api('sendMessage', {
      chat_id: chatId,
      text: `Assalomu alaykum, ${name}! 👋\nMen platforma bo‘yicha yordamchiman.\n\n` +
        '• «3-dars videosi qani?» deb so‘rang\n' +
        '• «reyting qanday hisoblanadi?»\n' +
        '• «test qanday boshlanadi?»\n\nSavolingizni yozing 👇',
      reply_markup: kb(),
    });
    return new Response('ok');
  }

  if (/^\/(yordam|help)/.test(text)) {
    await api('sendMessage', {
      chat_id: chatId,
      text: 'Nimalar qila olaman:\n' +
        '• darslar, testlar, reyting bo‘yicha tushuntirish\n' +
        '• xatoni qanday tuzatish bo‘yicha maslahat\n' +
        '• ilovadan qanday foydalanish\n\n' +
        'Buyruqlar: /start · /yordam',
      reply_markup: kb(),
    });
    return new Response('ok');
  }

  await api('sendChatAction', { chat_id: chatId, action: 'typing' });
  const answer = await ask(text, name, uid);
  await api('sendMessage', {
    chat_id: chatId,
    text: answer ? cut(answer, 3800) : 'Hozir javob bera olmadim — birozdan keyin qayta yozing.',
    disable_web_page_preview: true,
    reply_markup: kb(),
  });
  return new Response('ok');
});
