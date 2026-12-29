import { useEffect, useState } from 'react';
import { call, fmtDate, fileToBase64 } from '../lib/api';
import { Spinner, Empty, ErrorBox } from '../hooks/useApi';
import { haptic, notifyHaptic, popup, confirmPopup } from '../lib/telegram';
import YouTubeLessons from './YouTubeLessons';

const EMPTY = {
  id: '', moduleId: '', title: '', description: '', videoUrl: '', pdfUrl: '',
  durationMin: 30, deadlineAt: '', taskKind: '', taskTitle: '', taskDeadline: '',
};

export default function LessonsManager({ onChanged }: { onChanged?: () => void }) {
  const [modules, setModules] = useState<any[]>([]);
  const [lessons, setLessons] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<any>({ ...EMPTY });
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [modOpen, setModOpen] = useState(false);
  const [modTitle, setModTitle] = useState('');
  const [uploading, setUploading] = useState<'video' | 'pdf' | null>(null);

  /* faylni to'g'ridan-to'g'ri yuklash (video / pdf) — 40MB gacha */
  async function upload(kind: 'video' | 'pdf', f?: File | null) {
    if (!f) return;
    if (f.size > 40 * 1024 * 1024) { popup('Fayl 40MB dan oshmasligi kerak'); return; }
    setUploading(kind);
    try {
      const b64 = await fileToBase64(f);
      const res = await call<any>('asset_upload', { fileBase64: b64, mime: f.type || 'application/octet-stream' });
      if (!res?.url) throw new Error('Yuklab bo`lmadi');
      setForm((prev: any) => (kind === 'video' ? { ...prev, videoUrl: res.url } : { ...prev, pdfUrl: res.url }));
      notifyHaptic('success');
      popup(kind === 'video' ? 'Video yuklandi ✅' : 'Material yuklandi ✅');
    } catch (e: any) { notifyHaptic('error'); popup(e.message); }
    finally { setUploading(null); }
  }

  async function load() {
    setLoading(true); setError(null);
    try {
      const [m, l] = await Promise.all([call<any[]>('modules_list'), call<any[]>('teacher_lessons')]);
      setModules(m); setLessons(l);
      if (!form.moduleId && m.length) setForm((f: any) => ({ ...f, moduleId: m[0].id }));
    } catch (e: any) { setError(e.message); }
    finally { setLoading(false); }
  }
  useEffect(() => { load(); }, []);

  async function save() {
    if (!form.title.trim()) return popup('Dars nomini kiriting');
    setBusy(true);
    try {
      await call('lesson_save', {
        id: form.id || undefined,
        moduleId: form.moduleId || undefined,
        title: form.title,
        description: form.description || null,
        videoUrl: form.videoUrl || null,
        pdfUrl: form.pdfUrl || null,
        durationMin: Number(form.durationMin) || 0,
        deadlineAt: form.deadlineAt || null,
        task: form.taskTitle ? { kind: form.taskKind || 'task', title: form.taskTitle, deadlineAt: form.taskDeadline || form.deadlineAt || null } : undefined,
      });
      notifyHaptic('success');
      popup(form.id ? 'Dars yangilandi ✅' : 'Dars qo\'shildi ✅');
      setForm({ ...EMPTY, moduleId: form.moduleId });
      setOpen(false);
      await load();
      onChanged?.();
    } catch (e: any) { notifyHaptic('error'); popup(e.message); }
    finally { setBusy(false); }
  }

  async function saveModule() {
    if (!modTitle.trim()) return popup('Bo`lim nomini kiriting');
    try {
      await call('module_save', { title: modTitle.trim() });
      notifyHaptic('success'); popup('Bo`lim qo`shildi ✅');
      setModTitle(''); setModOpen(false); await load();
    } catch (e: any) { popup(e.message); }
  }

  function removeModule(m: any) {
    confirmPopup(`"${m.title}" bo'limini o'chirasizmi?`, async () => {
      try { await call('module_delete', { moduleId: m.id }); notifyHaptic('success'); popup("O'chirildi"); await load(); }
      catch (e: any) { popup(e.message); }
    });
  }

  function edit(l: any) {
    const task = (l.tasks ?? [])[0];
    setForm({
      id: l.id, moduleId: l.module_id, title: l.title, description: l.description ?? '',
      videoUrl: l.video_url ?? '', pdfUrl: l.pdf_url ?? '', durationMin: l.duration_min ?? 30,
      deadlineAt: l.deadline_at ? l.deadline_at.slice(0, 16) : '',
      taskKind: task?.kind ?? '', taskTitle: task?.title ?? '',
      taskDeadline: task?.deadline_at ? task.deadline_at.slice(0, 16) : '',
    });
    setOpen(true);
  }

  function remove(l: any) {
    confirmPopup(`"${l.title}" darsini o'chirasizmi?`, async () => {
      try {
        await call('lesson_delete', { id: l.id });
        notifyHaptic('success'); popup('O\'chirildi'); load(); onChanged?.();
      } catch (e: any) { popup(e.message); }
    });
  }

  if (loading) return <Spinner />;
  if (error) return <ErrorBox text={error} onRetry={load} />;

  return (
    <div className="space-y-3">
      <div className="card p-3 space-y-2">
        <div className="flex justify-between items-center">
          <p className="text-xs text-tg-hint">Bo'limlar (modullar)</p>
          <button onClick={() => setModOpen(!modOpen)} className="text-[11px] px-2 py-1 rounded bg-tg-surface">
            {modOpen ? 'yopish' : '＋ bo\'lim'}
          </button>
        </div>
        {modOpen && (
          <div className="flex gap-2">
            <input value={modTitle} onChange={(e) => setModTitle(e.target.value)} placeholder="Bo'lim nomi"
              className="flex-1 bg-tg-surface rounded-lg px-2 py-1.5 text-xs" />
            <button onClick={saveModule} className="btn-primary px-3 py-1.5 text-xs">Qo'shish</button>
          </div>
        )}
        <div className="flex flex-wrap gap-1.5">
          {modules.length === 0 && <span className="text-[11px] text-tg-hint">Bo'lim yo'q — avval bo'lim yarating</span>}
          {modules.map((m) => (
            <span key={m.id} className="text-[11px] px-2 py-1 rounded-lg bg-tg-surface flex items-center gap-1">
              {m.title}
              <button onClick={() => removeModule(m)} className="text-bad">✕</button>
            </span>
          ))}
        </div>
      </div>

      <button onClick={() => { setForm({ ...EMPTY, moduleId: form.moduleId }); setOpen(!open); haptic(); }}
        className="btn-primary w-full py-2.5 text-sm">{open ? '✕ Yopish' : '＋ Yangi dars qo\'shish'}</button>

      {open && (
        <div className="card p-3 space-y-2">
          <select value={form.moduleId} onChange={(e) => setForm({ ...form, moduleId: e.target.value })}
            className="w-full bg-tg-surface rounded-lg px-3 py-2 text-sm">
            <option value="">Modul tanlang…</option>
            {modules.map((m) => <option key={m.id} value={m.id}>{m.courses?.title} → {m.title}</option>)}
          </select>
          <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })}
            placeholder="Dars nomi *" className="w-full bg-tg-surface rounded-lg px-3 py-2 text-sm" />
          <textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })}
            placeholder="Qisqa tavsif" rows={2} className="w-full bg-tg-surface rounded-lg px-3 py-2 text-sm" />
          <div className="flex gap-2">
            <input value={form.videoUrl} onChange={(e) => setForm({ ...form, videoUrl: e.target.value })}
              placeholder="Video havolasi yoki ⬆️ yuklang" className="flex-1 bg-tg-surface rounded-lg px-3 py-2 text-xs" />
            <label className="px-2 py-2 rounded-lg tint-btn text-tg-accent text-[12px] whitespace-nowrap">
              {uploading === 'video' ? '⏳' : '⬆️ Video'}
              <input type="file" accept="video/*" hidden onChange={(e) => upload('video', e.target.files?.[0])} />
            </label>
          </div>
          <div className="flex gap-2">
            <input value={form.pdfUrl} onChange={(e) => setForm({ ...form, pdfUrl: e.target.value })}
              placeholder="PDF / material havolasi" className="flex-1 bg-tg-surface rounded-lg px-3 py-2 text-xs" />
            <label className="px-2 py-2 rounded-lg tint-btn text-tg-accent text-[12px] whitespace-nowrap">
              {uploading === 'pdf' ? '⏳' : '⬆️ PDF'}
              <input type="file" accept="application/pdf,image/*,audio/*,.doc,.docx" hidden onChange={(e) => upload('pdf', e.target.files?.[0])} />
            </label>
          </div>
          <div className="flex gap-2">
            <label className="flex-1 text-[11px] text-tg-hint">Davomiylik (daq)
              <input type="number" value={form.durationMin} onChange={(e) => setForm({ ...form, durationMin: e.target.value })}
                className="w-full bg-tg-surface rounded-lg px-2 py-1.5 text-sm mt-1" />
            </label>
            <label className="flex-1 text-[11px] text-tg-hint">Muddat
              <input type="datetime-local" value={form.deadlineAt} onChange={(e) => setForm({ ...form, deadlineAt: e.target.value })}
                className="w-full bg-tg-surface rounded-lg px-2 py-1.5 text-xs mt-1" />
            </label>
          </div>
          <div className="border-t border-tg-line pt-2 space-y-2">
            <p className="text-[11px] text-tg-hint">Vazifa (ixtiyoriy)</p>
            <div className="flex gap-2">
              <select value={form.taskKind} onChange={(e) => setForm({ ...form, taskKind: e.target.value })}
                className="bg-tg-surface rounded-lg px-2 py-1.5 text-xs">
                <option value="">tur</option><option value="task">vazifa</option>
                <option value="test">test</option><option value="recitation">yodlash</option>
              </select>
              <input value={form.taskTitle} onChange={(e) => setForm({ ...form, taskTitle: e.target.value })}
                placeholder="Vazifa nomi" className="flex-1 bg-tg-surface rounded-lg px-2 py-1.5 text-xs" />
            </div>
            <input type="datetime-local" value={form.taskDeadline} onChange={(e) => setForm({ ...form, taskDeadline: e.target.value })}
              className="w-full bg-tg-surface rounded-lg px-2 py-1.5 text-xs" />
          </div>
          <button disabled={busy} onClick={save} className="btn-primary w-full py-2.5 text-sm disabled:opacity-50">
            {busy ? 'Saqlanmoqda…' : form.id ? 'Yangilash' : 'Saqlash'}
          </button>
        </div>
      )}

      {lessons.length === 0 && <Empty text="Darslar yo'q — birinchisini qo'shing" />}
      {lessons.map((l) => (
        <div key={l.id} className="card p-3">
          <div className="flex justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[10px] text-tg-hint">{l.modules?.title} · #{l.order_index}</p>
              <p className="text-sm font-semibold truncate">{l.title}</p>
              <p className="text-[11px] text-tg-hint">
                ⏱ {l.duration_min} daq · 📅 {fmtDate(l.deadline_at)} · {(l.tasks ?? []).length} vazifa
                {l.video_url ? ' · 🎬' : ''}{l.is_published ? '' : ' · yashirin'}
              </p>
            </div>
            <div className="flex flex-col gap-1">
              <button onClick={() => edit(l)} className="px-2 py-1 rounded bg-tg-surface text-[11px]">✏️</button>
              <button onClick={() => remove(l)} className="px-2 py-1 rounded tint-bad text-bad text-[11px]">🗑</button>
            </div>
          </div>
        </div>
      ))}
      <YouTubeLessons staff />
    </div>
  );
}
