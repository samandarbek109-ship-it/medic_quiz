import { useEffect, useState } from 'react';
import { fmtDateTime } from '../lib/api';
import { useApi, Spinner, Empty, ErrorBox } from '../hooks/useApi';
import { isInTelegram, haptic } from '../lib/telegram';

/** O'quvchining savol-javoblari — dars ostidagi «❓ Savol» tugmasidan yoki
 *  botga yozilgan savollar. Ustoz javob yozgan zahoti bu yerda ko'rinadi. */
export default function StudentQa() {
  const guest = !isInTelegram();
  const { data, loading, error, reload } = useApi<any[]>(guest ? null : 'qa_mine');
  const [, force] = useState(0);

  // javob kelganini bilish uchun 30 daqda yangilash
  useEffect(() => {
    if (guest || !data) return;
    const t = setInterval(() => force((v) => v + 1), 30000);
    return () => clearInterval(t);
  }, [guest, data]);

  if (guest) return <Empty text="Savol-javob bo'limi Telegram orqali ochiladi" />;
  if (loading) return <Spinner />;
  if (error) return <ErrorBox text={error} onRetry={reload} />;
  const list = data ?? [];

  function refresh() {
    haptic('light');
    reload();
  }

  return (
    <div className="space-y-3">
      <div className="card p-3">
        <p className="text-[13px] font-semibold">❓ Savol-javob</p>
        <p className="text-[11.5px] text-tg-hint mt-0.5">
          Dars ostidagi <b>❓ Savol</b> tugmasini bosa — savol yozish boshlanadi. Savolingizni
          botga yozib (yoki guruhda reply qilib) yuboring; ustoz javob yozgan zahoti bu yerda chiqadi.
        </p>
      </div>

      {list.length === 0 && <Empty text="Hali savol yo‘q — dars ostidagi «❓ Savol» tugmasini bosing" />}
      {list.map((t: any) => (
        <div key={t.id} className="card p-3 space-y-2">
          <div className="flex justify-between text-[11px]">
            <span className="text-tg-hint">
              {t.lessons?.order_index ? `${t.lessons.order_index}-dars` : 'dars'}
            </span>
            <span className="text-tg-hint">{fmtDateTime(t.created_at)}</span>
          </div>
          <p className="text-[13px] whitespace-pre-wrap">❓ {t.question}</p>
          {t.status === 'answered' ? (
            <p className="text-[13px] text-ok whitespace-pre-wrap">✔️ {t.answer}</p>
          ) : (
            <p className="text-[11.5px] text-warn">Kutilmoqda — ustoz javob yozayotgan bo‘lsa, bu yerda ko‘rinadi…</p>
          )}
        </div>
      ))}

      <button onClick={refresh}
        className="btn-ghost w-full py-2.5 text-[13px] font-medium">
        ↻ Yangilab ko‘rish
      </button>
    </div>
  );
}
