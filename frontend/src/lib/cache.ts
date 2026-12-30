/** Tez ishlash uchun kesh: xotirada + localStorage (stale-while-revalidate).
 *  Maqsad: dars/test sahifasi OCHILISHIDA darhol ko'rinadi, tarmoq esa fonda yangilanadi.
 */
import { call } from './api';

type Entry = { at: number; data: unknown };
const mem = new Map<string, Entry>();
const LS_KEY = 'mq_cache_v1';
let disk: Record<string, Entry> | null = null;
let saveTimer: any = null;
const MAX_KEYS = 60;

function loadDisk(): Record<string, Entry> {
  if (disk) return disk;
  try {
    const raw = localStorage.getItem(LS_KEY);
    disk = raw ? (JSON.parse(raw) as Record<string, Entry>) : {};
  } catch { disk = {}; }
  return disk as Record<string, Entry>;
}

function saveDisk() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      const d = loadDisk();
      const keys = Object.keys(d);
      if (keys.length > MAX_KEYS) {
        keys.sort((a, b) => (d[a]?.at ?? 0) - (d[b]?.at ?? 0))
          .slice(0, keys.length - MAX_KEYS).forEach((k) => delete d[k]);
      }
      localStorage.setItem(LS_KEY, JSON.stringify(d));
    } catch { /* joy tugasa — keshsiz ham ishlaydi */ }
  }, 350);
}

export function keyOf(action: string, payload: Record<string, unknown> = {}): string {
  const parts = Object.keys(payload).sort()
    .map((k) => `${k}=${String((payload as any)[k] ?? '')}`);
  return `${action}?${parts.join('&')}`;
}

/** Sinxron o'qish — birinchi renderdayoq ma'lumotni ko'rsatish uchun */
export function peek<T>(action: string, payload: Record<string, unknown> = {}, maxAgeMs = 12 * 3600_000): T | null {
  const k = keyOf(action, payload);
  const m = mem.get(k);
  if (m && Date.now() - m.at < maxAgeMs) return m.data as T;
  const d = loadDisk()[k];
  if (d && Date.now() - d.at < maxAgeMs) { mem.set(k, d); return d.data as T; }
  return null;
}

export function put(action: string, payload: Record<string, unknown>, data: unknown) {
  const e: Entry = { at: Date.now(), data };
  mem.set(keyOf(action, payload), e);
  loadDisk()[keyOf(action, payload)] = e;
  saveDisk();
}

export function drop(action: string, payload: Record<string, unknown> = {}) {
  const k = keyOf(action, payload);
  mem.delete(k);
  const d = loadDisk();
  delete d[k];
  saveDisk();
}

/** Kesh bo'lsa — darhol qaytaradi va fonda yangilaydi. Bo'lmasa — kutadi. */
export async function cachedCall<T>(
  action: string,
  payload: Record<string, unknown> = {},
  opts: { maxAgeMs?: number } = {},
): Promise<T> {
  const maxAge = opts.maxAgeMs ?? 10 * 60_000;
  const hit = peek<T>(action, payload, maxAge);
  if (hit != null) {
    void call<T>(action, payload).then((d) => put(action, payload, d)).catch(() => {});
    return hit;
  }
  const fresh = await call<T>(action, payload);
  put(action, payload, fresh);
  return fresh;
}

/** Fonda oldindan yuklash (bo'sh vaqtda) — keyingi ochilish bir zumda bo'ladi */
export function prefetch(action: string, payload: Record<string, unknown> = {}) {
  const run = () => { void call(action, payload).then((d) => put(action, payload, d)).catch(() => {}); };
  const ric = (window as any).requestIdleCallback;
  if (typeof ric === 'function') ric(run, { timeout: 2500 });
  else setTimeout(run, 700);
}
