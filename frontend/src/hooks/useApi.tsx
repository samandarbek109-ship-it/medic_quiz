import { useCallback, useEffect, useState } from 'react';
import { call } from '../lib/api';

/** tg-api dan ma'lumot olish uchun universal hook */
export function useApi<T = any>(
  action: string | null,
  payload: Record<string, unknown> = {},
  opts: { pollMs?: number; cache?: string } = {},
) {
  // kesh: sahifa darhol chiziladi, keyin jimgina yangilanadi (qotish yo'q)
  const ck = opts.cache ? `mq_cache:${opts.cache}` : null;
  const [data, setDataState] = useState<T | null>(() => {
    if (!ck || typeof sessionStorage === 'undefined') return null;
    try { const raw = sessionStorage.getItem(ck); return raw ? (JSON.parse(raw) as T) : null; } catch { return null; }
  });
  const setData = useCallback((v: T | null) => {
    setDataState(v);
    if (ck) { try { sessionStorage.setItem(ck, JSON.stringify(v)); } catch { /* ignore */ } }
  }, [ck]);
  const [loading, setLoading] = useState(!!action && !ck);
  const [error, setError] = useState<string | null>(null);
  const key = JSON.stringify(payload);

  const load = useCallback(async () => {
    if (!action) return;
    setLoading(true); setError(null);
    try { setData(await call<T>(action, JSON.parse(key))); }
    catch (e: any) { setError(e?.message ?? 'Xatolik'); }
    finally { setLoading(false); }
  }, [action, key]);

  // jonli yangilanish: loading ko'rsatkichisiz (panel real vaqtda yangilanadi)
  const pollMs = opts.pollMs ?? 0;
  const quiet = useCallback(async () => {
    if (!action) return;
    if (typeof document !== 'undefined' && document.hidden) return; // fon rejimida so'rov yubormaymiz
    try { setData(await call<T>(action, JSON.parse(key))); } catch { /* tarmoq xatosi — keyingi urinish */ }
  }, [action, key]);
  useEffect(() => {
    if (!pollMs) return; // 0 bo'lsa interval ochilmaydi (cheksiz so'rov bo'lmasin)
    const t = setInterval(quiet, pollMs);
    return () => clearInterval(t);
  }, [quiet, pollMs]);

  useEffect(() => { load(); }, [load]);
  return { data, loading, error, reload: load, setData };
}

export function Spinner({ label = '' }: { label?: string }) {
  return (
    <div className="flex items-center gap-2 text-[13px] text-tg-hint py-5 justify-center">
      <span className="w-4 h-4 rounded-full border-2 border-tg-accent border-t-transparent animate-spin" />
      {label}
    </div>
  );
}

export function Empty({ text }: { text: string }) {
  return <div className="card p-6 text-center text-[13px] text-tg-hint">{text}</div>;
}

export function ErrorBox({ text, onRetry }: { text: string; onRetry?: () => void }) {
  return (
    <div className="card p-4 text-[13px]">
      <p className="text-bad mb-2">⚠️ {text}</p>
      {onRetry && <button onClick={onRetry} className="btn-primary px-3 py-1.5 text-[13px]">Qayta urinish</button>}
    </div>
  );
}

/** ro'yxat skeleti — tez yuklanish hissi (Telegram uslubi) */
export function SkeletonList({ rows = 3, h = 56 }: { rows?: number; h?: number }) {
  return (
    <div className="card overflow-hidden">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-center gap-3 px-3" style={{ height: h }}>
          <div className="skeleton w-9 h-9 rounded-full" />
          <div className="flex-1 space-y-2">
            <div className="skeleton h-3 w-2/5" />
            <div className="skeleton h-2.5 w-3/5" />
          </div>
        </div>
      ))}
    </div>
  );
}
