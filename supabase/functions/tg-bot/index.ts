// Supabase Edge Function: tg-bot
// Telegram bot webhook:
//  · /start → Mini App tugmasi, chek (to'lov rasmi) → ustoz/admin
//  · shaxsiy chatda AI ustoz
//  · GURUHLARDA: faqat buyruq yoki @mention bo'lsa javob beradi (chalkashlik yo'q)
//  · botni boshqa guruhlarga qo'shsa — o'sha guruhlarni boshqaradi (/guruhlar, /elon)
import { createClient } from 'npm:@supabase/supabase-js@2';

const BOT = Deno.env.get('BOT_TOKEN') ?? '';
const APP = Deno.env.get('WEBAPP_URL') ?? '';
const SECRET = Deno.env.get('TG_WEBHOOK_SECRET') ?? '';
const FN = `${Deno.env.get('SUPABASE_URL')}/functions/v1`;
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
    const r = await fetch(`${FN}/tg-ai`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-bot-key': BOT },
      body: JSON.stringify({ action, ...payload }),
    });
    const j: any = await r.json().catch(() => null);
    if (!j?.ok) return null;
    return action === 'chat' ? String(j.data?.answer ?? '') : String(j.data?.summary ?? '');
  } catch { return null; }
}

/** tg-agent funksiyasi (bosh agent, ilova guruhlariga tarqatish) */
async function agentCall(action: string, payload: Record<string, unknown>): Promise<any> {
  try {
    const r = await fetch(`${FN}/tg-agent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-bot-key': BOT },
      body: JSON.stringify({ action, ...payload }),
    });
    const j: any = await r.json().catch(() => null);
    return j?.ok ? j.data : null;
  } catch { return null; }
}

const kb = () => ({ inline_keyboard: [[{ text: '📖 Ilovani ochish', web_app: { url: APP } }]] });

/* brend: bot profili va tavsifi */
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
    api('setChatMenuButton', { menu_button: { type: 'web_app', text: 'Ochish', web_app: { url: APP } } }),
  ]);
}

async function staffIds(): Promise<number[]> {
  const { data } = await sb.from('profiles').select('telegram_id,role').in('role', ['teacher', 'admin']).eq('is_blocked', false);
  return (data ?? []).map((r: any) => Number(r.telegram_id)).filter(Boolean);
}

function fmtSom(n: number) {
  return n.toLocaleString('uz-UZ').replace(/,/g, ' ');
}

/* ---------------- guruhlarni eslab qolish ---------------- */
async function rememberGroup(chat: any, addedBy?: number) {
  if (!chat?.id || !['group', 'supergroup'].includes(String(chat.type))) return;
  await sb.from('bot_groups').upsert({
    chat_id: chat.id,
    title: chat.title ?? 'Guruh',
    added_by: addedBy ?? null,
    last_seen_at: new Date().toISOString(),
  }, { onConflict: 'chat_id' });
}

async function forgetGroup(chatId: number) {
  await sb.from('bot_groups').delete().eq('chat_id', chatId);
}

async function myGroups(): Promise<any[]> {
  const { data } = await sb.from('bot_groups').select('chat_id,title').order('created_at');
  return data ?? [];
}

/* ---------------- to'lov cheki ---------------- */
async function handleReceipt(msg: any, chatId: number, who: any) {
  const photo = Array.isArray(msg.photo) && msg.photo.length ? msg.photo[msg.photo.length - 1] : null;
  const doc = msg.document && /image\//.test(String(msg.document.mime_type ?? '')) ? msg.document : null;
  if (!photo && !doc) return false;

  const caption: string = String(msg.caption ?? '');
  const amount = Number((caption.match(/(\d[\d\s.]{2,})/)?.[1] ?? '').replace(/\D/g, '') || 0);
  const name = [who?.first_name, who?.last_name].filter(Boolean).join(' ') || msg.from?.first_name || 'O‘quvchi';

  const head =
    `🧾 <b>To‘lov cheki</b>\n` +
    `👤 ${name}\n` +
    (msg.from?.username ? `🔗 @${msg.from.username}\n` : '') +
    (amount ? `💰 ${fmtSom(amount)} so‘m\n` : '') +
    (caption ? `📝 ${caption.slice(0, 300)}\n` : '') +
    `🕒 ${new Date().toLocaleString('uz-UZ', { timeZone: 'Asia/Tashkent' })}`;

  const staff = await staffIds();
  await Promise.all(staff.map(async (id) => {
    const copied = await api('copyMessage', { chat_id: id, from_chat_id: chatId, message_id: msg.message_id });
    if (!copied?.ok) {
      if (photo) await api('sendPhoto', { chat_id: id, photo: photo.file_id, caption: head, parse_mode: 'HTML' });
      else if (doc) await api('sendDocument', { chat_id: id, document: doc.file_id, caption: head, parse_mode: 'HTML' });
    }
    await api('sendMessage', {
      chat_id: id, text: head, parse_mode: 'HTML',
      reply_markup: { inline_keyboard: [[{ text: '✅ To‘lovlarni tasdiqlash', web_app: { url: APP } }]] },
    });
  }));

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
        student_id: who.id, amount_uzs: amount || 0, method: 'telegram',
        receipt_url: receiptPath, status: 'pending', period_days: 30,
      });
    }
  } catch { /* baza yozilmasa ham rasm ustozga bordi */ }

  await api('sendMessage', {
    chat_id: chatId,
    text: '✅ <b>Chekingiz ustozga yuborildi!</b>\n\nTekshirilgach obuna yangilanadi. Holatni ilovadagi «To‘lov» bo‘limida ko‘rishingiz mumkin.',
    parse_mode: 'HTML', reply_markup: kb(),
  });
  return true;
}

let meUsername = '';
async function myUsername(): Promise<string> {
  if (meUsername) return meUsername;
  const r: any = await api('getMe', {});
  meUsername = String(r?.result?.username ?? '');
  return meUsername;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('ok');
  if (SECRET && req.headers.get('x-telegram-bot-api-secret-token') !== SECRET) {
    return new Response('forbidden', { status: 403 });
  }
  let update: any = {};
  try { update = await req.json(); } catch { return new Response('ok'); }

  // 1) bot guruhga qo'shildi / chiqarildi
  const mc = update.my_chat_member;
  if (mc?.chat) {
    const status = String(mc.new_chat_member?.status ?? '');
    if (['member', 'administrator'].includes(status)) {
      await rememberGroup(mc.chat, mc.from?.id);
      await api('sendMessage', {
        chat_id: mc.chat.id,
        text: 'Assalomu alaykum! 🤖 Men <b>AI Ustoz</b> — bu guruhni boshqaraman.\n\n' +
          '/ai savol — sun’iy intellekt javobi\n/guruhlar — qaysi guruhlardagi botlar ro‘yxati\n' +
          '/adminga — ustoz bilan bog‘lanish\n\n<i>Buyruqlarsiz xabarlarga aralashmayman.</i>',
        parse_mode: 'HTML',
      });
    } else if (['left', 'kicked'].includes(status)) {
      await forgetGroup(mc.chat.id);
    }
    return new Response('ok');
  }

  const msg = update.message ?? update.edited_message;
  if (!msg?.chat?.id) return new Response('ok');
  const chatId = msg.chat.id;
  const chatType = String(msg.chat.type ?? 'private');
  const isGroup = chatType === 'group' || chatType === 'supergroup';
  const text = String(msg.text ?? '').trim();

  await brand();
  if (isGroup) await rememberGroup(msg.chat, msg.from?.id);

  try {
    // 2) guruhlarda: faqat buyruq yoki @mention (chalkashlik bo'lmasin)
    if (isGroup) {
      const uname = await myUsername();
      const mentioned = uname ? text.toLowerCase().includes('@' + uname.toLowerCase()) : false;
      const isCmd = text.startsWith('/');
      const repliedToBot = !!msg.reply_to_message?.from?.is_bot;
      if (!isCmd && !mentioned && !repliedToBot) return new Response('ok');
      if (msg.photo || msg.document) return new Response('ok'); // guruhdagi rasmlar — chek emas

      const clean = text.replace(new RegExp(`@${uname}`, 'gi'), '').replace(/^\/\w+(@\w+)?\s*/, '').trim();
      const cmd = text.startsWith('/') ? text.split(/[\s@]/)[0].toLowerCase() : '';

      if (cmd === '/start' || cmd === '/help') {
        await api('sendMessage', {
          chat_id: chatId,
          text: '🤖 <b>AI Ustoz</b> shu guruhda.\n\n/ai savol — javob beraman\n/guruhlar — bot turgan guruhlar\n/adminga matn — ustozga yuboraman',
          parse_mode: 'HTML',
        });
        return new Response('ok');
      }
      if (cmd === '/guruhlar') {
        const groups = await myGroups();
        const body = groups.map((g: any, i: number) => `${i + 1}. ${g.title}`).join('\n') || 'Hozircha guruh yo‘q';
        await api('sendMessage', { chat_id: chatId, text: `📋 <b>Bot turgan guruhlar</b>\n\n${body}`, parse_mode: 'HTML' });
        return new Response('ok');
      }
      if (cmd === '/adminga') {
        const staff = await staffIds();
        await Promise.all(staff.map((id) => api('sendMessage', {
          chat_id: id,
          text: `📨 <b>${msg.chat.title ?? 'Guruh'}</b>\n👤 ${msg.from?.first_name ?? 'A’zo'}: ${clean || '(matn yo‘q)'}`,
          parse_mode: 'HTML',
        })));
        await api('sendMessage', { chat_id: chatId, text: '✅ Ustozga yuborildi.' });
        return new Response('ok');
      }
      // /ai yoki mention → AI javob
      await api('sendChatAction', { chat_id: chatId, action: 'typing' });
      const answer = await ai('chat', { telegramId: msg.from?.id ?? chatId, name: msg.from?.first_name, text: clean || 'Salom' });
      await api('sendMessage', {
        chat_id: chatId,
        text: answer ? answer.slice(0, 3500) : 'Hozir javob bera olmadim — birozdan keyin urinib ko‘ring.',
        reply_to_message_id: msg.message_id,
        allow_sending_without_reply: true,
        disable_web_page_preview: true,
      });
      return new Response('ok');
    }

    // 3) shaxsiy chat

    // rasm / hujjat = to'lov cheki
    if (msg.photo || msg.document) {
      const { data: who } = await sb.from('profiles')
        .select('id,first_name,last_name,role,telegram_id')
        .eq('telegram_id', msg.from?.id ?? chatId).maybeSingle();
      const done = await handleReceipt(msg, chatId, who);
      if (done) return new Response('ok');
    }

    const { data: me } = await sb.from('profiles')
      .select('id,role,first_name').eq('telegram_id', msg.from?.id ?? chatId).maybeSingle();
    const isStaff = ['admin', 'teacher'].includes(String(me?.role ?? ''));

    if (text.startsWith('/start')) {
      await api('sendMessage', {
        chat_id: chatId,
        text:
          'Assalomu alaykum! 📖\n<b>Arab tili — o‘quv platformasi</b>\n\n' +
          'Darslar, testlar, jonli darslar, guruh chati va ovozli chat — hammasi shu ilovada.\n\n' +
          '💳 <b>To‘lov qildingizmi?</b> Chek rasmini shu chatga yuboring — ustozga darhol boradi.\n\n' +
          '🤖 <b>AI ustoz:</b> /ai savol deb yozing (yoki shunchaki savol bering).\n' +
          '📋 <b>Guruhlar:</b> /guruhlar — bot boshqarayotgan guruhlar.\n\n' +
          'Pastdagi tugma orqali kiring 👇',
        parse_mode: 'HTML', reply_markup: kb(),
      });
      return new Response('ok');
    }

    if (text.startsWith('/guruhlar')) {
      const groups = await myGroups();
      const body = groups.map((g: any, i: number) => `${i + 1}. ${g.title}`).join('\n') || 'Hozircha guruh yo‘q';
      await api('sendMessage', {
        chat_id: chatId,
        text: `📋 <b>Bot boshqarayotgan guruhlar</b>\n\n${body}\n\n` +
          (isStaff ? 'Guruhga xabar: <code>/elon guruh nomi | matn</code>' : ''),
        parse_mode: 'HTML',
      });
      return new Response('ok');
    }

    // /elon — ustoz: ilova guruhlari + bot turgan guruhlarga tarqatadi
    if (isStaff && /^\/elon\b/.test(text)) {
      const rest = text.replace(/^\/elon\s*/, '').trim();
      const [maybeName, ...tail] = rest.split('|');
      const hasTarget = tail.length > 0;
      const target = hasTarget ? maybeName.trim() : 'all';
      const body = (hasTarget ? tail.join('|') : rest).trim();
      if (!body) {
        await api('sendMessage', { chat_id: chatId, text: 'Misol: <code>/elon | Ertaga dars 20:00 da</code> yoki <code>/elon 1-guruh | Ertaga dars</code>', parse_mode: 'HTML' });
        return new Response('ok');
      }
      // 1) bot turgan tashqi guruhlar
      const groups = await myGroups();
      const targets = target === 'all' ? groups : groups.filter((g: any) => String(g.title).toLowerCase().includes(target.toLowerCase()));
      let sent = 0;
      for (const g of targets) {
        const r = await api('sendMessage', { chat_id: g.chat_id, text: `📢 ${body}`, parse_mode: 'HTML' });
        if (r?.ok) sent += 1;
      }
      // 2) ilova guruhlari (bosh agent orqali)
      const appRes = await agentCall('agent_cmd', { telegramId: msg.from?.id, text: `barcha guruhlarga: ${body}` });
      await api('sendMessage', {
        chat_id: chatId,
        text: `📤 <b>Yuborildi</b>\n\n• Telegram guruhlari: ${sent}/${targets.length}\n` +
          `• Ilova guruhlari: ${appRes?.answer ? 'bosh agent bajardi' : '—'}\n\n${appRes?.answer ?? ''}`,
        parse_mode: 'HTML',
      });
      return new Response('ok');
    }

    if (text.startsWith('/chek')) {
      await api('sendMessage', {
        chat_id: chatId,
        text: '🧾 To‘lov chekining rasmini shu chatga yuboring — ustoz/admin uni rasm bilan birga ko‘radi.',
        reply_markup: kb(),
      });
      return new Response('ok');
    }

    if (text.startsWith('/hulosa') || text.startsWith('/xulosa')) {
      await api('sendChatAction', { chat_id: chatId, action: 'typing' });
      const sum = await ai('summary', { telegramId: msg.from?.id ?? chatId });
      await api('sendMessage', {
        chat_id: chatId,
        text: sum ? `📊 <b>Suhbat xulosasi</b>\n\n${sum}` : 'Xulosa tayyorlanmadi — keyinroq urinib ko‘ring.',
        parse_mode: 'HTML', reply_markup: kb(),
      });
      return new Response('ok');
    }

    if (text.startsWith('/help')) {
      await api('sendMessage', {
        chat_id: chatId,
        text:
          'Buyruqlar:\n/start — ilovani ochish\n/chek — to‘lov chekini yuborish\n' +
          '/hulosa — suhbat xulosasi\n/guruhlar — bot turgan guruhlar\n' +
          (isStaff ? '/elon | matn — barcha guruhlarga e’lon\n/elon guruh nomi | matn — tanlangan guruhga\n' : '') +
          '/help — yordam\n\n🤖 /ai savol — sun’iy intellekt ustoz.',
        reply_markup: kb(),
      });
      return new Response('ok');
    }

    if (text.startsWith('/ai') || text.length > 1) {
      await api('sendChatAction', { chat_id: chatId, action: 'typing' });
      const q = text.replace(/^\/ai\s*/, '');
      const answer = await ai('chat', { telegramId: msg.from?.id ?? chatId, name: msg.from?.first_name, text: q || text });
      await api('sendMessage', {
        chat_id: chatId,
        text: answer ? answer.slice(0, 3800) : 'Kechirasiz, hozir javob bera olmadim. Birozdan keyin urinib ko‘ring.',
        disable_web_page_preview: true,
        reply_markup: { inline_keyboard: [[{ text: '📖 Ilovani ochish', web_app: { url: APP } }]] },
      });
      return new Response('ok');
    }

    await api('sendMessage', {
      chat_id: chatId,
      text: 'Savolingizni yozing yoki ilovani ochish uchun tugmani bosing 👇',
      reply_markup: kb(),
    });
  } catch (_e) { /* jim */ }
  return new Response('ok');
});
