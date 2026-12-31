import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { call, fmtDate } from '../lib/api';
import { PLAN_META } from '../lib/plans';
import { haptic } from '../lib/telegram';

/**
 * Ustoz obunasi (SaaS tarif) kartasi.
 * Tariflar: free (sinov) · start · pro · business
 * To'lov admin tomonidan tasdiqlanadi (bot: /admin → obuna).
 */
const META: Record<string, { name: string; note: string; grad: string }> = {
  free: { name: 'BEPUL', note: 'Sinov rejimi · 7 kun', grad: 'linear-gradient(135deg,#64748b,#475569)' },
  start: { name: PLAN_META.start.name, note: PLAN_META.start.note, grad: PLAN_META.start.grad },
  pro: { name: PLAN_META.pro.name, note: PLAN_META.pro.note, grad: PLAN_META.pro.grad },
  business: { name: PLAN_META.business.name, note: PLAN_META.business.note, grad: PLAN_META.business.grad },
};

export default function PlanCard({ role }: { role?: string }) {
  const nav = useNavigate();
  const [me, setMe] = useState<any>(null);
  useEffect(() => { call('me').then((r: any) => setMe(r?.profile ?? null)).catch(() => {}); }, []);
  if (!me || !['teacher', 'admin'].includes(String(me.role))) return null;
  /* yordamchi (assistant_of) — o'z obunasi yo'q, usta tarifini ko'rmaydi */
  if (me.assistant_of) return null;

  const key = META[String(me.plan ?? 'free')] ? String(me.plan ?? 'free') : 'free';
  const m = META[key];
  const end = me.subscription_end ? new Date(me.subscription_end) : null;
  const daysLeft = end ? Math.ceil((end.getTime() - Date.now()) / 864e5) : null;
  const expired = daysLeft !== null && daysLeft <= 0;

  return (
    <div className="plan-card" style={{ background: m.grad }}>
      <div className="plan-top">
        <span className="plan-badge">{m.name}</span>
        <span className="plan-days">
          {expired ? 'muddat tugagan' : daysLeft === null ? 'muddatsiz' : `${daysLeft} kun qoldi`}
        </span>
      </div>
      <p className="plan-note">{m.note} · <b>tariflar va to‘lov</b> — «Obuna olish» tugmasida</p>
      <div className="plan-bottom">
        <span className="plan-date">
          {end ? `Amal qiladi: ${fmtDate(me.subscription_end)}` : 'Obuna faollashtirilmagan'}
        </span>
        <button className="plan-btn" onClick={() => { haptic('light'); nav('/finance'); }}>
          {expired || key === 'free' ? 'Obuna olish' : 'Yangilash'}
        </button>
      </div>
    </div>
  );
}
