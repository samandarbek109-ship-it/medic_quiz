import { useCallback, useEffect, useState } from 'react';
import { call } from '../lib/api';

/** tg-api dan ma'lumot olish uchun universal hook */
export function useApi<T = any>(
  action: string | null,
  payload: Record<string, unknown> = {},
  opts: { pollMs?: number } = {},
) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(!!action);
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

export function Spinner({ label = 'Yuklanmoqda…' }: { label?: string }) {
  return (
    <div className="flex items-center gap-2 text-sm text-slate-400 py-6 justify-center">
      <span className="w-4 h-4 rounded-full border-2 border-sky-400 border-t-transparent animate-spin" />
      {label}
    </div>
  );
}

export function Empty({ text }: { text: string }) {
  return <div className="card p-6 text-center text-sm text-slate-400">{text}</div>;
}

export function ErrorBox({ text, onRetry }: { text: string; onRetry?: () => void }) {
  return (
    <div className="card p-4 text-sm">
      <p className="text-rose-400 mb-2">⚠️ {text}</p>
      {onRetry && <button onClick={onRetry} className="btn-primary px-3 py-1.5 text-xs">Qayta urinish</button>}
    </div>
  );
}
