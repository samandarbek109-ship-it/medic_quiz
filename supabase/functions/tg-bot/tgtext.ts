// tg-bot matn tozalagichi (v24)
// Muammo: ba'zi xabarlar parse_mode'siz <b>/teglari bilan, ba'zilari AI/bazadan
// kelgan \" \n kabi literal belgilar bilan ketyapti — foydalanuvchiga xom
// belgilar ko'rinadi («<b>», "\n", "**" va h.k.).
// Yechim: `api()` orqali chiqadigan HAR bir matn shu yerdan o'tadi:
//  - HTML rejimda faqat Telegram qo'llaydigan teglar qoladi, qolgani matn bo'lib
//    escape qilinadi (yoki teg tashlab yuboriladi), teglar balanslanadi;
//  - oddiy rejimda barcha teg/**belgilar olib tashlanadi (toza o'zbekcha matn);
//  - parse_mode bo'lmasa-yu matnda <b> kabi teg bo'lsa — HTML rejim avtomatik
//    qo'shiladi (avvalgi «teglar ko'rinib qoladi» xatosi shu bilan tuzatiladi).

const ALLOWED_TAGS: Record<string, string> = {
  b: 'b',
  strong: 'b',
  i: 'i',
  em: 'i',
  u: 'u',
  s: 's',
  strike: 's',
  code: 'code',
  pre: 'pre',
  blockquote: 'blockquote',
  'tg-spoiler': 'tg-spoiler',
  a: 'a',
};

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

/** bazadan/AIdan kelgan literal "\n", '\"', "\\uXXXX" kabi yozuvlarni haqiqiy belgiga aylantirish */
export function unescapeLiterals(s: string): string {
  return s.replace(/\\(u[0-9a-fA-F]{4}|n|r|t|"|'|`|\\)/g, (_m, g: string) => {
    if (g.startsWith('u')) return String.fromCharCode(parseInt(g.slice(1), 16));
    if (g === 'n' || g === 'r') return '\n';
    if (g === 't') return '\t';
    return g; // \" \' \` \\
  });
}

/** HTML entitylarni oddiy belgiga qaytarish (&amp; → &, &#39; → ', &#x27; → ') */
export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos|nbsp);/g, (_m, g: string) => {
    if (g.startsWith('#x')) return String.fromCodePoint(parseInt(g.slice(2), 16));
    if (g.startsWith('#')) return String.fromCodePoint(parseInt(g.slice(1), 10));
    return NAMED_ENTITIES[g] ?? _m;
  });
}

/** HTML matn bo'lagidagi &, <, > ni escape qilish (mavjud entitylar saqlanadi) */
function escText(s: string): string {
  return s
    .replace(/&(?!(?:amp|lt|gt|quot|apos|nbsp|#\d+|#x[0-9a-fA-F]+);)/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/** teglarsiz, belgilarsiz toza matn */
export function plainText(input: unknown): string {
  let s = unescapeLiterals(String(input ?? ''));
  s = s
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h[1-6])\s*>/gi, '\n')
    .replace(/<\/?[a-zA-Z][^>]*>/g, '');
  s = decodeEntities(s);
  s = s
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_\n]+)__/g, '$1')
    .replace(/~~([^~]+)~~/g, '$1')
    .replace(/`([^`\n]+)`/g, '$1')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s*>\s+/gm, '')
    .replace(/[​‌‍﻿]/g, '');
  return s.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n');
}

const singleLine = (s: string) => s.replace(/\s+/g, ' ').trim();

/** dinamik qiymatni (sarlavha, ism...) HTML ichiga xavfsiz qo'yish */
export function esc(input: unknown): string {
  return plainText(input)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/** Telegram HTML rejimi uchun matnni xavfsiz qilish */
export function cleanHtml(input: unknown): string {
  let s = unescapeLiterals(String(input ?? ''));
  s = s
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<!(?:[^>]*)>/g, '')
    .replace(/<\?[\s\S]*?\?>/g, '');
  /* markdown qalin yozuvi → <b> */
  s = s
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replace(/__([^_\n]+)__/g, '<b>$1</b>');

  const stack: string[] = [];
  let out = '';
  let last = 0;
  const tagRe = /<(\/?)([a-zA-Z][a-zA-Z0-9-]*)((?:\s[^<>]*?)?)(\/?)>/g;
  let m: RegExpExecArray | null;

  const hrefOf = (attrs: string): string | null => {
    const hm = attrs.match(/href\s*=\s*"([^"]*)"/i) ?? attrs.match(/href\s*=\s*'([^']*)'/i) ?? attrs.match(/href\s*=\s*([^\s>]+)/i);
    if (!hm) return null;
    const url = decodeEntities(hm[1]).replace(/[\s<>"']/g, '');
    return /^(https?:\/\/|tg:\/\/)/i.test(url) ? url : null;
  };

  while ((m = tagRe.exec(s)) !== null) {
    out += escText(s.slice(last, m.index));
    last = tagRe.lastIndex;
    const closing = m[1] === '/';
    const rawName = m[2].toLowerCase();
    const attrs = m[3] ?? '';
    const selfClosing = m[4] === '/';

    if (rawName === 'br') {
      if (!closing) out += '\n';
      continue;
    }
    const name = ALLOWED_TAGS[rawName];
    if (!name) continue; /* ruxsatsiz teg tashlanadi, ichidagi matn qoladi */

    if (closing) {
      const at = stack.lastIndexOf(name);
      if (at >= 0) {
        while (stack.length > at) out += `</${stack.pop()}>`;
      }
      continue;
    }

    if (name === 'a') {
      const url = hrefOf(attrs);
      if (!url) continue;
      out += `<a href="${url.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}">`;
      if (selfClosing) out += '</a>';
      else stack.push('a');
      continue;
    }

    out += `<${name}>`;
    if (selfClosing) out += `</${name}>`;
    else stack.push(name);
  }
  out += escText(s.slice(last));
  while (stack.length) out += `</${stack.pop()}>`;
  return out.replace(/\n{3,}/g, '\n\n');
}

const hasHtmlTags = (s: string) => /<\/?(?:b|i|u|s|strong|em|code|pre|a|blockquote|tg-spoiler)[\s>]/i.test(s);
const hasMarkdownBold = (s: string) => /\*\*[^*]+\*\*/.test(s) || /__[^_\n]+__/.test(s);

const PLAIN_ONLY_METHODS = new Set(['setMyDescription', 'setMyShortDescription', 'setMyName']);
const ONE_LINE_PLAIN = new Set(['setMyName', 'setMyShortDescription', 'answerCallbackQuery']);

function cleanKeyboard(kb: any): any {
  if (!kb || typeof kb !== 'object') return kb;
  const clone = JSON.parse(JSON.stringify(kb));
  const cleanBtn = (b: any) => {
    if (b && typeof b.text === 'string') b.text = singleLine(plainText(b.text)).slice(0, 64);
  };
  for (const row of clone.inline_keyboard ?? []) for (const b of row ?? []) cleanBtn(b);
  for (const row of clone.keyboard ?? []) for (const b of row ?? []) cleanBtn(b);
  return clone;
}

/** Telegram Bot API payloadidagi barcha matn maydonlarini tozalaydi (klon qaytaradi) */
export function cleanPayload(method: string, payload: unknown): unknown {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return payload;
  const p: any = { ...(payload as Record<string, unknown>) };

  if (p.reply_markup) p.reply_markup = cleanKeyboard(p.reply_markup);

  if (PLAIN_ONLY_METHODS.has(method)) {
    for (const k of ['name', 'short_description', 'description'] as const) {
      if (typeof p[k] === 'string') {
        p[k] = ONE_LINE_PLAIN.has(method) && k !== 'description'
          ? singleLine(plainText(p[k]))
          : plainText(p[k]).trim();
      }
    }
    return p;
  }

  if (method === 'answerCallbackQuery') {
    if (typeof p.text === 'string') p.text = singleLine(plainText(p.text)).slice(0, 200);
    return p;
  }

  if (method === 'sendPoll') {
    if (typeof p.question === 'string') p.question = plainText(p.question);
    if (Array.isArray(p.options)) p.options = p.options.map((o: unknown) => singleLine(plainText(o)));
    if (typeof p.explanation === 'string') {
      p.explanation = p.explanation_parse_mode === 'HTML'
        ? cleanHtml(p.explanation)
        : plainText(p.explanation);
    }
    return p;
  }

  for (const field of ['text', 'caption'] as const) {
    if (typeof p[field] !== 'string') continue;
    const parseMode = field === 'text' ? p.parse_mode : (p.caption_parse_mode ?? p.parse_mode);
    if (parseMode === 'HTML') {
      p[field] = cleanHtml(p[field]);
      if (field === 'caption' && p.caption_parse_mode === undefined) p.parse_mode = 'HTML';
    } else if (hasHtmlTags(p[field]) || hasMarkdownBold(p[field])) {
      /* teglar bor-u parse_mode yo'q — xom ko'rinmasligi uchun HTML qo'shamiz
         (caption uchun ham parse_mode ishlatiladi — Bot API shunday) */
      p[field] = cleanHtml(p[field]);
      p.parse_mode = 'HTML';
    } else {
      p[field] = plainText(p[field]);
    }
  }

  if (typeof p.explanation === 'string' && method !== 'sendPoll') {
    p.explanation = p.explanation_parse_mode === 'HTML' ? cleanHtml(p.explanation) : plainText(p.explanation);
  }

  return p;
}
