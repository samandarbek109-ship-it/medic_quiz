import { useState } from 'react';
import { useApi } from '../hooks/useApi';
import { haptic, popup } from '../lib/telegram';

/**
 * Reklama / e'lon bannerlari — bosh sahifada.
 * Admin panelda qo'shiladi (Darslar → Reklama).
 */
export default function AdBanner() {
  const { data } = useApi<any[]>('ad_list', {}, { cache: 'ads', pollMs: 120000 });
  const [hidden, setHidden] = useState(false);
  const list = data ?? [];
  if (hidden || !list.length) return null;

  const open = (a: any) => {
    haptic('light');
    if (!a.link_url) return;
    const wa: any = (window as any).Telegram?.WebApp;
    const url = String(a.link_url);
    if (/^https?:\/\/t\.me\//i.test(url) && wa?.openTelegramLink) wa.openTelegramLink(url);
    else if (wa?.openLink) wa.openLink(url);
    else window.open(url, '_blank');
  };

  return (
    <div className="ad-wrap">
      <div className="ad-head">
        <span className="ad-tag">E’lon</span>
        <button className="ad-x" onClick={() => { setHidden(true); haptic('light'); }} aria-label="yashirish">✕</button>
      </div>
      <div className="ad-row">
        {list.map((a: any) => (
          <button key={a.id} className={`ad-card ${a.image_url ? 'has-img' : ''}`} onClick={() => open(a)}>
            {a.image_url
              ? <img src={a.image_url} alt="" className="ad-img" loading="lazy" />
              : <span className="ad-grad" />}
            <span className="ad-body">
              <span className="ad-t">{a.title}</span>
              {a.body && <span className="ad-b">{a.body}</span>}
              {a.link_url && <span className="ad-l">Batafsil ›</span>}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** Admin: reklamani boshqarish */
export function AdsManager() {
  const { data, loading, reload } = useApi<any[]>('ad_all', {}, { pollMs: 30000 });
  const [form, setForm] = useState<any>({ title: '', body: '', imageUrl: '', linkUrl: '', active: true, sort: 0 });
  const [saving, setSaving] = useState(false);
  const list = data ?? [];

  const save = async () => {
    if (!form.title.trim()) { popup('Sarlavha kerak'); return; }
    setSaving(true);
    try {
      const mod = await import('../lib/api');
      await mod.call('ad_save', {
        id: form.id, title: form.title, body: form.body,
        imageUrl: form.imageUrl, linkUrl: form.linkUrl, active: form.active, sort: Number(form.sort ?? 0),
      });
      setForm({ title: '', body: '', imageUrl: '', linkUrl: '', active: true, sort: 0 });
      reload();
      popup('Saqlandi ✅');
    } catch (e: any) {
      popup(e?.message ?? 'Xatolik');
    } finally {
      setSaving(false);
    }
  };

  const del = async (id: string) => {
    try {
      const mod = await import('../lib/api');
      await mod.call('ad_delete', { id });
      reload();
      popup('O‘chirildi');
    } catch (e: any) {
      popup(e?.message ?? 'Xatolik');
    }
  };

  return (
    <div className="space-y-3">
      <div className="card p-3 space-y-2">
        <p className="text-sm font-semibold">Yangi e’lon / reklama</p>
        <input className="tg-input w-full" placeholder="Sarlavha (masalan: Yangi kitob chiqdi)"
          value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
        <textarea className="tg-input w-full" rows={2} placeholder="Qisqa matn (ixtiyoriy)"
          value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} />
        <input className="tg-input w-full" placeholder="Rasm havolasi (https://… ixtiyoriy)"
          value={form.imageUrl} onChange={(e) => setForm({ ...form, imageUrl: e.target.value })} inputMode="url" />
        <input className="tg-input w-full" placeholder="Havola (t.me/… yoki https://…)"
          value={form.linkUrl} onChange={(e) => setForm({ ...form, linkUrl: e.target.value })} inputMode="url" />
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-2 text-[13px] flex-1">
            <input type="checkbox" checked={!!form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} />
            Faol (ilovada ko‘rinadi)
          </label>
          <input className="tg-input w-20 text-center" placeholder="tartib" inputMode="numeric"
            value={form.sort} onChange={(e) => setForm({ ...form, sort: e.target.value })} />
        </div>
        <button className="btn-primary w-full" disabled={saving} onClick={save}>
          {saving ? 'Saqlanmoqda…' : form.id ? 'Yangilash' : 'Joylashtirish'}
        </button>
        {form.id && (
          <button className="btn-ghost w-full" onClick={() => setForm({ title: '', body: '', imageUrl: '', linkUrl: '', active: true, sort: 0 })}>
            Bekor qilish (yangi e’lon)
          </button>
        )}
      </div>

      {loading && !list.length && <p className="text-xs text-tg-hint px-1">Yuklanmoqda…</p>}
      {!list.length && !loading && <p className="text-xs text-tg-hint px-1">Hozircha e’lon yo‘q.</p>}

      {list.map((a: any) => (
        <div key={a.id} className="card p-3 space-y-1">
          <div className="flex items-center gap-2">
            <span className="text-[14px] font-semibold flex-1 min-w-0 truncate">{a.title}</span>
            <span className={`chip ${a.is_active ? 'tint-ok text-ok' : 'tint-bad text-bad'}`}>
              {a.is_active ? 'faol' : 'yashirilgan'}
            </span>
          </div>
          {a.body && <p className="text-[12px] text-tg-hint">{a.body}</p>}
          <div className="flex gap-1.5 pt-1">
            <button className="chip" onClick={() => { haptic('light'); setForm({ ...a, imageUrl: a.image_url ?? '', linkUrl: a.link_url ?? '', active: a.is_active }); }}>
              Tahrirlash
            </button>
            <button className="chip tint-bad text-bad" onClick={() => del(a.id)}>O‘chirish</button>
          </div>
        </div>
      ))}
    </div>
  );
}
