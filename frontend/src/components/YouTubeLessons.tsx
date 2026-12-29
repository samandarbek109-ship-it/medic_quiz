import { useEffect, useState } from 'react';
import { call } from '../lib/api';
import { Spinner } from '../hooks/useApi';
import { haptic, notifyHaptic, popup } from '../lib/telegram';

type Video = { id: string; title: string; published: string; views: number; thumb: string; url: string };

/**
 * Ustozning YouTube kanali darslari — ilovaning darslar ro'yxatida.
 * Kanal bir marta sozlanadi (o'qituvchi/admin), keyin barcha o'quvchilarga ko'rinadi.
 * YouTube Data API kaliti kerak emas — kanal RSS oqimi orqali olinadi.
 */
export default function YouTubeLessons({ staff = false }: { staff?: boolean }) {
  const [data, setData] = useState<{ channel: any; videos: Video[] } | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [openAll, setOpenAll] = useState(false);

  async function load() {
    setLoading(true); setErr(null);
    try {
      const r = await call<any>('youtube_get', { limit: 24 });
      setData(r);
      if (r?.channel?.input) setInput(r.channel.input);
    } catch (e: any) { setErr(e.message); }
    finally { setLoading(false); }
  }
  useEffect(() => { load(); }, []);

  async function save() {
    if (!input.trim()) return popup('Kanal havolasi yoki @handle kiriting');
    setBusy(true);
    try {
      await call('youtube_set', { input: input.trim() });
      notifyHaptic('success');
      popup('Kanal ulandi ✅');
      await load();
    } catch (e: any) { notifyHaptic('error'); popup(e.message); }
    finally { setBusy(false); }
  }

  const videos = data?.videos ?? [];
  const shown = openAll ? videos : videos.slice(0, 6);
  const lessonTag = (title: string) => {
    const m = title.match(/Madina\s*(\d+)\s*-?\s*kitob\s*(\d+)\s*-?\s*dars/i);
    return m ? `${m[1]}-kitob · ${m[2]}-dars` : '';
  };
  const when = (d: string) => {
    try { return new Date(d).toLocaleDateString('uz-UZ', { day: '2-digit', month: 'short' }); } catch { return ''; }
  };

  if (loading) return <Spinner />;

  if (!data?.channel && !staff) return null;

  return (
    <div className="card overflow-hidden">
      <div className="flex items-center gap-2 px-3 pt-3 pb-2">
        <span className="text-[15px] font-semibold flex-1">
          ▶️ Ustoz darslari (YouTube)
          {data?.channel?.title && (
            <span className="block text-[11px] font-normal text-tg-hint">{data.channel.title}</span>
          )}
        </span>
        {videos.length > 6 && (
          <button onClick={() => setOpenAll((v) => !v)} className="text-[12px] text-tg-accent">
            {openAll ? 'kamroq' : `hammasi (${videos.length})`}
          </button>
        )}
      </div>

      {!data?.channel && staff && (
        <div className="px-3 pb-3 space-y-2">
          <p className="text-[12px] text-tg-hint">
            Kanal havolasini qo'ying (masalan <code>@kanal_nomi</code> yoki <code>https://youtube.com/@kanal</code>) —
            darslari shu yerda avtomatik chiqadi.
          </p>
          <div className="flex gap-2">
            <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="@kanal yoki havola"
              className="tg-input flex-1 text-[13px]" />
            <button onClick={save} disabled={busy} className="btn-primary px-3 text-[13px] disabled:opacity-50">
              {busy ? '⏳' : 'Ulash'}
            </button>
          </div>
        </div>
      )}

      {err && <p className="px-3 pb-3 text-[12px] text-bad">⚠️ {err}</p>}

      {data?.channel && videos.length === 0 && (
        <p className="px-3 pb-3 text-[12.5px] text-tg-hint">Kanalda hozircha video topilmadi.</p>
      )}

      <div className="grid grid-cols-2 gap-2 px-2 pb-2">
        {shown.map((v) => (
          <a key={v.id} href={v.url} target="_blank" rel="noreferrer"
            onClick={() => haptic('light')}
            className="rounded-xl overflow-hidden bg-tg-surface active:opacity-80">
            <span className="relative block">
              <img src={v.thumb} alt="" loading="lazy" className="w-full aspect-video object-cover" />
              <span className="absolute inset-0 grid place-items-center">
                <span className="w-8 h-8 rounded-full bg-black/55 grid place-items-center text-white text-[13px]">▶</span>
              </span>
            </span>
            <span className="block px-2 py-1.5">
              {lessonTag(v.title) && (
                <span className="inline-block mb-1 px-1.5 py-0.5 rounded bg-tg-btn/15 text-tg-accent text-[10px] font-medium">
                  {lessonTag(v.title)}
                </span>
              )}
              <span className="block text-[12px] leading-tight yt-clamp">{v.title}</span>
              <span className="block text-[10.5px] text-tg-hint mt-0.5">
                {when(v.published)}{v.views ? ` · ${(v.views / 1000).toFixed(0)}k ko'rish` : ''}
              </span>
            </span>
          </a>
        ))}
      </div>

      {data?.channel && staff && (
        <div className="flex gap-2 px-3 pb-3">
          <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="kanalni o'zgartirish (@handle)"
            className="tg-input flex-1 text-[12px]" />
          <button onClick={save} disabled={busy} className="btn-ghost px-3 text-[12px] disabled:opacity-50">
            {busy ? '⏳' : 'Saqlash'}
          </button>
        </div>
      )}
    </div>
  );
}
