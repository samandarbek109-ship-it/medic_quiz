import { useState } from 'react';
import { call, fmtDate, fmtDateTime, fmtSum } from '../lib/api';
import { useApi, Spinner, Empty, ErrorBox } from '../hooks/useApi';
import { haptic, notifyHaptic, popup } from '../lib/telegram';

const TABS = [
  { id: 'users', label: 'Foydalanuvchi' },
  { id: 'finance', label: 'Moliya' },
  { id: 'stats', label: 'Analitika' },
];

export default function AdminPanel() {
  const [tab, setTab] = useState('users');
  const users = useApi<any[]>('admin_users');
  const payments = useApi<any[]>('admin_payments');
  const stats = useApi<any>('admin_analytics');

  return (
    <div className="space-y-3">
      <div className="flex gap-1">
        {TABS.map((t) => (
          <button key={t.id} onClick={() => { setTab(t.id); haptic(); }}
            className={`flex-1 py-1.5 rounded-lg text-[11px] ${tab === t.id ? 'bg-sky-500 text-white' : 'bg-white/10'}`}>{t.label}</button>
        ))}
      </div>

      {tab === 'users' && (
        users.loading ? <Spinner /> : users.error ? <ErrorBox text={users.error} onRetry={users.reload} /> :
        (users.data ?? []).length === 0 ? <Empty text="Foydalanuvchilar yo'q" /> :
        (users.data ?? []).map((u) => (
          <div key={u.id} className="card p-3 space-y-2">
            <div className="flex items-center gap-2">
              <img src={u.photo_url || `https://ui-avatars.com/api/?name=${encodeURIComponent(u.first_name)}`} className="w-8 h-8 rounded-full" alt="" />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold truncate">{u.first_name} {u.last_name}</p>
                <p className="text-[11px] text-slate-400">@{u.username ?? '—'} · tg {u.telegram_id}</p>
              </div>
              {u.is_blocked && <span className="chip bg-rose-500/20 text-rose-300">blok</span>}
            </div>
            <div className="flex gap-2 text-xs">
              <select value={u.role} onChange={async (e) => {
                try { await call('admin_set_role', { userId: u.id, role: e.target.value }); notifyHaptic('success'); users.reload(); }
                catch (err: any) { popup(err.message); }
              }} className="bg-white/10 rounded-lg px-2 py-1">
                <option value="student">student</option><option value="teacher">teacher</option><option value="admin">admin</option>
              </select>
              <button onClick={async () => {
                try { await call('admin_block', { userId: u.id, blocked: !u.is_blocked }); notifyHaptic('success'); users.reload(); }
                catch (err: any) { popup(err.message); }
              }} className={`px-2 py-1 rounded-lg ${u.is_blocked ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'}`}>
                {u.is_blocked ? 'blokdan chiqarish' : 'bloklash'}
              </button>
              <span className="ml-auto text-slate-500 self-center">obuna: {fmtDate(u.subscription_end)}</span>
            </div>
          </div>
        ))
      )}

      {tab === 'finance' && (
        payments.loading ? <Spinner /> : payments.error ? <ErrorBox text={payments.error} onRetry={payments.reload} /> :
        (payments.data ?? []).length === 0 ? <Empty text="To'lovlar yo'q" /> :
        (payments.data ?? []).map((p) => (
          <div key={p.id} className="card p-3 space-y-2">
            <div className="flex justify-between text-xs">
              <span className="font-semibold">{p.profiles?.first_name} {p.profiles?.last_name}</span>
              <span className={p.status === 'approved' ? 'text-emerald-400' : p.status === 'rejected' ? 'text-rose-400' : 'text-amber-400'}>{p.status}</span>
            </div>
            <p className="text-[11px] text-slate-400">{fmtSum(p.amount_uzs)} · {p.method} · {fmtDateTime(p.created_at)}</p>
            {p.receipt_url && <a href={p.receipt_url} target="_blank" rel="noreferrer" className="text-[11px] text-sky-400">🧾 Chekni ko'rish</a>}
            {p.status === 'pending' && (
              <div className="flex gap-2 text-xs">
                <button onClick={async () => {
                  try { await call('admin_payment_review', { paymentId: p.id, status: 'approved' }); notifyHaptic('success'); payments.reload(); users.reload(); }
                  catch (e: any) { popup(e.message); }
                }} className="flex-1 py-1.5 rounded-lg bg-emerald-500/20 text-emerald-300">Tasdiqlash</button>
                <button onClick={async () => {
                  try { await call('admin_payment_review', { paymentId: p.id, status: 'rejected' }); notifyHaptic('warning'); payments.reload(); }
                  catch (e: any) { popup(e.message); }
                }} className="flex-1 py-1.5 rounded-lg bg-rose-500/20 text-rose-300">Rad etish</button>
              </div>
            )}
          </div>
        ))
      )}

      {tab === 'stats' && (
        stats.loading ? <Spinner /> : stats.error ? <ErrorBox text={stats.error} onRetry={stats.reload} /> :
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            {Object.entries(stats.data?.stats ?? {}).map(([k, v]) => (
              <div key={k} className="card p-3">
                <p className="text-xl font-bold">{String(v)}</p>
                <p className="text-[10px] text-slate-400">{k}</p>
              </div>
            ))}
          </div>
          <div className="card p-3">
            <p className="text-xs text-slate-400 mb-2">Qarzdorlar (obuna tugagan)</p>
            {(stats.data?.debtors ?? []).length === 0 && <p className="text-xs text-slate-500">Yo'q</p>}
            {(stats.data?.debtors ?? []).map((d: any) => (
              <div key={d.id} className="flex justify-between text-xs py-1">
                <span>{d.first_name} {d.last_name}</span>
                <span className="text-rose-400">{fmtDate(d.subscription_end)}</span>
              </div>
            ))}
          </div>
          <div className="card p-3">
            <p className="text-xs text-slate-400 mb-2">Audit jurnali</p>
            {(stats.data?.audit ?? []).map((a: any) => (
              <div key={a.id} className="flex justify-between text-[11px] py-1 border-b border-white/5 last:border-0">
                <span>{a.action} · {a.profiles?.first_name ?? 'system'}</span>
                <span className="text-slate-500">{fmtDateTime(a.created_at)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
