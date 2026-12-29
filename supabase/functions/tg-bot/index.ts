// Supabase Edge Function: tg-bot
// Telegram bot webhook: /start -> Mini App tugmasi, chek (to'lov rasmi) -> ustoz/adminга
// rasm bilan birga boradi va bazaga yoziladi.
import { createClient } from 'npm:@supabase/supabase-js@2';

const BOT = Deno.env.get('BOT_TOKEN') ?? '';
const APP = Deno.env.get('WEBAPP_URL') ?? '';
const SECRET = Deno.env.get('TG_WEBHOOK_SECRET') ?? '';
const sb = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  { auth: { persistSession: false } },
);

const api = (method: string, payload: unknown) =>
  fetch(`https://api.telegram.org/bot${BOT}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  }).then((r) => r.json().catch(() => null)).catch(() => null);

/** tg-ai funksiyasini chaqirish */
async function ai(action: 'chat' | 'summary', payload: Record<string, unknown>): Promise<string | null> {
  try {
    const url = `${Deno.env.get('SUPABASE_URL')}/functions/v1/tg-ai`;
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-bot-key': BOT },
      body: JSON.stringify({ action, ...payload }),
    });
    const j: any = await r.json().catch(() => null);
    if (!j?.ok) return null;
    return action === 'chat' ? String(j.data?.answer ?? '') : String(j.data?.summary ?? '');
  } catch { return null; }
}

const kb = () => ({
  inline_keyboard: [[{ text: '📖 Ilovani ochish', web_app: { url: APP } }]],
});

/* brend: bot profili va tavsifi — "meditsina" emas, arab tili platformasi */
const BRAND = {
  name: 'Arab tili — o‘quv platformasi',
  short: 'Arab tilini o‘rganish: darslar, testlar, jonli darslar, guruh va ovozli chat',
  desc:
    'Arab tilini o‘rganish uchun zamonaviy platforma 📖\n\n' +
    '• Darslar va bo‘limlar bo‘yicha bosqichma-bosqich o‘qish\n' +
    '• Testlar, natijalar va yulduzlar\n' +
    '• Jonli darslar va yozib olingan darslar\n' +
    '• Guruh chati, ovozli va video chat — Telegramdagi kabi\n\n' +
    'Boshlash uchun pastdagi «Ilovani ochish» tugmasini bosing.',
};
let branded = false;
async function brand() {
  if (branded) return;
  branded = true;
  await Promise.all([
    api('setMyName', { name: BRAND.name }),
    api('setMyShortDescription', { short_description: BRAND.short }),
    api('setMyDescription', { description: BRAND.desc }),
    api('setMyCommands', {
      commands: [
        { command: 'start', description: 'Ilovani ochish' },
        { command: 'chek', description: 'To‘lov chekini yuborish' },
        { command: 'help', description: 'Yordam' },
      ],
    }),
    api('setChatMenuButton', { menu_button: { type: 'web_app', text: 'Ochish', web_app: { url: APP } } }),
  ]).catch(() => null);
}

async function staffIds(): Promise<number[]> {
  const { data } = await sb.from('profiles').select('telegram_id,role').in('role', ['teacher', 'admin']).eq('is_blocked', false);
  return (data ?? []).map((r: any) => r.telegram_id).filter(Boolean);
}

const fmtSom = (n: number) => n.toLocaleString('ru-RU');

/** chek rasmini ustoz/adminlarga yuborish + bazaga yozish */
async function handleReceipt(msg: any, chatId: number, who: any) {
  const photo = Array.isArray(msg.photo) && msg.photo.length ? msg.photo[msg.photo.length - 1] : null;
  const doc = msg.document && /image\//.test(String(msg.document.mime_type ?? '')) ? msg.document : null;
  if (!photo && !doc) return false;

  const caption: string = String(msg.caption ?? '');
  const amount = Number((caption.match(/(\d[\d\s.]{2,})/)?.[1] ?? '').replace(/\D/g, '') || 0);
  const name = [who?.first_name, who?.last_name].filter(Boolean).join(' ') || msg.from?.first_name || 'O‘quvchi';

  const head =
    `🧾 <b>To‘lov cheki</b>\n` +
    `👤 ${name}${who?.group_name ? ` · ${who.group_name}` : ''}\n` +
    (msg.from?.username ? `🔗 @${msg.from.username}\n` : '') +
    (amount ? `💰 ${fmtSom(amount)} so‘m\n` : '') +
    (caption ? `📝 ${caption.slice(0, 300)}\n` : '') +
    `🕒 ${new Date().toLocaleString('uz-UZ', { timeZone: 'Asia/Tashkent' })}`;

  const staff = await staffIds();
  // 1) rasmning o'zini yuboramiz (copyMessage — sifat va izoh saqlanadi)
  await Promise.all(staff.map(async (id) => {
    const copied = await api('copyMessage', { chat_id: id, from_chat_id: chatId, message_id: msg.message_id });
    if (!copied?.ok) {
      // zaxira: file_id orqali
      if (photo) await api('sendPhoto', { chat_id: id, photo: photo.file_id, caption: head, parse_mode: 'HTML' });
      else if (doc) await api('sendDocument', { chat_id: id, document: doc.file_id, caption: head, parse_mode: 'HTML' });
    }
    await api('sendMessage', {
      chat_id: id, text: head, parse_mode: 'HTML',
      reply_markup: {
        inline_keyboard: [[{ text: '✅ To‘lovlarni tasdiqlash', web_app: { url: APP } }]],
      },
    });
  }));

  // 2) bazaga yozamiz (ilovadagi "To'lovlar" bo'limida ko'rinadi)
  try {
    if (who?.id) {
      let receiptPath: string | null = null;
      const fileId = photo?.file_id ?? doc?.file_id;
      if (fileId) {
        const f = await api('getFile', { file_id: fileId });
        const filePath = f?.result?.file_path;
        if (filePath) {
          const bin = await fetch(`https://api.telegram.org/file/bot${BOT}/${filePath}`);
          if (bin.ok) {
            const bytes = new Uint8Array(await bin.arrayBuffer());
            const ext = filePath.split('.').pop() || 'jpg';
            const path = `receipts/${who.id}/${Date.now()}.${ext}`;
            const up = await sb.storage.from('receipts').upload(path, bytes, {
              contentType: ext === 'png' ? 'image/png' : 'image/jpeg', upsert: true,
            });
            if (!up.error) receiptPath = path;
          }
        }
      }
      await sb.from('payments').insert({
        student_id: who.id,
        amount_uzs: amount || 0,
        method: 'telegram',
        receipt_url: receiptPath,
        status: 'pending',
        period_days: 30,
      });
    }
  } catch { /* baza yozilmasa ham rasm ustozga bordi */ }

  await api('sendMessage', {
    chat_id: chatId,
    text:
      '✅ <b>Chekingiz ustozga yuborildi!</b>\n\n' +
      'Tekshirilgach obuna yangilanadi. Holatni ilovadagi «To‘lov» bo‘limida ko‘rishingiz mumkin.',
    parse_mode: 'HTML',
    reply_markup: kb(),
  });
  return true;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('ok');
  if (SECRET && req.headers.get('x-telegram-bot-api-secret-token') !== SECRET) {
    return new Response('forbidden', { status: 403 });
  }
  let update: any = {};
  try { update = await req.json(); } catch { return new Response('ok'); }
  const msg = update.message ?? update.edited_message;
  if (!msg?.chat?.id) return new Response('ok');
  const chatId = msg.chat.id;
  const text = String(msg.text ?? '').trim();

  await brand();

  try {
    // rasm / hujjat = to'lov cheki
    if (msg.photo || msg.document) {
      const { data: who } = await sb.from('profiles')
        .select('id,first_name,last_name,role,telegram_id')
        .eq('telegram_id', msg.from?.id ?? chatId).maybeSingle();
      const done = await handleReceipt(msg, chatId, who);
      if (done) return new Response('ok');
    }

    if (text.startsWith('/start')) {
      await api('sendMessage', {
        chat_id: chatId,
        text:
          'Assalomu alaykum! 📖\n' +
          '<b>Arab tili — o‘quv platformasi</b>\n\n' +
          'Darslar, testlar, jonli darslar, guruh chati va ovozli chat — hammasi shu ilovada.\n\n' +
          '💳 <b>To‘lov qildingizmi?</b> Chek rasmini shu chatga yuboring — ustozga darhol boradi.\n\n' +
          '🤖 <b>AI ustoz:</b> shu yerga savolingizni yozing — darhol javob beraman. Xulosa uchun /hulosa.\n\n' +
          'Pastdagi tugma orqali kiring 👇',
        parse_mode: 'HTML',
        reply_markup: kb(),
      });
    } else if (text.startsWith('/chek')) {
      await api('sendMessage', {
        chat_id: chatId,
        text: '🧾 To‘lov chekining rasmini shu chatga yuboring — ustoz/admin uni rasm bilan birga ko‘radi.',
        reply_markup: kb(),
      });
    } else if (text.startsWith('/hulosa') || text.startsWith('/xulosa')) {
      await api('sendChatAction', { chat_id: chatId, action: 'typing' });
      const sum = await ai('summary', { telegramId: msg.from?.id ?? chatId });
      await api('sendMessage', {
        chat_id: chatId,
        text: sum ? `📊 <b>Suhbat xulosasi</b>\n\n${sum}` : 'Xulosa tayyorlanmadi — keyinroq urinib ko‘ring.',
        parse_mode: 'HTML',
        reply_markup: kb(),
      });
    } else if (text.startsWith('/help')) {
      await api('sendMessage', {
        chat_id: chatId,
        text:
          'Buyruqlar:\n/start — ilovani ochish\n/chek — to‘lov chekini yuborish\n/hulosa — suhbat xulosasi\n/help — yordam\n\n' +
          '🤖 Shunchaki savolingizni yozsangiz — AI ustoz javob beradi.\n\n' +
          'Savol bo‘lsa ustozingiz yoki administratorga yozing.',
        reply_markup: kb(),
      });
    } else if (text.length > 1 || text.startsWith('/ai')) {
      // sun'iy intellekt ustoz
      await api('sendChatAction', { chat_id: chatId, action: 'typing' });
      const who = msg.from?.first_name ?? '';
      const q = text.startsWith('/ai') ? text.replace(/^\/ai\s*/, '') : text;
      const answer = await ai('chat', { telegramId: msg.from?.id ?? chatId, name: who, text: q || text });
      await api('sendMessage', {
        chat_id: chatId,
        text: answer ? answer.slice(0, 3800) : 'Kechirasiz, hozir javob bera olmadim. Birozdan keyin urinib ko‘ring.',
        disable_web_page_preview: true,
        reply_markup: { inline_keyboard: [[{ text: '📖 Ilovani ochish', web_app: { url: APP } }]] },
      });
    } else {
      await api('sendMessage', {
        chat_id: chatId,
        text: 'Savolingizni yozing yoki ilovani ochish uchun tugmani bosing 👇',
        reply_markup: kb(),
      });
    }
  } catch (_e) { /* jim */ }
  return new Response('ok');
});
