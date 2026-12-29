import { useEffect, useRef, useState } from 'react';
import { call, fileToBase64, fmtDate, fmtSum } from '../lib/api';
import { useApi, Spinner, Empty, ErrorBox } from '../hooks/useApi';
import { isInTelegram, haptic, notifyHaptic, popup } from '../lib/telegram';

const METHODS = [
  { id: 'click', label: 'Click', note: 'Click ilovasi → to\'lov → chekni yuklang' },
  { id: 'payme', label: 'Payme', note: 'Payme ilovasi orqali o\'tkazing' },
  { id: 'uzum', label: 'Uzum', note: 'Uzum Bank orqali to\'lov' },
  { id: 'manual', label: 'Naqd / bank', note: 'Administratorga naqd topshiring' },
];

export default function StudentFinance() {
  const guest = !isInTelegram();
  const { data, loading, error, reload } = useApi<any>(guest ? null : 'finance');
  const [now, setNow] = useState(Date.now());
  const [method, setMethod] = useState('click');
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);

  if (guest) return <Empty text="Moliya bo'limi Telegram orqali ochiladi" />;
  if (loading) return <Spinner />;
  if (error) return <ErrorBox text={error} onRetry={reload} />;
  if (!data) return <Empty text="Ma'lumot yo'q" />;

  const end = data.subscription_end ? new Date(data.subscription_end).getTime() : 0;
  const diff = Math.max(0, end - now);
  const days = Math.floor(diff / 864e5);
  const hours = Math.floor((diff % 864e5) / 36e5);
  const mins = Math.floor((diff % 36e5) / 6e4);
  const secs = Math.floor((diff % 6e4) / 1000);

  const state = data.is_blocked || diff <= 0
    ? { label: 'Bloklangan', cls: 'bg-rose-500/20 text-rose-300', hint: 'Obuna muddati tugagan. Faqat moliya va admin bilan chat ochiq.' }
    : days >= 7 ? { label: 'Faol', cls: 'bg-emerald-500/20 text-emerald-300', hint: 'Obuna faol — barcha bo\'limlar ochiq.' }
    : days >= 3 ? { label: 'Ogohlantirish', cls: 'bg-amber-500/20 text-amber-300', hint: 'Muddat yaqinlashdi — bot eslatma yubordi.' }
    : { label: 'Kritik', cls: 'bg-rose-500/20 text-rose-300', hint: '1–3 kun qoldi! Tez to\'lov qiling.' };

  async function upload(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    setBusy(true);
    try {
      const b64 = await fileToBase64(f);
      await call('payment_receipt', { amount: data.price_uzs, method, fileBase64: b64, mime: f.type });
      notifyHaptic('success');
      popup('Chek yuborildi — admin tasdiqlashini kuting ✅');
      reload();
    } catch (err: any) { notifyHaptic('error'); popup(err.message); }
    finally { setBusy(false); e.target.value = ''; }
  }

  return (
    <div className="space-y-3">
      <div className="card p-4">
        <div className="flex justify-between items-center mb-2">
          <p className="text-sm font-semibold">Obuna holati</p>
          <span className={`chip ${state.cls}`}>{state.label}</span>
        </div>
        <div className="grid grid-cols-4 gap-2 text-center my-3">
          {[['Kun', days], ['Soat', hours], ['Daqiqa', mins], ['Soniya', secs]].map(([l, v]) => (
            <div key={String(l)} className="bg-white/5 rounded-xl py-2">
              <p className="text-xl font-bold tabular-nums">{String(v).padStart(2, '0')}</p>
              <p className="text-[10px] text-slate-400">{l}</p>
            </div>
          ))}
        </div>
        <p className="text-[11px] text-slate-400">Tugash sanasi: {fmtDate(data.subscription_end)}</p>
        <p className="text-[11px] mt-1 text-slate-300">{state.hint}</p>
      </div>

      <div className="card p-4 space-y-2">
        <p className="text-sm font-semibold">To'lov qilish · {fmtSum(data.price_uzs)}</p>
        <div className="grid grid-cols-2 gap-2">
          {METHODS.map((m) => (
            <button key={m.id} onClick={() => { setMethod(m.id); haptic(); }}
              className={`p-2 rounded-xl text-xs text-left ${method === m.id ? 'bg-sky-500 text-white' : 'bg-white/10'}`}>
              <b>{m.label}</b>
              <span className="block opacity-70 text-[10px] mt-0.5">{m.note}</span>
            </button>
          ))}
        </div>
        <input ref={fileRef} type="file" accept="image/*,.pdf" hidden onChange={upload} />
        <button disabled={busy} onClick={() => fileRef.current?.click()} className="btn-primary w-full py-2.5 text-sm disabled:opacity-50">
          {busy ? 'Yuborilmoqda…' : '🧾 To\'lov chekini yuklash'}
        </button>
      </div>

      <div className="card p-4">
        <p className="text-xs text-slate-400 mb-2">To'lovlar tarixi</p>
        {(data.payments ?? []).length === 0 && <p className="text-xs text-slate-500">To'lovlar yo'q</p>}
        {(data.payments ?? []).map((p: any) => (
          <div key={p.id} className="flex justify-between text-xs py-1.5 border-b border-white/5 last:border-0">
            <div>
              <p>{fmtSum(p.amount_uzs)} · {p.method}</p>
              <p className="text-[10px] text-slate-500">{fmtDate(p.created_at)}</p>
            </div>
            <span className={
              p.status === 'approved' ? 'text-emerald-400' : p.status === 'rejected' ? 'text-rose-400' : 'text-amber-400'
            }>
              {p.status === 'approved' ? 'tasdiqlandi' : p.status === 'rejected' ? 'rad etildi' : 'kutilmoqda'}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
