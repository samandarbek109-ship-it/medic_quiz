import { useMemo, useState } from 'react';
import { useApi, Spinner, ErrorBox, Empty } from '../hooks/useApi';
import { haptic } from '../lib/telegram';

/** YouTube ID ajratish */
function ytId(url?: string | null): string | null {
  const u = String(url ?? '');
  const m = u.match(/(?:youtu\.be\/|v=|embed\/|shorts\/|live\/)([A-Za-z0-9_-]{11})/);
  return m ? m[1] : null;
}

type Row = { id: string; title: string; video_url?: string | null; page_url?: string | null; modules?: { title?: string } | null };

/**
 * YouTube darslari — ilovaning o'z bazasidan (katalog), ya'ni hech qachon
 * "yo'qolib" qolmaydi: 109 darsning videolari shu yerdan ko'rinadi.
 */
export default function YouTube() {
  const { data, loading, error, reload } = useApi<any>('catalog', {}, { cache: 'catalog' });
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<Row | null>(null);

  const rows: Row[] = useMemo(() => {
    const list: Row[] = (data?.lessons ?? []).filter((l: any) => !!ytId(l.video_url));
    const needle = q.trim().toLowerCase();
    const filtered = needle
      ? list.filter((l) => String(l.title ?? '').toLowerCase().includes(needle) || String(l.modules?.title ?? '').toLowerCase().includes(needle))
      : list;
    return filtered.slice().sort((a, b) => {
      const na = Number(String(a.title).match(/^(\d+)/)?.[1] ?? 0);
      const nb = Number(String(b.title).match(/^(\d+)/)?.[1] ?? 0);
      return na - nb;
    });
  }, [data, q]);

  const groups = useMemo(() => {
    const map = new Map<string, Row[]>();
    for (const r of rows) {
      const k = String(r.modules?.title ?? 'Darslar');
      if (!map.has(k)) map.set(k, []);
      map.get(k)!.push(r);
    }
    return [...map.entries()];
  }, [rows]);

  if (loading && !data) return <Spinner />;
  if (error && !data) return <ErrorBox text={error} onRetry={reload} />;

  const yt = open ? ytId(open.video_url) : null;

  return (
    <div className="space-y-3 pb-2">
      <div className="card p-3">
        <p className="text-sm font-semibold">YouTube darslari</p>
        <p className="text-[12.5px] text-tg-hint mt-1">
          {rows.length} ta dars videosi · ilovaning ichida ochiladi (YouTube'ga chiqib ketmaydi)
        </p>
        <input
          className="tg-input w-full mt-3"
          placeholder="Dars raqami yoki nomi…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          inputMode="search"
        />
      </div>

      {yt && open && (
        <div className="card overflow-hidden p-0">
          <div className="relative w-full bg-black" style={{ aspectRatio: '16 / 9' }}>
            <iframe
              key={yt}
              src={`https://www.youtube-nocookie.com/embed/${yt}?playsinline=1&rel=0&modestbranding=1`}
              title={open.title}
              className="absolute inset-0 w-full h-full"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
              allowFullScreen
            />
          </div>
          <div className="p-3 flex items-center gap-2">
            <span className="text-[13px] font-semibold flex-1 min-w-0 truncate">{open.title}</span>
            <button className="chip" onClick={() => { setOpen(null); haptic('light'); }}>Yopish</button>
          </div>
        </div>
      )}

      {rows.length === 0 && <Empty text="Video topilmadi" />}

      {groups.map(([title, list]) => (
        <div key={title} className="space-y-2">
          <p className="sec-t px-1">{title}</p>
          <div className="card p-0 overflow-hidden">
            {list.map((r, i) => (
              <button
                key={r.id}
                className="list-row w-full text-left"
                style={{ minHeight: 56 }}
                onClick={() => { haptic('light'); setOpen(r); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
              >
                <span className="w-9 h-9 rounded-xl grid place-items-center text-[13px] font-bold"
                  style={{ background: 'var(--tg-surface)', color: 'var(--tg-accent)' }}>
                  {String(r.title).match(/^(\d+)/)?.[1] ?? i + 1}
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block text-[14px] font-semibold truncate">{r.title}</span>
                  <span className="block text-[12px] text-tg-hint">video dars · ilova ichida</span>
                </span>
                <span className="text-tg-accent text-[13px]">▶</span>
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
