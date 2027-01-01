// Diagrammalar: bot «rasm» ko'rinishida tushuntirish chizadi (PNG, tashqi kutubxonasiz).
import { Canvas, type RGB } from './png.ts';

const THEMES: Record<string, { bg: RGB; card: RGB; ink: RGB; soft: RGB; accent: RGB; accent2: RGB; line: RGB }> = {
  blue:   { bg: [244, 248, 255], card: [255, 255, 255], ink: [22, 32, 60],  soft: [120, 138, 175], accent: [61, 111, 245], accent2: [18, 160, 120], line: [205, 219, 245] },
  violet: { bg: [248, 245, 255], card: [255, 255, 255], ink: [34, 24, 64],  soft: [140, 128, 178], accent: [124, 77, 255], accent2: [236, 72, 153], line: [222, 210, 250] },
  green:  { bg: [243, 252, 248], card: [255, 255, 255], ink: [16, 48, 38],  soft: [120, 158, 142], accent: [18, 160, 120], accent2: [61, 111, 245], line: [200, 232, 220] },
  dark:   { bg: [18, 22, 34],    card: [28, 34, 52],    ink: [236, 242, 255], soft: [150, 166, 200], accent: [96, 150, 255], accent2: [64, 210, 160], line: [46, 56, 84] },
};

export type ThemeName = keyof typeof THEMES;

/** matnni kenglikka qarab bo'laklarga ajratadi (so'z bo'yicha) */
function wrap(str: string, maxChars: number): string[] {
  const words = String(str ?? '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    if (!cur) { cur = w; continue; }
    if ((cur + ' ' + w).length <= maxChars) cur += ' ' + w;
    else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  return lines.length ? lines : [''];
}

/** lotin harflarini shrift qo'llaydigan shaklga keltiradi (o', g', ʻ kabi belgilarni ham) */
function ascii(str: string): Promise<string> {
  return String(str ?? '')
    .replace(/[‘’ʻ`´]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, '-')
    .replace(/[«»]/g, '"')
    .replace(/[^\x20-\x7E]/g, '')
    .toUpperCase();
}

function shield(c: Canvas, x: number, y: number, r: number, bg: RGB, ink: RGB, num: string) {
  c.fill; // noop
  for (let yy = -r; yy <= r; yy++) {
    for (let xx = -r; xx <= r; xx++) {
      if (xx * xx + yy * yy <= r * r) c.set(x + xx, y + yy, bg);
    }
  }
  const t = ascii(num);
  const sc = r >= 16 ? 2 : 1;
  const tw = c.textWidth(t, sc);
  c.text(x - Math.round(tw / 2), y - Math.round((8 * sc + (sc - 1) * 7) / 2), t, ink, sc);
}

/* ─────────────────── 1) SLAYD: sarlavha + bandlar ─────────────────── */
export async function slidePng(opts: {
  title: string;
  bullets: string[];
  footer?: string;
  theme?: ThemeName;
  width?: number;
}): Promise<string> {
  const th = THEMES[opts.theme ?? 'blue'] ?? THEMES.blue;
  const W = Math.max(520, Math.min(1000, opts.width ?? 760));
  const pad = 36;
  const headerH = 96;
  const bodyLines: { text: string; bullet: boolean }[] = [];
  for (const b of opts.bullets ?? []) {
    const parts = wrap(b, 34);
    parts.forEach((p, i) => bodyLines.push({ text: p, bullet: i === 0 }));
  }
  const lineH = 34;
  const gapAfter = 14;
  let bodyH = pad;
  for (let i = 0; i < bodyLines.length; i++) {
    bodyH += lineH + (bodyLines[i + 1] ? 0 : gapAfter);
  }
  const H = headerH + Math.max(bodyH, 120) + (opts.footer ? 56 : 24);

  const c = new Canvas(W, H, th.bg);
  /* sarlavha paneli */
  c.roundRect(pad, 22, W - pad * 2, 72, 18, th.accent, true);
  const titleLines = wrap(ascii(opts.title), 26).slice(0, 2);
  if (titleLines.length === 2) {
    c.textCenter(30, titleLines[0], [255, 255, 255], 2);
    c.textCenter(56, titleLines[1], [255, 255, 255], 2);
  } else {
    c.textCenter(44, titleLines[0], [255, 255, 255], 2);
  }

  /* bandlar */
  let y = headerH + 22;
  let idx = 0;
  for (const ln of bodyLines) {
    if (ln.bullet) {
      idx += 1;
      shield(c, pad + 20, y + 11, 15, th.accent, [255, 255, 255], String(idx));
    }
    c.text(pad + 48, y, ascii(ln.text), th.ink, 2);
    y += lineH + (ln.text === bodyLines[bodyLines.length - 1]?.text ? 0 : 4);
  }
  if (opts.footer) {
    c.text(pad, H - 40, ascii(opts.footer), th.soft, 1);
  }
  return c.toBase64Zip();
}

/* ─────────────────── 2) GURUH: fikr xaritasi (markaz + shoxlar) ─────────────────── */
export async function mindmapPng(opts: { center: string; branches: string[]; theme?: ThemeName }): Promise<string> {
  const th = THEMES[opts.theme ?? 'violet'] ?? THEMES.violet;
  const branches = (opts.branches ?? []).slice(0, 6).map((b) => ascii(b));
  const W = 860;
  const branchH = 52;
  const H = Math.max(360, 150 + branches.length * (branchH + 16));

  const c = new Canvas(W, H, th.bg);
  const cy = Math.round(H / 2);
  /* markaziy tugun */
  const cboxX = 24, cboxW = 380, cboxH = 112;
  c.roundRect(cboxX, cy - cboxH / 2, cboxW, cboxH, 24, th.accent, true);
  const cl = wrap(ascii(opts.center), 18).slice(0, 3);
  const lineH = 28;
  cl.forEach((l, i) => {
    const tw = c.textWidth(l, 2);
    const ty = Math.round(cy - (cl.length * lineH) / 2 + i * lineH + 5);
    c.text(Math.round(cboxX + (cboxW - tw) / 2), ty, l, [255, 255, 255], 2);
  });

  /* shoxlar */
  const total = branches.length * (branchH + 16) - 16;
  const y0 = Math.round((H - total) / 2);
  branches.forEach((b, i) => {
    const by = y0 + i * (branchH + 16);
    const bx = 440, bw = W - bx - 24;
    const col = i % 2 === 0 ? th.accent2 : th.accent;
    c.line(cboxX + cboxW, cy, bx, by + branchH / 2, th.line, 3);
    c.roundRect(bx, by, bw, branchH, 14, th.card, true);
    c.roundRect(bx, by, bw, branchH, 14, col, false, 2);
    const maxCh = Math.max(6, Math.floor((bw - 34) / 17));
    const bl = wrap(b, maxCh)[0];
    c.text(bx + 16, by + Math.round((branchH - 16) / 2), bl, th.ink, 2);
  });
  return c.toBase64Zip();
}

/* ─────────────────── 3) JADVAL ─────────────────── */
export async function tablePng(opts: { title?: string; head: string[]; rows: string[][]; theme?: ThemeName }): Promise<string> {
  const th = THEMES[opts.theme ?? 'blue'] ?? THEMES.blue;
  const head = (opts.head ?? []).map(ascii);
  const cols = Math.max(head.length, ...(opts.rows ?? []).map((r) => r.length), 1);
  const W = Math.min(1000, Math.max(520, 60 + cols * 210));
  const pad = 28;
  const colW = Math.floor((W - pad * 2) / cols);
  const rowH = 46;
  const headH = 54;
  const titleH = opts.title ? 78 : 24;
  const rows = (opts.rows ?? []).slice(0, 14);
  const H = titleH + headH + rows.length * rowH + pad + 16;

  const c = new Canvas(W, H, th.bg);
  if (opts.title) {
    c.roundRect(pad, 18, W - pad * 2, 52, 14, th.accent, true);
    c.textCenter(34, ascii(opts.title), [255, 255, 255], 2);
  }
  let y = titleH;
  c.roundRect(pad, y, W - pad * 2, headH, 12, th.ink, true);
  head.slice(0, cols).forEach((h, i) => {
    const t = wrap(h, Math.floor((colW - 16) / 10))[0];
    c.text(pad + i * colW + 10, y + 17, t, [255, 255, 255], 1);
  });
  y += headH + 6;
  rows.forEach((r, ri) => {
    c.roundRect(pad, y, W - pad * 2, rowH - 4, 8, th.card, true);
    c.roundRect(pad, y, W - pad * 2, rowH - 4, 8, th.line, false, 1);
    for (let ci = 0; ci < cols; ci++) {
      const val = ascii(String(r[ci] ?? ''));
      const maxCh = Math.max(6, Math.floor((colW - 14) / 10));
      c.text(pad + ci * colW + 10, y + 15, val.slice(0, maxCh), ci === 0 ? th.ink : th.soft, 1);
    }
    y += rowH;
  });
  return c.toBase64Zip();
}

/* ─────────────────── 4) USTUNLAR DIAGRAMMASI ─────────────────── */
export async function barsPng(opts: { title?: string; labels: string[]; values: number[]; theme?: ThemeName }): Promise<string> {
  const th = THEMES[opts.theme ?? 'blue'] ?? THEMES.blue;
  const W = 860, H = 420;
  const c = new Canvas(W, H, th.bg);
  if (opts.title) {
    c.roundRect(24, 18, W - 48, 52, 14, th.accent, true);
    c.textCenter(34, ascii(opts.title), [255, 255, 255], 2);
  }
  const left = 56, right = W - 36, top = 92, bottom = H - 70;
  const vals = (opts.values ?? []).map((v) => (Number.isFinite(Number(v)) ? Number(v) : 0));
  const maxV = Math.max(1, ...vals.map((v) => (v < 0 ? -v : v)));
  c.line(left - 6, top, left - 6, bottom + 6, th.line, 2);
  c.line(left - 6, bottom + 6, right + 6, bottom + 6, th.line, 2);
  const n = Math.max(1, vals.length);
  const slot = (right - left) / n;
  const barW = Math.max(18, Math.min(70, Math.floor(slot * 0.62)));
  vals.forEach((v, i) => {
    const h = Math.round((Math.abs(v) / maxV) * (bottom - top));
    const x = Math.round(left + i * slot + (slot - barW) / 2);
    c.roundRect(x, bottom - h + 6, barW, Math.max(2, h), Math.min(10, barW / 3), i % 2 ? th.accent2 : th.accent, true);
    const lab = ascii(String(opts.labels[i] ?? '')).slice(0, Math.max(4, Math.floor(barW / 10) + 2));
    const tw = c.textWidth(lab, 1);
    c.text(x + Math.round((barW - tw) / 2), bottom + 18, lab, th.soft, 1);
    const vt = ascii(String(v));
    const vt2 = c.textWidth(vt, 1);
    c.text(x + Math.round((barW - vt2) / 2), bottom - h - 12, vt, th.ink, 1);
  });
  return c.toBase64Zip();
}

/* ─────────────────── 5) OQIM (qadamlar zanjiri) ─────────────────── */
export async function flowPng(opts: { title?: string; steps: string[]; theme?: ThemeName }): Promise<string> {
  const th = THEMES[opts.theme ?? 'green'] ?? THEMES.green;
  const steps = (opts.steps ?? []).slice(0, 6).map(ascii);
  const W = 860;
  const boxH = 62, gap = 26;
  const H = 86 + steps.length * boxH + (steps.length - 1) * gap + 30;
  const c = new Canvas(W, H, th.bg);
  if (opts.title) {
    c.roundRect(24, 16, W - 48, 50, 14, th.accent, true);
    c.textCenter(31, ascii(opts.title), [255, 255, 255], 2);
  }
  let y = 84;
  steps.forEach((s, i) => {
    c.roundRect(48, y, W - 96, boxH, 16, th.card, true);
    c.roundRect(48, y, W - 96, boxH, 16, i === 0 ? th.accent : th.line, false, 2);
    shield(c, 82, y + Math.round(boxH / 2), 16, i === 0 ? th.accent : th.accent2, [255, 255, 255], String(i + 1));
    c.text(112, y + Math.round((boxH - 16) / 2), wrap(s, 32)[0], th.ink, 2);
    if (i < steps.length - 1) {
      c.line(W / 2, y + boxH + 2, W / 2, y + boxH + gap - 2, th.accent, 3);
      /* pastga strelka */
      c.line(W / 2, y + boxH + gap - 2, W / 2 - 8, y + boxH + gap - 10, th.accent, 3);
      c.line(W / 2, y + boxH + gap - 2, W / 2 + 8, y + boxH + gap - 10, th.accent, 3);
    }
    y += boxH + gap;
  });
  return c.toBase64Zip();
}

/* ─────────────────── 6) NATIJA KARTASI (test yakuni) ─────────────────── */
export async function scorecardPng(opts: {
  title: string;
  rows: { name: string; correct: number; total: number }[];
  theme?: ThemeName;
}): Promise<string> {
  const th = THEMES[opts.theme ?? 'blue'] ?? THEMES.blue;
  const rows = (opts.rows ?? []).slice(0, 12);
  const W = 760, rowH = 52;
  const H = 100 + rows.length * rowH + 30;
  const c = new Canvas(W, H, th.bg);
  c.roundRect(24, 18, W - 48, 58, 16, th.accent, true);
  c.textCenter(39, ascii(opts.title), [255, 255, 255], 2);
  let y = 92;
  rows.forEach((r, i) => {
    const pct = r.total > 0 ? Math.round((r.correct / r.total) * 100) : 0;
    c.roundRect(24, y, W - 48, rowH - 8, 12, th.card, true);
    c.roundRect(24, y, W - 48, rowH - 8, 12, th.line, false, 1);
    const medal = i === 0 ? th.accent2 : th.soft;
    shield(c, 54, y + 22, 15, medal, [255, 255, 255], String(i + 1));
    c.text(84, y + 14, ascii(r.name).slice(0, 14), th.ink, 2);
    /* foiz chizig'i */
    const bwx = 120, bx = W - 24 - bwx - 16;
    const ftxt = `${r.correct}/${r.total}`;
    const ftw = c.textWidth(ftxt, 2);
    c.text(bx - ftw - 14, y + 14, ftxt, th.ink, 2);
    c.roundRect(bx, y + 14, bwx, 18, 9, th.line, true);
    const fillW = Math.max(6, Math.round((bwx * Math.min(100, pct)) / 100));
    c.roundRect(bx, y + 14, fillW, 18, 9, pct >= 70 ? th.accent2 : th.accent, true);
    y += rowH;
  });
  return c.toBase64Zip();
}

/* ─────────────────── 7) MATN kartasi (bitta katta g'oya) ─────────────────── */
export async function notePng(opts: { label?: string; text: string; theme?: ThemeName }): Promise<string> {
  const th = THEMES[opts.theme ?? 'dark'] ?? THEMES.dark;
  const W = 720;
  const lines = wrap(ascii(opts.text), 32).slice(0, 12);
  const H = 70 + lines.length * 32 + (opts.label ? 50 : 20);
  const c = new Canvas(W, H, th.bg);
  if (opts.label) {
    c.roundRect(28, 20, W - 56, 44, 12, th.accent2, true);
    c.textCenter(33, ascii(opts.label), [255, 255, 255], 2);
  }
  let y = opts.label ? 84 : 40;
  for (const l of lines) {
    c.text(40, y, l, th.ink, 2);
    y += 32;
  }
  return c.toBase64Zip();
}
