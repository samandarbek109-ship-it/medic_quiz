import { useEffect, useState } from 'react';
import { call } from '../lib/api';
import { Spinner } from '../hooks/useApi';
import { haptic } from '../lib/telegram';

/**
 * Reyting — Telegram profil rasmi bilan.
 * Har bir o'quvchi: avatar, ism, test bali, yulduzlar, o'rin.
 */
export default function Leaderboard({ compact = false }: { compact?: boolean }) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  const load = () => {
    setLoading(true);
    call<any>('rating', { limit: compact ? 10 : 50 })
      .then(setData)
      .catch((e) => setErr(e.message))
      .finally(() => setLoading(false));
  };
  useEffect(load, []);

  if (loading && !data) return <Spinner label="Reyting yuklanmoqda…" />;
  if (err) return <p className="text-[13px] text-bad p-3">{err}</p>;

  const top: any[] = data?.top ?? [];
  const me = data?.me;
  const medal = (i: number) => (i === 1 ? '🥇' : i === 2 ? '🥈' : i === 3 ? '🥉' : `${i}`);
  const avatar = (r: any) =>
    r.photo_url ||
    `https://ui-avatars.com/api/?background=2481cc&color=fff&name=${encodeURIComponent(r.name ?? 'U')}`;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between px-1">
        <p className="text-[15px] font-semibold">🏆 Reyting</p>
        <button onClick={() => { haptic('light'); load(); }} className="text-[12px] text-tg-accent">yangilash</button>
      </div>

      {me && (
        <div className="card p-3 flex items-center gap-3 tint-btn">
          <span className="w-6 text-[13px] font-semibold text-tg-accent">{me.rank ?? '—'}</span>
          <img src={avatar(me)} alt="" className="w-10 h-10 rounded-full object-cover" loading="lazy" />
          <div className="flex-1 min-w-0">
            <p className="text-[14px] font-medium truncate">{me.name} <span className="text-tg-hint">(siz)</span></p>
            <p className="text-[11.5px] text-tg-hint">
              {me.test_score} ball · {me.tests} test · {me.stars} ⭐ · {me.lessons} dars
            </p>
          </div>
          <span className="text-[15px] font-semibold text-tg-accent">{me.total}</span>
        </div>
      )}

      {top.length === 0 && (
        <p className="card p-4 text-center text-[13px] text-tg-hint">
          Hozircha natijalar yo'q — birinchi testni yechib reytingni boshlang!
        </p>
      )}

      <div className="list">
        {top.map((r: any) => (
          <div key={r.id} className={`list-row ${r.id === me?.id ? 'tint-btn' : ''}`}>
            <span className="w-6 text-[13px] text-tg-hint text-center">{medal(r.rank)}</span>
            <img src={avatar(r)} alt="" className="w-9 h-9 rounded-full object-cover flex-none" loading="lazy" />
            <span className="flex-1 min-w-0">
              <span className="block text-[14.5px] font-medium truncate">{r.name}</span>
              <span className="block text-[11.5px] text-tg-hint truncate">
                {r.test_score} ball · {r.tests} test · {r.stars} ⭐ · {r.lessons} dars
              </span>
            </span>
            <span className="text-[14px] font-semibold text-tg-accent tabular">{r.total}</span>
          </div>
        ))}
      </div>

      <p className="text-[11px] text-tg-hint text-center">
        Ball = test ballari + yulduzlar×5 + bajarilgan darslar×2
      </p>
    </div>
  );
}
