import { useEffect, useRef, useState } from 'react';
import { call, fileToBase64, fmtDate, fmtSum } from '../lib/api';
import { useApi, Spinner, Empty, ErrorBox } from '../hooks/useApi';
import { isInTelegram, haptic, notifyHaptic, popup } from '../lib/telegram';
import { plansFrom } from '../lib/plans';

const METHODS = [
  { id: 'click', label: 'Click', icon: '💳', note: 'Click → to‘lov → chek rasm' },
  { id: 'payme', label: 'Payme', icon: '🟦', note: 'Payme ilovasi orqali' },
  { id: 'uzum', label: 'Uzum', icon: '🟪', note: 'Uzum Bank orqali' },
  { id: 'manual', label: 'Naqd', icon: '💵', note: 'Administratorga topshiring' },
];

export default function StudentFinance() {
  const guest = !isInTelegram();
  const { data, loading, error, reload } = useApi<any>(guest ? null : 'finance');
  /* tariflar narxi serverdan (admin panelda o'zgartiriladi) */
  const planInfo = useApi<any>(guest ? null : 'plans_get');
  const [now, setNow] = useState(Date.now());
  const [method, setMethod] = useState('click');
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);

  if (guest) return <Empty text="Moliya bo'limi Telegram orqali ochiladi" />;
  if (loading) return <Spinner />;
  if (error) return <ErrorBox text={error} onRetry={reload} />;
  if (!data) return <Empty text="Ma'lumot yo'q" />;
  const plans = plansFrom(planInfo.data?.plans);

  const end = data.subscription_end ? new Date(data.subscription_end).getTime() : 0;
  const diff = Math.max(0, end - now);
  const days = Math.floor(diff / 864e5);
  const hours = Math.floor((diff % 864e5) / 36e5);
  const mins = Math.floor((diff % 36e5) / 6e4);
  const secs = Math.floor((diff % 6e4) / 1000);

  const state = data.is_blocked || diff <= 0
    ? { label: 'Bloklangan', cls: 'tint-bad text-bad', hint: 'Obuna muddati tugagan. Faqat moliya va admin bilan chat ochiq.' }
    : days >= 7 ? { label: 'Faol', cls: 'tint-ok text-ok', hint: 'Obuna faol — barcha bo\'limlar ochiq.' }
    : days >= 3 ? { label: 'Ogohlantirish', cls: 'tint-warn text-warn', hint: 'Muddat yaqinlashdi — bot eslatma yubordi.' }
    : { label: 'Kritik', cls: 'tint-bad text-bad', hint: '1–3 kun qoldi! Tez to\'lov qiling.' };

  async function upload(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    setBusy(true);
    try {
      const b64 = await fileToBase64(f);
      await call('payment_receipt', {
        amount: data.price_uzs, method, fileBase64: b64, mime: f.type,
        periodDays: data.period_days ?? 30,
      });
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
            <div key={String(l)} className="bg-tg-surface rounded-xl py-2">
              <p className="text-xl font-bold tabular-nums">{String(v).padStart(2, '0')}</p>
              <p className="text-[10px] text-tg-hint">{l}</p>
            </div>
          ))}
        </div>
        <p className="text-[11px] text-tg-hint">Tugash sanasi: {fmtDate(data.subscription_end)}</p>
        <p className="text-[11px] mt-1 text-tg-text">{state.hint}</p>
      </div>

      <div className="space-y-2">
        <p className="sec-t px-1">Tariflar</p>
        <div className="space-y-2">
          {plans.map((p) => (
            <div key={p.key} className="tarif-card" style={{ background: p.grad }}>
              <div className="tarif-top">
                <span className="tarif-nm">{p.name}</span>
                <span className="tarif-pr">{fmtSum(p.price)}<i>/{p.days} kun</i></span>
              </div>
              <p className="tarif-note">{p.note}</p>
              <ul className="tarif-list">
                {p.features.map((f) => <li key={f}>✓ {f}</li>)}
              </ul>
            </div>
          ))}
        </div>
        <p className="text-[12px] text-tg-hint px-1">
          Tarifni tanlab, pastdan to‘lov qiling — chek yuborilgach administrator 5 daqiqa ichida
          obunani faollashtiradi va tarifni tasdiqlaydi.
        </p>
      </div>

      <div className="card p-4 space-y-2">
        <p className="text-sm font-semibold">
          To'lov qilish · {fmtSum(data.price_uzs)}
          <span className="text-[11px] font-normal text-tg-hint ml-1">· {data.period_days ?? 30} kunlik obuna</span>
        </p>
        <div className="grid grid-cols-2 gap-2">
          {METHODS.map((m) => (
            <button key={m.id} onClick={() => { setMethod(m.id); haptic(); }}
              className={`p-3 rounded-2xl text-left flex items-center gap-2.5 ${
                method === m.id ? 'bg-tg-btn text-tg-btnText' : 'bg-tg-surface'
              }`}>
              <span className="w-9 h-9 rounded-xl grid place-items-center text-[17px] bg-black/10 shrink-0">{m.icon}</span>
              <span className="min-w-0">
                <b className="text-[13px]">{m.label}</b>
                <span className="block opacity-70 text-[10.5px] leading-tight">{m.note}</span>
              </span>
            </button>
          ))}
        </div>
        {data.card && (
          <div className="flex items-center gap-3 p-2.5 rounded-2xl bg-tg-surface">
            <img src={data.card} alt="to'lov karta" className="w-24 h-16 rounded-lg object-cover bg-black/5" />
            <span className="text-[11.5px] text-tg-hint">To'lov uchun kartani ko'rib chiqing</span>
          </div>
        )}
        <input ref={fileRef} type="file" accept="image/*,.pdf" hidden onChange={upload} />
        <button disabled={busy} onClick={() => fileRef.current?.click()} className="btn-primary w-full py-2.5 text-sm disabled:opacity-50">
          {busy ? 'Yuborilmoqda…' : '🧾 To\'lov chekini yuklash'}
        </button>
      </div>

      <div className="card p-4">
        <p className="text-xs text-tg-hint mb-2">To'lovlar tarixi</p>
        {(data.payments ?? []).length === 0 && <p className="text-xs text-tg-hint">To'lovlar yo'q</p>}
        {(data.payments ?? []).map((p: any) => (
          <div key={p.id} className="flex justify-between text-xs py-1.5 border-b border-tg-line last:border-0">
            <div>
              <p>{fmtSum(p.amount_uzs)} · {p.method}</p>
              <p className="text-[10px] text-tg-hint">{fmtDate(p.created_at)}</p>
            </div>
            <span className={
              p.status === 'approved' ? 'text-ok' : p.status === 'rejected' ? 'text-bad' : 'text-warn'
            }>
              {p.status === 'approved' ? 'tasdiqlandi' : p.status === 'rejected' ? 'rad etildi' : 'kutilmoqda'}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
