/**
 * Ko'rinish (look) tizimi — 5 ta uslub, fon va o'lcham.
 * Hammasi shu qurilmada saqlanadi (localStorage), Telegram themeChanged
 * hodisasi tanlangan uslubni BOSIB KETMAYDI (applyLook har doim ustun).
 */
import { useEffect, useState } from 'react';
import { call } from './api';

export type Scheme = 'light' | 'dark';
export type ThemeKey = 'aura-day' | 'aura-night' | 'royal' | 'sand' | 'mint';
export type BgKey = 'theme' | 'white' | 'black' | 'madina' | 'sea' | 'waterfall' | 'mountain' | 'meadow' | 'photo';
export type Density = 'compact' | 'normal' | 'large';

export type Look = { theme: ThemeKey; bg: BgKey; density: Density; photo: string | null };

const KEY = 'mq_look_v2';

type Pal = Record<string, string>;

export type Theme = {
  key: ThemeKey;
  name: string;
  hint: string;
  scheme: Scheme;
  pal: Pal;
  aura: Pal;      // --aura-* (gradient/soya) o'zgaruvchilari
  dots: string[]; // mini ko'rinish uchun 3 rang
};

const LIGHT_SHADOW = '0 14px 40px -18px rgba(19, 36, 80, .35)';
const DARK_SHADOW = '0 18px 44px -20px rgba(0, 0, 0, .8)';

export const THEMES: Theme[] = [
  {
    key: 'aura-day',
    name: 'Aura · kunduz',
    hint: 'Toza, yorug‘, havo ko‘p',
    scheme: 'light',
    dots: ['#e9edf7', '#3d6ff5', '#ffffff'],
    pal: {
      '--tg-bg': '#e9edf7', '--tg-sec': '#ffffff', '--tg-text': '#0d1728', '--tg-hint': '#5a6b88',
      '--tg-line': 'rgba(15,32,66,.09)', '--tg-link': '#3d6ff5', '--tg-btn': '#3d6ff5', '--tg-btn-text': '#ffffff',
      '--tg-header': '#e9edf7', '--tg-accent': '#3d6ff5', '--tg-chat': '#dfe5f3',
      '--tg-bubble-in': '#ffffff', '--tg-bubble-out': '#e2ebff', '--tg-bubble-text-in': '#0d1728',
      '--tg-bubble-text-out': '#0d1728', '--tg-surface': '#f3f6fc', '--tg-surface-2': '#e8eefa',
      '--tg-ok': '#12a06b', '--tg-warn': '#c9821f', '--tg-bad': '#e0447f', '--tg-shadow': '0 1px 2px rgba(16,35,47,.06)',
    },
    aura: {
      '--aura-brand': '#3d6ff5', '--aura-violet': '#7b5cf6', '--aura-rose': '#f45c9c',
      '--aura-brand-rgb': '61, 111, 245', '--aura-violet-rgb': '123, 92, 246', '--aura-rose-rgb': '244, 92, 156',
      '--aura-grad': 'linear-gradient(135deg, #3d6ff5, #7b5cf6 55%, #f45c9c 130%)',
      '--aura-grad-2': 'linear-gradient(135deg, #3d6ff5, #7b5cf6)',
      '--aura-shadow': LIGHT_SHADOW, '--aura-shadow-lg': '0 18px 44px -22px rgba(8, 16, 40, .55)',
      '--aura-header': 'rgba(233,237,247,.92)', '--aura-dock': 'rgba(255,255,255,.94)',
      '--aura-glass-line': 'rgba(15,32,66,.09)',
    },
  },
  {
    key: 'aura-night',
    name: 'Aura · tun',
    hint: 'Chuqur ko‘k, ko‘zni charchatmaydi',
    scheme: 'dark',
    dots: ['#080d17', '#7ea2ff', '#111a29'],
    pal: {
      '--tg-bg': '#080d17', '--tg-sec': '#111a29', '--tg-text': '#edf2fb', '--tg-hint': '#9caac0',
      '--tg-line': 'rgba(255,255,255,.08)', '--tg-link': '#7ea2ff', '--tg-btn': '#3d6ff5', '--tg-btn-text': '#ffffff',
      '--tg-header': '#080d17', '--tg-accent': '#7ea2ff', '--tg-chat': '#0c1421',
      '--tg-bubble-in': '#16202f', '--tg-bubble-out': '#1c2f52', '--tg-bubble-text-in': '#edf2fb',
      '--tg-bubble-text-out': '#edf2fb', '--tg-surface': 'rgba(255,255,255,.06)', '--tg-surface-2': 'rgba(255,255,255,.1)',
      '--tg-ok': '#24c58b', '--tg-warn': '#f4a13a', '--tg-bad': '#f45c9c', '--tg-shadow': '0 1px 2px rgba(0,0,0,.5)',
    },
    aura: {
      '--aura-brand': '#3d6ff5', '--aura-violet': '#7b5cf6', '--aura-rose': '#f45c9c',
      '--aura-brand-rgb': '61, 111, 245', '--aura-violet-rgb': '123, 92, 246', '--aura-rose-rgb': '244, 92, 156',
      '--aura-grad': 'linear-gradient(135deg, #3d6ff5, #7b5cf6 55%, #f45c9c 130%)',
      '--aura-grad-2': 'linear-gradient(135deg, #4b7bff, #8b6cff)',
      '--aura-shadow': DARK_SHADOW, '--aura-shadow-lg': '0 22px 52px -26px rgba(0,0,0,.9)',
      '--aura-header': 'rgba(8,13,23,.9)', '--aura-dock': 'rgba(17,26,41,.95)',
      '--aura-glass-line': 'rgba(255,255,255,.08)',
    },
  },
  {
    key: 'royal',
    name: 'Qirollik',
    hint: 'Binafsha, to‘q, hashamatli',
    scheme: 'dark',
    dots: ['#0d0a1c', '#b294ff', '#2a1f57'],
    pal: {
      '--tg-bg': '#0d0a1c', '--tg-sec': '#171130', '--tg-text': '#f1ecff', '--tg-hint': '#a89ec9',
      '--tg-line': 'rgba(255,255,255,.09)', '--tg-link': '#b294ff', '--tg-btn': '#7c4dff', '--tg-btn-text': '#ffffff',
      '--tg-header': '#0d0a1c', '--tg-accent': '#b294ff', '--tg-chat': '#100c22',
      '--tg-bubble-in': '#1b1436', '--tg-bubble-out': '#2a1f57', '--tg-bubble-text-in': '#f1ecff',
      '--tg-bubble-text-out': '#f1ecff', '--tg-surface': 'rgba(255,255,255,.07)', '--tg-surface-2': 'rgba(255,255,255,.12)',
      '--tg-ok': '#35d6a4', '--tg-warn': '#ffb35c', '--tg-bad': '#ff6fa5', '--tg-shadow': '0 1px 2px rgba(0,0,0,.55)',
    },
    aura: {
      '--aura-brand': '#7c4dff', '--aura-violet': '#b294ff', '--aura-rose': '#ff6fa5',
      '--aura-brand-rgb': '124, 77, 255', '--aura-violet-rgb': '178, 148, 255', '--aura-rose-rgb': '255, 111, 165',
      '--aura-grad': 'linear-gradient(135deg, #7c4dff, #b294ff 60%, #ff6fa5 130%)',
      '--aura-grad-2': 'linear-gradient(135deg, #7c4dff, #b294ff)',
      '--aura-shadow': DARK_SHADOW, '--aura-shadow-lg': '0 22px 52px -26px rgba(0,0,0,.9)',
      '--aura-header': 'rgba(13,10,28,.9)', '--aura-dock': 'rgba(23,17,48,.95)',
      '--aura-glass-line': 'rgba(255,255,255,.09)',
    },
  },
  {
    key: 'sand',
    name: 'Qum va oltin',
    hint: 'Iliq, yumshoq, qog‘ozday',
    scheme: 'light',
    dots: ['#f4efe6', '#a5702a', '#fffdf9'],
    pal: {
      '--tg-bg': '#f4efe6', '--tg-sec': '#fffdf9', '--tg-text': '#241c12', '--tg-hint': '#7c6a55',
      '--tg-line': 'rgba(60,40,20,.1)', '--tg-link': '#a5702a', '--tg-btn': '#a5702a', '--tg-btn-text': '#ffffff',
      '--tg-header': '#f4efe6', '--tg-accent': '#a5702a', '--tg-chat': '#efe7da',
      '--tg-bubble-in': '#fffdf9', '--tg-bubble-out': '#f6e8d2', '--tg-bubble-text-in': '#241c12',
      '--tg-bubble-text-out': '#241c12', '--tg-surface': '#faf5ec', '--tg-surface-2': '#f1e8da',
      '--tg-ok': '#2f8f5b', '--tg-warn': '#b8791b', '--tg-bad': '#c0453f', '--tg-shadow': '0 1px 2px rgba(70,45,20,.07)',
    },
    aura: {
      '--aura-brand': '#a5702a', '--aura-violet': '#c08a3e', '--aura-rose': '#cf6b4f',
      '--aura-brand-rgb': '165, 112, 42', '--aura-violet-rgb': '192, 138, 62', '--aura-rose-rgb': '207, 107, 79',
      '--aura-grad': 'linear-gradient(135deg, #a5702a, #c08a3e 60%, #cf6b4f 130%)',
      '--aura-grad-2': 'linear-gradient(135deg, #a5702a, #c08a3e)',
      '--aura-shadow': LIGHT_SHADOW, '--aura-shadow-lg': '0 18px 44px -22px rgba(80,50,20,.45)',
      '--aura-header': 'rgba(244,239,230,.92)', '--aura-dock': 'rgba(255,253,249,.95)',
      '--aura-glass-line': 'rgba(60,40,20,.1)',
    },
  },
  {
    key: 'mint',
    name: 'Yashil tong',
    hint: 'Sovuq, tetik, musaffo',
    scheme: 'light',
    dots: ['#eaf4ef', '#0f9d6b', '#ffffff'],
    pal: {
      '--tg-bg': '#eaf4ef', '--tg-sec': '#ffffff', '--tg-text': '#0c2018', '--tg-hint': '#4f7060',
      '--tg-line': 'rgba(10,60,40,.1)', '--tg-link': '#0f9d6b', '--tg-btn': '#0f9d6b', '--tg-btn-text': '#ffffff',
      '--tg-header': '#eaf4ef', '--tg-accent': '#0f9d6b', '--tg-chat': '#dcefe4',
      '--tg-bubble-in': '#ffffff', '--tg-bubble-out': '#d9f2e6', '--tg-bubble-text-in': '#0c2018',
      '--tg-bubble-text-out': '#0c2018', '--tg-surface': '#f1f8f4', '--tg-surface-2': '#e3f0e9',
      '--tg-ok': '#0f9d6b', '--tg-warn': '#b8791b', '--tg-bad': '#d93e5c', '--tg-shadow': '0 1px 2px rgba(10,50,35,.07)',
    },
    aura: {
      '--aura-brand': '#0f9d6b', '--aura-violet': '#12a3a3', '--aura-rose': '#e0607f',
      '--aura-brand-rgb': '15, 157, 107', '--aura-violet-rgb': '18, 163, 163', '--aura-rose-rgb': '224, 96, 127',
      '--aura-grad': 'linear-gradient(135deg, #0f9d6b, #12a3a3 60%, #e0607f 130%)',
      '--aura-grad-2': 'linear-gradient(135deg, #0f9d6b, #12a3a3)',
      '--aura-shadow': LIGHT_SHADOW, '--aura-shadow-lg': '0 18px 44px -22px rgba(8,60,40,.4)',
      '--aura-header': 'rgba(234,244,239,.92)', '--aura-dock': 'rgba(255,255,255,.95)',
      '--aura-glass-line': 'rgba(10,60,40,.1)',
    },
  },
];

export const THEME_MAP: Record<ThemeKey, Theme> = THEMES.reduce((m, t) => ({ ...m, [t.key]: t }), {} as any);

export const BGS: { k: BgKey; name: string; hint: string }[] = [
  { k: 'theme', name: 'Uslub foni', hint: 'tanlangan uslub bilan uyg‘un' },
  { k: 'madina', name: 'Madina shahri', hint: 'kechki shahar manzarasi' },
  { k: 'sea', name: 'Dengiz', hint: 'osoyish dengiz, sath' },
  { k: 'waterfall', name: 'Sharshara', hint: 'suv jilg‘asi, sershamol' },
  { k: 'mountain', name: 'Tog‘', hint: 'baland tog‘lar, bulut' },
  { k: 'meadow', name: 'Dala', hint: 'yashil dala, gulzor' },
  { k: 'white', name: 'Oq fon', hint: 'eng toza, eng yorug‘' },
  { k: 'black', name: 'Qora fon', hint: 'tunda ko‘zni charchatmaydi' },
  { k: 'photo', name: 'O‘z rasmim', hint: 'galereyadan tanlang' },
];

/** tabiat fonlari — ilova ichidagi mahalliy rasmlar (tashqi tarmoqsiz, tez ochiladi) */
const BASE = import.meta.env.BASE_URL || '/';
export const BG_IMAGES: Partial<Record<BgKey, string>> = {
  madina: `${BASE}bg-madina.jpg`,
  sea: `${BASE}bg-sea.jpg`,
  waterfall: `${BASE}bg-waterfall.jpg`,
  mountain: `${BASE}bg-mountain.jpg`,
  meadow: `${BASE}bg-meadow.jpg`,
};

export const DENSITIES: { k: Density; name: string; zoom: number }[] = [
  { k: 'compact', name: 'Ixcham', zoom: 1 },
  { k: 'normal', name: 'Qulay', zoom: 1.07 },
  { k: 'large', name: 'Katta', zoom: 1.15 },
];

const DEF: Look = { theme: 'aura-night', bg: 'theme', density: 'normal', photo: null };

/** serverdan kelgan standart ko'rinish (admin belgilaydi: app_settings.default_look) */
let serverDefault: Look | null = null;

function cleanLook(j: any, fallback: Look): Look {
  return {
    theme: THEME_MAP[j?.theme as ThemeKey] ? (j.theme as ThemeKey) : fallback.theme,
    bg: BGS.some((b) => b.k === j?.bg) ? (j.bg as BgKey) : fallback.bg,
    density: DENSITIES.some((d) => d.k === j?.density) ? (j.density as Density) : fallback.density,
    photo: typeof j?.photo === 'string' && j.photo.startsWith('data:') ? j.photo : fallback.photo ?? null,
  };
}

function hasLocal(): boolean {
  try { return !!localStorage.getItem(KEY); } catch { return false; }
}

export function getLook(): Look {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return serverDefault ? { ...serverDefault } : { ...DEF };
    return cleanLook(JSON.parse(raw), serverDefault ?? DEF);
  } catch {
    return serverDefault ? { ...serverDefault } : { ...DEF };
  }
}

/** serverdan kelgan ko'rinishlarni qo'llash:
 *  · `mine` — foydalanuvchining o'z tanlovi (qurilmalar orasida ko'chadi)
 *  · `def`  — admin belgilagan umumiy standart (yangi foydalanuvchi uchun)
 *  Mahalliy tanlov bo'lsa — u ustun (foydalanuvchini kutilmaganda o'zgartirmaymiz). */
export function applyRemoteLook(def: any, mine: any): Look {
  serverDefault = def ? cleanLook(def, DEF) : null;
  if (mine) {
    const remote = cleanLook(mine, serverDefault ?? DEF);
    if (!hasLocal()) {
      save(remote);
      applyLook(remote);
      window.dispatchEvent(new CustomEvent('mq-look', { detail: remote }));
      return remote;
    }
    return getLook();
  }
  if (!hasLocal()) {
    const l = getLook();
    applyLook(l);
    window.dispatchEvent(new CustomEvent('mq-look', { detail: l }));
    return l;
  }
  return getLook();
}

function save(l: Look) {
  try {
    localStorage.setItem(KEY, JSON.stringify(l));
  } catch {
    /* kvota to'lgan — rasmni tashlab, qolganini saqlaymiz */
    try { localStorage.setItem(KEY, JSON.stringify({ ...l, photo: null })); } catch { /* jim */ }
  }
}


/** #rrggbb → rgba(r,g,b,a) — WebView'larda ham ishonchli (color-mix'siz) */
function rgba(hex: string, a: number): string {
  const h = String(hex).trim();
  const m = h.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!m) return `rgba(0,0,0,${a})`;
  const v = m[1].length === 3 ? m[1].split('').map((c) => c + c).join('') : m[1];
  const n = parseInt(v, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/** tanlangan uslub + fon + o'lchamni qo'llash */
export function applyLook(l: Look = getLook()) {
  const root = document.documentElement;
  const th = THEME_MAP[l.theme] ?? THEME_MAP[DEF.theme];
  root.dataset.look = th.key;
  root.dataset.scheme = th.scheme;
  Object.entries(th.pal).forEach(([k, v]) => root.style.setProperty(k, v));
  Object.entries(th.aura).forEach(([k, v]) => root.style.setProperty(k, v));

  // eski (legacy) nomlar
  const legacy: Record<string, string> = {
    '--tg-theme-bg-color': '--tg-bg', '--tg-theme-secondary-bg-color': '--tg-sec',
    '--tg-theme-text-color': '--tg-text', '--tg-theme-hint-color': '--tg-hint',
    '--tg-theme-link-color': '--tg-link', '--tg-theme-button-color': '--tg-btn',
    '--tg-theme-button-text-color': '--tg-btn-text',
  };
  Object.entries(legacy).forEach(([dst, src]) => root.style.setProperty(dst, th.pal[src] ?? ''));

  // oq/qora fonga o'tilganda matn rangini moslash (o'qish uchun)
  if (l.bg === 'white') {
    root.style.setProperty('--tg-text', '#0d1728');
    root.style.setProperty('--tg-hint', '#5a6b88');
    root.style.setProperty('--tg-line', 'rgba(15,32,66,.1)');
    root.dataset.ink = 'dark';
  } else if (l.bg === 'black') {
    root.style.setProperty('--tg-text', '#f2f6ff');
    root.style.setProperty('--tg-hint', '#9aa7bd');
    root.style.setProperty('--tg-line', 'rgba(255,255,255,.1)');
    root.dataset.ink = 'light';
  } else {
    delete root.dataset.ink;
  }

  // o'lcham (butun ilova mutanosib kattalashadi)
  const dens = DENSITIES.find((d) => d.k === l.density) ?? DENSITIES[1];
  root.style.setProperty('--ui-zoom', String(dens.zoom));
  root.dataset.density = l.density;

  // fon qatlami
  const on = l.bg !== 'theme';
  root.dataset.lookbg = on ? '1' : '0';
  const img =
    (l.bg === 'madina' || l.bg === 'sea' || l.bg === 'waterfall' || l.bg === 'mountain' || l.bg === 'meadow')
      ? `url("${BG_IMAGES[l.bg] ?? ''}")`
      : l.bg === 'photo' && l.photo ? `url("${l.photo}")` : 'none';
  const solid = l.bg === 'white' ? '#ffffff' : l.bg === 'black' ? '#000000' : 'transparent';
  const base = th.pal['--tg-bg'] || '#000';
  root.style.setProperty('--look-img', img);
  root.style.setProperty('--look-solid', solid);
  /* YENGIL parda — fon aniq, tiniq ko'rinadi (ilgari 0.62→0.88 juda qoraytirardi).
     Matn kontrasti uchun kartalar (92% oq) va header soyasi yetarli. */
  /* JUDA YENGIL parda: fon tiniq va aniq ko'rinadi, lekin matn o'qiladi.
     (Ilgari 0.16→0.34 edi — rasm xiralashardi.) */
  root.style.setProperty(
    '--look-scrim',
    on && img !== 'none'
      ? `linear-gradient(180deg, ${rgba(base, 0.06)}, ${rgba(base, 0.18)})`
      : 'none',
  );
  /* fon ustidagi «shovqin» (nuqta, chiziq, naqsh) o'chiriladi — toza ko'rinsin */
  root.dataset.fonClean = on ? '1' : '0';

  // Telegram chrome ranglari
  try {
    const wa: any = (window as any).Telegram?.WebApp;
    wa?.setHeaderColor?.(th.pal['--tg-bg']);
    wa?.setBackgroundColor?.(th.pal['--tg-bg']);
    wa?.setBottomBarColor?.(th.pal['--tg-sec']);
  } catch { /* jim */ }
}

export function setLook(patch: Partial<Look>): Look {
  const next: Look = { ...getLook(), ...patch };
  if (next.bg === 'photo' && !next.photo) next.bg = 'madina';
  save(next);
  applyLook(next);
  window.dispatchEvent(new CustomEvent('mq-look', { detail: next }));
  /* tanlov serverga ham yoziladi (boshqa qurilmada ham shu ko'rinish ochiladi) */
  try {
    void call('look_save', { look: { theme: next.theme, bg: next.bg, density: next.density } }).catch(() => {});
  } catch { /* oflayn / guest — jim */ }
  return next;
}

export function resetLook(): Look {
  try { localStorage.removeItem(KEY); } catch { /* jim */ }
  const l: Look = serverDefault ? { ...serverDefault } : { ...DEF };
  save(l);
  applyLook(l);
  window.dispatchEvent(new CustomEvent('mq-look', { detail: l }));
  return l;
}

/** rasmni fon uchun tayyorlash: 1200px gacha kichraytirib JPEG qilamiz */
export async function makePhoto(file: File): Promise<string> {
  const dataUrl: string = await new Promise((res, rej) => {
    const fr = new FileReader();
    fr.onload = () => res(String(fr.result));
    fr.onerror = () => rej(new Error('Rasmni o‘qib bo‘lmadi'));
    fr.readAsDataURL(file);
  });
  const img: HTMLImageElement = await new Promise((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = () => rej(new Error('Rasm ochilmadi'));
    i.src = dataUrl;
  });
  const max = 1200;
  const scale = Math.min(1, max / Math.max(img.width, img.height));
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const ctx = cv.getContext('2d');
  if (!ctx) return dataUrl;
  ctx.drawImage(img, 0, 0, w, h);
  let out = cv.toDataURL('image/jpeg', 0.72);
  if (out.length > 1_600_000) out = cv.toDataURL('image/jpeg', 0.55);
  return out;
}

/** React hook: ko'rinish o'zgarsa komponentlar qayta chiziladi */
export function useLook(): [Look, (p: Partial<Look>) => Look] {
  const [look, setState] = useState<Look>(() => getLook());
  useEffect(() => {
    const on = (e: any) => setState(e?.detail ?? getLook());
    window.addEventListener('mq-look', on);
    return () => window.removeEventListener('mq-look', on);
  }, []);
  return [look, setLook];
}
