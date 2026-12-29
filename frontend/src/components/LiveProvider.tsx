// Jonli dars provayderlari — yagona, aniq va katta ikonkalar to'plami.
// Emoji o'rniga SVG: har ekranda bir xil ko'rinadi, mayda va tushunarsiz emas.
import { popup, haptic } from '../lib/telegram';

export type ProviderKey = 'jitsi' | 'meet' | 'zoom' | 'youtube';

export const LIVE_PROVIDERS: {
  k: ProviderKey; label: string; hint: string; cls: string; d: string;
}[] = [
  {
    k: 'jitsi', label: 'Ilova ichida', hint: 'Kalit kerak emas', cls: 'pv-jitsi',
    d: 'M16 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM2 20c0-3 2.7-5 6-5s6 2 6 5M14.5 20c0-2.2 2-3.8 4.3-3.8 2 0 3.7 1.2 3.7 3.2',
  },
  {
    k: 'meet', label: 'Google Meet', hint: 'Havolani qo‘ying', cls: 'pv-meet',
    d: 'M15 10.5V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2v-3.5l5 3.5V7l-5 3.5z',
  },
  {
    k: 'zoom', label: 'Zoom', hint: 'Havola yoki ID', cls: 'pv-zoom',
    d: 'M3.5 7.5A1.5 1.5 0 0 1 5 6h8.5A1.5 1.5 0 0 1 15 7.5v9A1.5 1.5 0 0 1 13.5 18H5a1.5 1.5 0 0 1-1.5-1.5zM15 10.5l5-3.5v10l-5-3.5z',
  },
  {
    k: 'youtube', label: 'YouTube', hint: 'Efir havolasi', cls: 'pv-yt',
    d: 'M22 12s0-3.4-.5-4.9a2.6 2.6 0 0 0-1.8-1.8C18.2 4.8 12 4.8 12 4.8s-6.2 0-7.7.5c-.9.2-1.6 1-1.8 1.8C2 8.6 2 12 2 12s0 3.4.5 4.9c.2.9 1 1.6 1.8 1.8 1.5.5 7.7.5 7.7.5s6.2 0 7.7-.5a2.6 2.6 0 0 0 1.8-1.8C22 15.4 22 12 22 12zM10 15.2V8.8L15.5 12 10 15.2z',
  },
];

export const providerMeta = (k?: string) =>
  LIVE_PROVIDERS.find((p) => p.k === k) ?? LIVE_PROVIDERS[1];

/** katta ikonka (rangli kvadrat ichida) */
export function ProviderIcon({ k, size = 44 }: { k?: string; size?: number }) {
  const m = providerMeta(k);
  return (
    <span className={`pv-badge ${m.cls}`} style={{ width: size, height: size, borderRadius: Math.round(size / 3.2) }}>
      <svg viewBox="0 0 24 24" width={Math.round(size * 0.52)} height={Math.round(size * 0.52)}
        fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
        <path d={m.d} />
      </svg>
    </span>
  );
}

/** probayder tanlash — 2 ustunli katta kartochkalar */
export function ProviderPicker({ value, onChange }: { value: string; onChange: (k: ProviderKey) => void }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      {LIVE_PROVIDERS.map((p) => {
        const on = value === p.k;
        return (
          <button
            key={p.k}
            onClick={() => { onChange(p.k); haptic('light'); }}
            className={`prov-card ${on ? 'on' : ''}`}
            aria-pressed={on}
          >
            <ProviderIcon k={p.k} size={42} />
            <span className="min-w-0 text-left">
              <span className="block text-[13.5px] font-semibold leading-tight">{p.label}</span>
              <span className="block text-[11px] text-tg-hint leading-tight">{p.hint}</span>
            </span>
            {on && <span className="prov-check">✓</span>}
          </button>
        );
      })}
    </div>
  );
}

/** havolani nusxalash */
export async function copyLink(url: string) {
  if (!url) return popup('Havola yo‘q');
  try {
    await navigator.clipboard.writeText(url);
    haptic('medium');
    popup('Havola nusxalandi 📋');
  } catch {
    popup(url);
  }
}
