import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { call, fmtDate } from '../lib/api';
import { haptic } from '../lib/telegram';

/**
 * Ustoz obunasi (SaaS tarif) kartasi.
 * Tariflar: free (sinov) · start · pro · business
 * To'lov admin tomonidan tasdiqlanadi (bot: /admin → obuna).
 */
const META: Record<string, { name: string; note: string; grad: string }> = {
  free: { name: 'BEPUL', note: 'Sinov rejimi · 7 kun', grad: 'linear-gradient(135deg,#64748b,#475569)' },
  start: { name: 'START', note: '1 guruh · 30 o‘quvchi', grad: 'linear-gradient(135deg,#0ea5e9,#2563eb)' },
  pro: { name: 'PRO', note: '5 guruh · cheksiz test · Meet', grad: 'linear-gradient(135deg,#8b5cf6,#6d28d9)' },
  business: { name: 'BUSINESS', note: 'Cheksiz guruh · ustozlar jamoasi', grad: 'linear-gradient(135deg,#f59e0b,#b45309)' },
};

export default function PlanCard() {
  const nav = useNavigate();
  const [me, setMe] = useState<any>(null);
  useEffect(() => { call('me').then((r: any) => setMe(r?.profile ?? null)).catch(() => {}); }, []);
  if (!me || !['teacher', 'admin'].includes(String(me.role))) return null;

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
