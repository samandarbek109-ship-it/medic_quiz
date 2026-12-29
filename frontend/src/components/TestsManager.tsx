import { useEffect, useRef, useState } from 'react';
import { call } from '../lib/api';
import { Spinner } from '../hooks/useApi';
import { haptic, notifyHaptic, popup, confirmPopup } from '../lib/telegram';

type Q = { body: string; options: string[]; correctIndex: number; points: number };
const emptyQ = (): Q => ({ body: '', options: ['', '', '', ''], correctIndex: 0, points: 1 });

/** O'qituvchi uchun: test yaratish / tahrirlash (savollar va variantlar bilan) */
export default function TestsManager() {
  const [tests, setTests] = useState<any[]>([]);
  const [lessons, setLessons] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const htmlFileRef = useRef<HTMLInputElement>(null);

  function loadHtmlFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    if (f.size > 400 * 1024) { popup('HTML fayl 400KB dan oshmasin'); return; }
    const reader = new FileReader();
    reader.onload = () => {
      setForm((fm: any) => ({
        ...fm,
        kind: 'html',
        html: String(reader.result ?? ''),
        title: fm.title || f.name.replace(/\.html?$/i, ''),
      }));
      haptic('light');
    };
    reader.readAsText(f);
  }

  const [form, setForm] = useState<any>({ id: '', lessonId: '', title: '', kind: 'quiz', html: '', durationMin: 10, maxPlays: 3, questions: [emptyQ()] });

  async function load() {
    setLoading(true);
    try {
      const [t, l] = await Promise.all([call<any[]>('tests_list'), call<any[]>('teacher_lessons')]);
      setTests(t ?? []);
      setLessons(l ?? []);
      setForm((f: any) => ({ ...f, lessonId: f.lessonId || (l?.[0]?.id ?? '') }));
    } catch (e: any) { popup(e.message); }
    finally { setLoading(false); }
  }
  useEffect(() => { load(); }, []);

  function setQ(i: number, patch: Partial<Q>) {
    setForm((f: any) => {
      const qs = [...f.questions];
      qs[i] = { ...qs[i], ...patch };
      return { ...f, questions: qs };
    });
  }

  async function edit(t: any) {
    if (t.kind === 'html') {
      setBusy(true);
      try {
        const full = await call<any>('test_html', { testId: t.id });
        setForm({
          id: t.id, lessonId: t.lesson_id, title: t.title, kind: 'html',
          html: full?.html ?? '', durationMin: Math.round((t.duration_sec ?? 600) / 60),
          maxPlays: t.max_plays ?? 3, questions: [emptyQ()],
        });
        setOpen(true);
        haptic('light');
      } catch (e: any) { popup(e.message); }
      finally { setBusy(false); }
      return;
    }
    const qs: Q[] = (t.questions ?? [])
      .sort((a: any, b: any) => a.order_index - b.order_index)
      .map((q: any) => ({
        body: q.body ?? '',
        options: (Array.isArray(q.options) ? q.options : []).map((o: any) => String(o ?? '')),
        correctIndex: Number(q.correct_index ?? 0),
        points: Number(q.points ?? 1),
      }));
    setForm({
      id: t.id, lessonId: t.lesson_id, title: t.title, kind: 'quiz', html: '',
      durationMin: Math.round((t.duration_sec ?? 600) / 60), maxPlays: t.max_plays ?? 3,
      questions: qs.length ? qs : [emptyQ()],
    });
    setOpen(true);
    haptic('light');
  }

  async function save() {
    if (!form.lessonId) return popup('Dars tanlanmagan (avval dars qo`shing)');
    if (!form.title.trim()) return popup('Test nomini kiriting');

    if (form.kind === 'html') {
      const html = String(form.html ?? '').trim();
      if (html.length < 20) return popup('HTML kodni kiriting yoki .html faylni yuklang');
      setBusy(true);
      try {
        await call('test_save', {
          id: form.id || undefined,
          lessonId: form.lessonId,
          title: form.title.trim(),
          kind: 'html',
          html,
          durationSec: Math.max(60, Number(form.durationMin) * 60 || 600),
          maxPlays: Number(form.maxPlays) || 3,
        });
        notifyHaptic('success');
        popup(form.id ? 'HTML test yangilandi ✅' : 'HTML test qo`shildi ✅');
        setOpen(false);
        setForm({ id: '', lessonId: form.lessonId, title: '', kind: 'quiz', html: '', durationMin: 10, maxPlays: 3, questions: [emptyQ()] });
        await load();
      } catch (e: any) { notifyHaptic('error'); popup(e.message); }
      finally { setBusy(false); }
      return;
    }

    const questions = form.questions
      .map((q: Q) => ({
        body: q.body.trim(),
        options: q.options.map((o) => o.trim()).filter(Boolean),
        correctIndex: q.correctIndex,
        points: Number(q.points) || 1,
      }))
      .filter((q: any) => q.body && q.options.length >= 2);
    if (!questions.length) return popup('Kamida 1 savol va 2 variant kiriting');

    setBusy(true);
    try {
      await call('test_save', {
        id: form.id || undefined,
        lessonId: form.lessonId,
        title: form.title.trim(),
        durationSec: Math.max(60, Number(form.durationMin) * 60 || 600),
        maxPlays: Number(form.maxPlays) || 3,
        questions,
      });
      notifyHaptic('success');
      popup(form.id ? 'Test yangilandi ✅' : 'Test qo`shildi ✅');
      setOpen(false);
      setForm({ id: '', lessonId: form.lessonId, title: '', durationMin: 10, maxPlays: 3, questions: [emptyQ()] });
      await load();
    } catch (e: any) { notifyHaptic('error'); popup(e.message); }
    finally { setBusy(false); }
  }

  function remove(t: any) {
    confirmPopup(`"${t.title}" testini o'chirasizmi?`, async () => {
      try { await call('test_delete', { testId: t.id }); notifyHaptic('success'); await load(); }
      catch (e: any) { popup(e.message); }
    });
  }

  if (loading) return <Spinner label="Testlar yuklanmoqda…" />;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between px-1">
        <p className="text-[15px] font-semibold">📝 Testlar ({tests.length})</p>
        <button onClick={() => { setOpen((v) => !v); setForm((f: any) => ({ ...f, id: '', title: '', kind: 'quiz', html: '', questions: [emptyQ()] })); haptic('light'); }}
          className="btn-primary px-3 py-1.5 text-[13px]">{open ? 'Yopish' : '＋ Yangi test'}</button>
      </div>

      {open && (
        <div className="card p-3 space-y-2">
          <select className="tg-input w-full" value={form.lessonId} onChange={(e) => setForm((f: any) => ({ ...f, lessonId: e.target.value }))}>
            <option value="">— darsni tanlang —</option>
            {lessons.map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}
          </select>
          <input className="tg-input w-full" placeholder="Test nomi" value={form.title}
            onChange={(e) => setForm((f: any) => ({ ...f, title: e.target.value }))} />
          <div className="seg">
            <button className={`seg-i ${form.kind !== 'html' ? 'on' : ''}`}
              onClick={() => setForm((f: any) => ({ ...f, kind: 'quiz' }))}>📝 Savolli test</button>
            <button className={`seg-i ${form.kind === 'html' ? 'on' : ''}`}
              onClick={() => setForm((f: any) => ({ ...f, kind: 'html' }))}>🧩 HTML test</button>
          </div>
          <div className="flex gap-2">
            <label className="flex-1 text-[11.5px] text-tg-hint">Vaqt (daqiqa)
              <input type="number" min={1} className="tg-input w-full mt-0.5" value={form.durationMin}
                onChange={(e) => setForm((f: any) => ({ ...f, durationMin: e.target.value }))} />
            </label>
            <label className="flex-1 text-[11.5px] text-tg-hint">Urinishlar
              <input type="number" min={1} className="tg-input w-full mt-0.5" value={form.maxPlays}
                onChange={(e) => setForm((f: any) => ({ ...f, maxPlays: e.target.value }))} />
            </label>
          </div>

          {form.kind === 'html' && (
            <div className="space-y-2">
              <p className="text-[11.5px] text-tg-hint">
                HTML fayl to‘liq o‘zi ishlaydi (CSS/JS ichida). Natijani ilovaga yuborish uchun sahifadan:
                <code className="block mt-1 bg-tg-surface rounded p-1.5 text-[10.5px] leading-tight">
                  parent.postMessage(&#123;type:'score', score: 8, max: 10&#125;, '*')
                </code>
                Yubormasa — “Yakunlash” bosilganda to‘liq ball yoziladi.
              </p>
              <div className="flex gap-2">
                <button className="btn-ghost flex-1 py-2 text-[13px]"
                  onClick={() => htmlFileRef.current?.click()}>📄 .html faylni yuklash</button>
                <button className="btn-ghost px-3 py-2 text-[13px]"
                  onClick={() => setForm((f: any) => ({ ...f, html: '' }))}>Tozalash</button>
              </div>
              <textarea rows={10} className="tg-input w-full font-mono text-[11px] leading-tight"
                placeholder="<!doctype html> ..."
                value={form.html}
                onChange={(e) => setForm((f: any) => ({ ...f, html: e.target.value }))} />
              <input ref={htmlFileRef} type="file" accept=".html,.htm,text/html" hidden onChange={loadHtmlFile} />
            </div>
          )}

          {form.kind !== 'html' && form.questions.map((q: Q, i: number) => (
            <div key={i} className="rounded-xl bg-tg-surface p-2 space-y-1.5">
              <div className="flex items-center gap-2">
                <span className="text-[12px] font-medium text-tg-hint">Savol {i + 1}</span>
                <span className="flex-1" />
                {form.questions.length > 1 && (
                  <button onClick={() => setForm((f: any) => ({ ...f, questions: f.questions.filter((_: any, j: number) => j !== i) }))}
                    className="text-[12px] text-bad">o'chirish</button>
                )}
              </div>
              <textarea rows={2} className="tg-input w-full text-[14px]" placeholder="Savol matni"
                value={q.body} onChange={(e) => setQ(i, { body: e.target.value })} />
              {q.options.map((o, j) => (
                <div key={j} className="flex items-center gap-2">
                  <button onClick={() => setQ(i, { correctIndex: j })}
                    className={`w-6 h-6 rounded-full text-[11px] flex-none ${q.correctIndex === j ? 'bg-ok text-white' : 'bg-tg-sec text-tg-hint'}`}
                    aria-label="to'g'ri javob">{q.correctIndex === j ? '✓' : String.fromCharCode(65 + j)}</button>
                  <input className="tg-input flex-1 text-[13.5px]" placeholder={`Variant ${String.fromCharCode(65 + j)}`}
                    value={o} onChange={(e) => {
                      const opts = [...q.options]; opts[j] = e.target.value; setQ(i, { options: opts });
                    }} />
                </div>
              ))}
              <div className="flex gap-2">
                <button onClick={() => setQ(i, { options: [...q.options, ''] })} className="text-[12px] text-tg-accent">＋ variant</button>
                {q.options.length > 2 && (
                  <button onClick={() => setQ(i, { options: q.options.slice(0, -1), correctIndex: Math.min(q.correctIndex, q.options.length - 2) })}
                    className="text-[12px] text-tg-hint">− variant</button>
                )}
              </div>
            </div>
          ))}

          {form.kind !== 'html' && (
            <button onClick={() => setForm((f: any) => ({ ...f, questions: [...f.questions, emptyQ()] }))}
              className="btn-ghost w-full py-2 text-[13px]">＋ Savol qo'shish</button>
          )}
          <button onClick={save} disabled={busy} className="btn-primary w-full py-2.5 text-[14px] disabled:opacity-50">
            {busy ? 'Saqlanmoqda…' : form.id ? 'Yangilash' : 'Saqlash'}
          </button>
        </div>
      )}

      <div className="list">
        {tests.length === 0 && <p className="p-4 text-center text-[13px] text-tg-hint">Hozircha test yo'q</p>}
        {tests.map((t) => (
          <div key={t.id} className="list-row">
            <span className="flex-1 min-w-0">
              <span className="block text-[14.5px] font-medium truncate">{t.title}</span>
              <span className="block text-[11.5px] text-tg-hint">
                {t.kind === 'html'
                  ? `🧩 HTML test · ${Math.round((t.duration_sec ?? 600) / 60)} daq`
                  : `${(t.questions ?? []).length} savol · ${Math.round((t.duration_sec ?? 600) / 60)} daq`}
              </span>
            </span>
            <button onClick={() => edit(t)} className="text-[12px] text-tg-accent px-2">tahrir</button>
            <button onClick={() => remove(t)} className="text-[12px] text-bad px-1">✕</button>
          </div>
        ))}
      </div>
    </div>
  );
}
