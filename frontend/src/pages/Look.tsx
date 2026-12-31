import { useRef, useState } from 'react';
import { BGS, BG_IMAGES, DENSITIES, THEMES, makePhoto, resetLook, useLook, type BgKey, type Density, type ThemeKey } from '../lib/look';
import { haptic, notifyHaptic, popup } from '../lib/telegram';

/**
 * Ko'rinish: 5 ta uslub · fon (Madina / oq / qora / o'z rasmim) · o'lcham.
 * Hammasi darhol qo'llanadi va shu qurilmada eslab qolinadi.
 */
export default function Look() {
  const [look, set] = useLook();
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const pickTheme = (k: ThemeKey) => { haptic('light'); set({ theme: k }); };
  const pickBg = (k: BgKey) => {
    haptic('light');
    if (k === 'photo') {
      if (look.photo) { set({ bg: 'photo' }); return; }
      fileRef.current?.click();
      return;
    }
    set({ bg: k });
  };

  const onFile = async (f: File | null | undefined) => {
    if (!f) return;
    setBusy(true);
    try {
      const photo = await makePhoto(f);
      set({ photo, bg: 'photo' });
      notifyHaptic('success');
      popup('Fon o‘zgartirildi');
    } catch (e: any) {
      notifyHaptic('error');
      popup(e?.message ?? 'Rasmni o‘qib bo‘lmadi');
    } finally {
      setBusy(false);
    }
  };

  const bgThumb = (k: BgKey) => {
    if (k === 'madina') return { backgroundImage: `url("${import.meta.env.BASE_URL}bg-madina.jpg")` };
    if (k === 'sea' || k === 'waterfall' || k === 'mountain' || k === 'meadow') {
      return { backgroundImage: `url("${BG_IMAGES[k]}")` };
    }
    if (k === 'photo') return look.photo ? { backgroundImage: `url("${look.photo}")` } : {};
    if (k === 'white') return { background: '#ffffff' };
    if (k === 'black') return { background: '#000000' };
    return { background: 'var(--aura-grad)' };
  };

  return (
    <div className="space-y-4 pb-2">
      <div>
        <p className="sec-t" style={{ padding: '0 4px 8px' }}>Uslub</p>
        <div className="look-grid">
          {THEMES.map((t) => {
            const on = look.theme === t.key;
            return (
              <button key={t.key} className={`look-card ${on ? 'on' : ''}`} onClick={() => pickTheme(t.key)}>
                {on && <span className="look-on">✓</span>}
                <span className="look-prev" style={{ background: t.dots[0] }}>
                  <span style={{ display: 'block' }}>
                    <i style={{ background: t.dots[1] }} />
                    <i style={{ background: t.dots[2], opacity: 0.85 }} />
                  </span>
                  <span style={{
                    display: 'block', height: 18, borderRadius: 8, background: t.dots[2],
                    boxShadow: `inset 0 0 0 1.5px ${t.dots[1]}55`,
                  }} />
                </span>
                <span className="look-nm">{t.name}</span>
                <span className="look-hi">{t.hint}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <p className="sec-t" style={{ padding: '0 4px 8px' }}>Fon</p>
        <div className="bg-row">
          {BGS.map((b) => {
            const on = look.bg === b.k || (b.k === 'photo' && look.bg === 'photo');
            return (
              <button key={b.k} className={`bg-opt ${on ? 'on' : ''}`} onClick={() => pickBg(b.k)}>
                <span className="bg-thumb" style={bgThumb(b.k)}>
                  {b.k === 'photo' && !look.photo ? '＋' : ''}
                  {b.k === 'theme' ? '🎨' : ''}
                </span>
                <span className="bg-nm">{b.name}</span>
              </button>
            );
          })}
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          style={{ display: 'none' }}
          onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ''; }}
        />
        {busy && <p className="text-[12px] text-tg-hint px-1 pt-2">Rasm tayyorlanmoqda…</p>}
        <p className="text-[12px] text-tg-hint px-1 pt-2">
          Fon «O‘z rasmim» — galereyadan tanlanadi va shu qurilmada saqlanadi (internet kerak emas).
        </p>
      </div>

      <div>
        <p className="sec-t" style={{ padding: '0 4px 8px' }}>O‘lcham</p>
        <div className="look-seg">
          {DENSITIES.map((d) => (
            <button key={d.k} className={look.density === d.k ? 'on' : ''}
              onClick={() => { haptic('light'); set({ density: d.k as Density }); }}>
              {d.name}
            </button>
          ))}
        </div>
        <p className="text-[12px] text-tg-hint px-1 pt-2">
          Butun ilova (tugmalar, yozuvlar, ramkalar) mutanosib kattalashadi.
        </p>
      </div>

      <div className="card p-3 space-y-2">
        <p className="text-sm font-semibold">Ko‘rinish haqida</p>
        <p className="text-[12.5px] text-tg-hint leading-relaxed">
          5 ta uslub, 5 ta fon va 3 ta o‘lcham — jami 75 xil kombinatsiya. Tanlov darhol
          qo‘llanadi, ilovani qayta ochganda ham saqlanadi. Telegram mavzusi o‘zgarsa ham
          siz tanlagan uslub buzilmaydi.
        </p>
        <button className="btn-ghost w-full" onClick={() => { resetLook(); haptic('light'); popup('Boshlang‘ich ko‘rinishga qaytarildi'); }}>
          Boshlang‘ich ko‘rinishga qaytarish
        </button>
      </div>
    </div>
  );
}
