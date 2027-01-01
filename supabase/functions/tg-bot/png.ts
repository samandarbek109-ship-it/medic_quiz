// Sof TypeScript PNG yozuvchi + 8x8 bitmap shrift bilan diagramma/jadval chizish.
// Tashqi kutubxona yo'q: zlib o'rniga oddiy «stored» (siqilmagan) deflate bloklari.
// Natija: Telegram'ga sendPhoto bilan yuboriladigan haqiqiy PNG (base64).
import { glyph } from './font.ts';

/* ---------------- CRC32 + Adler32 ---------------- */
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function adler32(bytes: Uint8Array): number {
  let a = 1, b = 0;
  for (let i = 0; i < bytes.length; i++) {
    a = (a + bytes[i]) % 65521;
    b = (b + a) % 65521;
  }
  return ((b << 16) | a) >>> 0;
}

/* ---------------- zlib «stored» bloklari (siqilmagan, lekin to'g'ri) ---------------- */
function zlibStore(data: Uint8Array): Uint8Array {
  const MAX = 65535;
  const blocks = Math.max(1, Math.ceil(data.length / MAX));
  const out: number[] = [0x78, 0x01]; // CMF/FLG — deflate, 32K oyna
  let pos = 0;
  for (let i = 0; i < blocks; i++) {
    const chunk = data.subarray(pos, Math.min(pos + MAX, data.length));
    pos += chunk.length;
    out.push(i === blocks - 1 ? 0x01 : 0x00); // BFINAL|BTYPE=00 (stored)
    const len = chunk.length;
    out.push(len & 0xff, (len >>> 8) & 0xff);
    const nlen = (~len) & 0xffff;
    out.push(nlen & 0xff, (nlen >>> 8) & 0xff);
    for (let j = 0; j < chunk.length; j++) out.push(chunk[j]);
  }
  const ad = adler32(data);
  out.push((ad >>> 24) & 0xff, (ad >>> 16) & 0xff, (ad >>> 8) & 0xff, ad & 0xff);
  return new Uint8Array(out);
}

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, data.length, false);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)), false);
  return out;
}

/* ---------------- Canvas (RGB, 8-bit) ---------------- */
export type RGB = [number, number, number];

export class Canvas {
  w: number; h: number;
  px: Uint8Array; // RGB
  constructor(w: number, h: number, bg: RGB = [255, 255, 255]) {
    this.w = w; this.h = h;
    this.px = new Uint8Array(w * h * 3);
    this.fill(bg);
  }
  fill(c: RGB): void {
    const [r, g, b] = c;
    for (let i = 0; i < this.w * this.h; i++) {
      this.px[i * 3] = r; this.px[i * 3 + 1] = g; this.px[i * 3 + 2] = b;
    }
  }
  set(x: number, y: number, c: RGB): void {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = (y * this.w + x) * 3;
    this.px[i] = c[0]; this.px[i + 1] = c[1]; this.px[i + 2] = c[2];
  }
  rect(x: number, y: number, w: number, h: number, c: RGB, fill = true): void {
    if (fill) {
      for (let yy = Math.max(0, y); yy < Math.min(this.h, y + h); yy++)
        for (let xx = Math.max(0, x); xx < Math.min(this.w, x + w); xx++) this.set(xx, yy, c);
    } else {
      for (let xx = x; xx < x + w; xx++) { this.set(xx, y, c); this.set(xx, y + h - 1, c); }
      for (let yy = y; yy < y + h; yy++) { this.set(x, yy, c); this.set(x + w - 1, yy, c); }
    }
  }
  roundRect(x: number, y: number, w: number, h: number, r: number, c: RGB, fill = true, lw = 2): void {
    const rr = Math.min(r, Math.floor(Math.min(w, h) / 2));
    if (fill) {
      for (let yy = 0; yy < h; yy++) {
        for (let xx = 0; xx < w; xx++) {
          const dx = Math.min(xx, w - 1 - xx), dy = Math.min(yy, h - 1 - yy);
          if (dx < rr && dy < rr) {
            const ddx = rr - dx - 0.5, ddy = rr - dy - 0.5;
            if (ddx * ddx + ddy * ddy > rr * rr) continue;
          }
          this.set(x + xx, y + yy, c);
        }
      }
    } else {
      for (let t = 0; t < lw; t++) {
        for (let xx = rr; xx < w - rr; xx++) { this.set(x + xx, y + t, c); this.set(x + xx, y + h - 1 - t, c); }
        for (let yy = rr; yy < h - rr; yy++) { this.set(x + t, y + yy, c); this.set(x + w - 1 - t, y + yy, c); }
        for (const [cx, cy] of [[rr, rr], [w - rr - 1, rr], [rr, h - rr - 1], [w - rr - 1, h - rr - 1]] as const) {
          for (let a = 0; a <= 90; a++) {
            const ang = (a * Math.PI) / 180;
            const ox = cx < w / 2 ? -1 : 1, oy = cy < h / 2 ? -1 : 1;
            for (let tt = 0; tt < lw; tt++) {
              const rad = rr - tt;
              this.set(x + cx + Math.round(ox * rad * (1 - Math.cos(ang))), y + cy + Math.round(oy * rad * (1 - Math.sin(ang))), c);
            }
          }
        }
      }
    }
  }
  line(x0: number, y0: number, x1: number, y1: number, c: RGB, lw = 2): void {
    const dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx - dy, x = x0, y = y0;
    const half = Math.floor(lw / 2);
    for (let guard = 0; guard < 10000; guard++) {
      for (let oy = -half; oy <= half; oy++)
        for (let ox = -half; ox <= half; ox++) this.set(x + ox, y + oy, c);
      if (x === x1 && y === y1) break;
      const e2 = 2 * err;
      if (e2 > -dy) { err -= dy; x += sx; }
      if (e2 < dx) { err += dx; y += sy; }
    }
  }
  /** 8x8 shrift bilan matn (scale = necha marta kattalashtirish) */
  text(x: number, y: number, str: string, c: RGB, scale = 2): number {
    let cx = x;
    for (const ch of str.toUpperCase()) {
      const g = glyph(ch);
      for (let r = 0; r < 8; r++) {
        const row = g[r];
        for (let col = 0; col < 8; col++) {
          if (row & (1 << col)) {
            for (let sy = 0; sy < scale; sy++)
              for (let sx = 0; sx < scale; sx++) this.set(cx + col * scale + sx, y + r * scale + sy, c);
          }
        }
      }
      cx += 8 * scale + scale;
    }
    return cx;
  }
  textWidth(str: string, scale = 2): number {
    return [...str].length * (8 * scale + scale) - scale;
  }
  /** matnni o'rtaga joylashtirish */
  textCenter(cy: number, str: string, c: RGB, scale = 2): void {
    const tw = this.textWidth(str, scale);
    this.text(Math.round((this.w - tw) / 2), cy, str, c, scale);
  }
  /** siqilgan PNG (CompressionStream 'deflate' — zlib formati). Bo'lmasa — stored. */
  async toPNGZip(): Promise<Uint8Array> {
    const stride = this.w * 3 + 1;
    const raw = new Uint8Array(stride * this.h);
    for (let y = 0; y < this.h; y++) {
      raw[y * stride] = 0;
      raw.set(this.px.subarray(y * this.w * 3, (y + 1) * this.w * 3), y * stride + 1);
    }
    let idat = zlibStore(raw);
    try {
      const CS: any = (globalThis as any).CompressionStream;
      if (CS) {
        const cs = new CS('deflate');
        const stream = new Blob([raw]).stream().pipeThrough(cs);
        const buf = new Uint8Array(await new Response(stream).arrayBuffer());
        if (buf.length > 8) idat = buf;
      }
    } catch { /* siqilmadi — stored qoladi */ }
    const ihdr = new Uint8Array(13);
    const dv = new DataView(ihdr.buffer);
    dv.setUint32(0, this.w, false);
    dv.setUint32(4, this.h, false);
    ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
    const sig = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const parts = [sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', idat), pngChunk('IEND', new Uint8Array(0))];
    const total = parts.reduce((n, p) => n + p.length, 0);
    const out = new Uint8Array(total);
    let o = 0;
    for (const p of parts) { out.set(p, o); o += p.length; }
    return out;
  }

  async toBase64Zip(): Promise<string> {
    const bytes = await this.toPNGZip();
    let bin = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk) as any);
    }
    return btoa(bin);
  }

  toPNG(): Uint8Array {
    /* sRGB (color type 2), 8-bit */
    const stride = this.w * 3 + 1;
    const raw = new Uint8Array(stride * this.h);
    for (let y = 0; y < this.h; y++) {
      raw[y * stride] = 0; // filtr: None
      raw.set(this.px.subarray(y * this.w * 3, (y + 1) * this.w * 3), y * stride + 1);
    }
    const ihdr = new Uint8Array(13);
    const dv = new DataView(ihdr.buffer);
    dv.setUint32(0, this.w, false);
    dv.setUint32(4, this.h, false);
    ihdr[8] = 8;  // bit depth
    ihdr[9] = 2;  // color type: truecolour
    ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
    const sig = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const parts = [
      sig,
      pngChunk('IHDR', ihdr),
      pngChunk('IDAT', zlibStore(raw)),
      pngChunk('IEND', new Uint8Array(0)),
    ];
    const total = parts.reduce((n, p) => n + p.length, 0);
    const out = new Uint8Array(total);
    let o = 0;
    for (const p of parts) { out.set(p, o); o += p.length; }
    return out;
  }
  toBase64(): string {
    const bytes = this.toPNG();
    let bin = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk) as any);
    }
    return btoa(bin);
  }
}
