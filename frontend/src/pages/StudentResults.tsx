import { useState } from 'react';
import { fmtDate , avatarUrl } from '../lib/api';
import { useApi, Spinner, Empty, ErrorBox } from '../hooks/useApi';
import { isInTelegram, haptic } from '../lib/telegram';
import Leaderboard from '../components/Leaderboard';

const CATS = [
  { key: 'total', label: 'Umumiy' },
  { key: 'tests', label: 'Testlar' },
  { key: 'recitation', label: 'Yodlash' },
  { key: 'attendance', label: 'Davomat' },
];

export default function StudentResults() {
  const guest = !isInTelegram();
  const { data, loading, error, reload } = useApi<any>(guest ? null : 'results');
  const [cat, setCat] = useState('total');

  if (guest) return <Empty text="Natijalar Telegram orqali ochiladi" />;
  if (loading) return <Spinner />;
  if (error) return <ErrorBox text={error} onRetry={reload} />;
  if (!data) return <Empty text="Ma'lumot yo'q" />;

  const board = data.leaderboard?.[cat] ?? { top: [], my_score: 0, my_rank: null };
  // ro'yxat haqiqiy o'rin bo'yicha — men birinchi bo'lib chiqmayman
  const rows = [...(board.top ?? [])].sort((a: any, b: any) => (Number(b.score) || 0) - (Number(a.score) || 0));
  const pct = data.total ? Math.round((data.completed / data.total) * 100) : 0;

  const myRank = board.my_rank;
  const myScore = Math.round(board.my_score ?? 0);
  const total = board.top?.length ? Math.max(board.top.length, myRank ?? 0) : 0;

  return (
    <div className="space-y-3">
      {/* haqiqiy o'rin: nechanchi o'rindaligi darhol ko'rinadi */}
      <div className={`rank-hero ${myRank && myRank <= 3 ? 'top3' : ''}`}>
        <div className="rank-ava">
          <img src={avatarUrl(data.name, data.photo_url)} alt="" />
          <span className="rank-ava-med">{myRank === 1 ? '🥇' : myRank === 2 ? '🥈' : myRank === 3 ? '🥉' : '🎯'}</span>
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-[11.5px] text-white/80">Reytingdagi o‘rningiz</p>
          <p className="text-[26px] font-bold leading-tight text-white">
            {myRank ? `${myRank}-o‘rin` : 'hali yo‘q'}
          </p>
          <p className="text-[11.5px] text-white/80">
            {myScore} ball{total ? ` · jami ${total} o‘quvchi` : ''}
          </p>
        </div>
      </div>

      <Leaderboard compact />

      <div className="card p-4">
        <div className="flex justify-between text-sm mb-2">
          <span className="font-semibold">Bajarilgan darslar</span>
          <span className="text-tg-accent">{data.completed}/{data.total}</span>
        </div>
        <div className="h-2 bg-tg-surface rounded-full overflow-hidden">
          <div className="h-full bg-ok" style={{ width: `${pct}%` }} />
        </div>
        <div className="flex justify-between text-[11px] text-tg-hint mt-2">
          <span>{pct}% bajarildi</span>
          <span className="text-bad">Jarima: −{data.penalty_points} ball</span>
        </div>
      </div>

      <div className="subtabs">
        {CATS.map((c) => (
          <button key={c.key} data-active={cat === c.key}
            onClick={() => { setCat(c.key); haptic(); }} className="subtab">
            {c.label}
          </button>
        ))}
      </div>

      <div className="card p-4">
        <p className="text-xs text-tg-hint mb-2">Top-10 reyting</p>
        {board.top.length === 0 && <p className="text-xs text-tg-hint py-3 text-center">Hozircha natijalar yo'q — birinchi bo'ling!</p>}
        <div className="space-y-1">
          {rows.map((r: any, i: number) => (
            <div key={r.student_id} className={`rank-row flex items-center gap-2.5 py-2 px-2.5 rounded-2xl ${board.my_rank === i + 1 ? 'me tint-btn' : ''}`}>
              <span className={`w-6 h-6 grid place-items-center rounded-full text-[11px] font-bold flex-none ${
                i === 0 ? 'bg-[#f4a13a]/20 text-[#c9821f]' : i === 1 ? 'bg-[#8fa3bf]/25 text-[#5a6b88]' : i === 2 ? 'bg-[#c98a4b]/20 text-[#a3672c]' : 'text-tg-hint'
              }`}>{i + 1}</span>
              <img src={avatarUrl(r.profiles?.first_name, r.profiles?.photo_url)} alt="" className="w-8 h-8 rounded-full object-cover flex-none" />
              <span className="flex-1 text-sm truncate">{r.profiles?.first_name} {r.profiles?.last_name}</span>
              <span className="text-xs text-tg-accent font-semibold">{Math.round(r.score)}</span>
            </div>
          ))}
        </div>

        <div className="mt-3 pt-3 border-t border-tg-line flex justify-between text-sm">
          <span className="text-tg-hint">Sizning o'rningiz</span>
          <span>{board.my_rank ? `#${board.my_rank} · ${Math.round(board.my_score)} ball` : 'hali natija yo\'q'}</span>
        </div>
      </div>

      <div className="card p-4">
        <p className="text-xs text-tg-hint mb-2">Jarimalar tarixi</p>
        {(data.penalties ?? []).length === 0 && <p className="text-xs text-tg-hint">Jarimalar yo'q 👍</p>}
        {(data.penalties ?? []).map((p: any) => (
          <div key={p.id} className="flex justify-between text-xs py-1.5 border-b border-tg-line last:border-0">
            <div>
              <p className={p.waived ? 'line-through text-tg-hint' : ''}>{p.reason}</p>
              <p className="text-[10px] text-tg-hint">{fmtDate(p.created_at)} · {p.kind}</p>
            </div>
            <span className={p.waived ? 'text-tg-hint' : 'text-bad'}>−{p.points}</span>
          </div>
        ))}
      </div>

      <div className="card p-4">
        <p className="text-xs text-tg-hint mb-2">Yodlash topshiriqlari</p>
        {(data.recitations ?? []).length === 0 && <p className="text-xs text-tg-hint">Hali video yuborilmagan</p>}
        {(data.recitations ?? []).map((r: any) => (
          <div key={r.id} className="flex justify-between text-xs py-1.5">
            <span>{fmtDate(r.created_at)} · {r.duration_sec}s</span>
            <span className={
              r.status === 'approved' ? 'text-ok' : r.status === 'rejected' ? 'text-bad' : 'text-warn'
            }>
              {r.status === 'approved' ? `${r.score ?? 0} ball ${'★'.repeat(r.stars ?? 0)}` : r.status === 'rejected' ? 'rad etildi' : 'tekshirilmoqda'}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
