import { useCallback, useEffect, useState } from 'react';
import { call } from '../lib/api';
import { Spinner } from '../hooks/useApi';
import { haptic } from '../lib/telegram';

/**
 * Musobaqa jadvali — quiz ballari + flehkardlar + yulduzlar.
 * Har bir o'quvchi: avatar, ism, umumiy ball, o'rni. O'zaro musobaqa uchun.
 */
export default function Leaderboard({ compact = false }: { compact?: boolean }) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [tab, setTab] = useState<'points' | 'tests'>('points');

  const load = useCallback(() => {
    setLoading(true); setErr(null);
    call<any>('points_board', { limit: compact ? 10 : 50 })
      .then(setData)
      .catch(() => call<any>('rating', { limit: compact ? 10 : 50 }) // zaxira yo'l
        .then((r) => setData({ top: (r.top ?? []).map((x: any) => ({ ...x, points: x.total ?? 0 })), me: r.me ? { ...r.me, points: r.me.total } : null }))
        .catch((e) => setErr(e.message)))
      .finally(() => setLoading(false));
  }, [compact]);

  useEffect(load, [load]);

  if (loading && !data) return <Spinner label="Reyting yuklanmoqda…" />;
  if (err) return <p className="text-[13px] text-bad p-3">{err}</p>;

  const top: any[] = data?.top ?? [];
  const me = data?.me;
  const medal = (i: number) => (i === 1 ? '🥇' : i === 2 ? '🥈' : i === 3 ? '🥉' : `${i}`);
  const avatar = (r: any) =>
    r.photo_url || `https://ui-avatars.com/api/?background=3d6ff5&color=fff&name=${encodeURIComponent(r.name ?? 'U')}`;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between px-1">
        <p className="text-[15px] font-semibold">🏆 Musobaqa reytingi</p>
        <button onClick={() => { haptic('light'); load(); }} className="text-[12px] text-tg-accent">yangilash</button>
      </div>

      <div className="seg">
        {[
          { k: 'points', n: '⭐ Ballar' },
          { k: 'tests', n: '📝 Testlar' },
        ].map((t) => (
          <button key={t.k} onClick={() => { setTab(t.k as any); haptic('light'); }}
            className={`seg-btn ${tab === t.k ? 'on' : ''}`}>{t.n}</button>
        ))}
      </div>

      {me && (
        <div className="card p-3 flex items-center gap-3 tint-btn">
          <span className="w-7 text-[13px] font-semibold text-tg-accent text-center">{me.rank ?? '—'}</span>
          <img src={avatar(me)} alt="" className="w-10 h-10 rounded-full object-cover" loading="lazy" />
          <div className="flex-1 min-w-0">
            <p className="text-[14px] font-medium truncate">{me.name} <span className="text-tg-hint">(siz)</span></p>
            <p className="text-[11.5px] text-tg-hint truncate">
              {tab === 'points'
                ? `${me.quiz} test · ${me.cards} karta · ${me.stars} ⭐`
                : `${me.tests} urinish · ${me.stars} ⭐`}
            </p>
          </div>
          <span className="text-[16px] font-semibold text-tg-accent tabular">
            {tab === 'points' ? me.points : me.tests}
          </span>
        </div>
      )}

      {top.length === 0 && (
        <p className="card p-4 text-center text-[13px] text-tg-hint">
          Hozircha natijalar yo‘q — darsdagi testni yechib musobaqani boshlang!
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
                {tab === 'points'
                  ? `${r.quiz ?? 0} test · ${r.cards ?? 0} karta · ${r.stars ?? 0} ⭐`
                  : `${r.tests ?? 0} urinish · ${r.stars ?? 0} ⭐`}
              </span>
            </span>
            <span className="text-[14px] font-semibold text-tg-accent tabular">
              {tab === 'points' ? (r.points ?? 0) : (r.tests ?? 0)}
            </span>
          </div>
        ))}
      </div>

      <p className="text-[11px] text-tg-hint text-center">
        Ball = test natijalari + flehkardlar (+2 har karta) + yulduzlar × 5
      </p>
    </div>
  );
}
