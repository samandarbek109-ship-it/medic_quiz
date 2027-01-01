/** Bo'limlar paneli: kam sonli yirik bo'limlar (ikonka + nom) va ichki kichik segmentlar.
 *  Maqsad — ekranda tugmalar ko'payib ketmasin: eng muhim 4 bo'lim, qolgani ichida. */
const P: Record<string, string> = {
  people: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 21a7.5 7.5 0 0 1 15 0',
  book: 'M4 5.5A2.5 2.5 0 0 1 6.5 3H19v16.5H6.5A2.5 2.5 0 0 0 4 22z',
  chart: 'M4 20V10m5 10V4m5 16v-7m5 7V8',
  wallet: 'M3 8.5A2.5 2.5 0 0 1 5.5 6H18a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3H5.5A2.5 2.5 0 0 1 3 16.5zM16 12.5h2',
  video: 'M15 10.5 21 7v10l-6-3.5M3 7.5A1.5 1.5 0 0 1 4.5 6h9A1.5 1.5 0 0 1 15 7.5v9A1.5 1.5 0 0 1 13.5 18h-9A1.5 1.5 0 0 1 3 16.5z',
  check: 'M4 12.5 9 17.5 20 6.5',
  grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  chat: 'M21 12.5a8.5 8.5 0 0 1-12.6 7.4L3 21l1.2-5.1A8.5 8.5 0 1 1 21 12.5z',
  star: 'M12 3.5l2.7 5.5 6 .9-4.35 4.24 1.03 5.99L12 17.3l-5.38 2.83 1.03-5.99L3.3 9.9l6-.9z',
  person: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM5 20.5a7 7 0 0 1 14 0',
  spark: 'M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.6 2.6M15.4 15.4 18 18M18 6l-2.6 2.6M8.6 15.4 6 18',
};

function Ico({ name }: { name: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9}
      strokeLinecap="round" strokeLinejoin="round" className="w-[17px] h-[17px] shrink-0" aria-hidden="true">
      <path d={P[name] ?? P.grid} />
    </svg>
  );
}

export type Section = { id: string; label: string; icon: string };

/** 3-4 ta yirik bo'lim: ikonka + nom, tanlangani aksent rangda */
export function Sections({ items, value, onChange }: {
  items: Section[]; value: string; onChange: (v: string) => void;
}) {
  return (
    <div className="seg-bar">
      {items.map((s) => (
        <button key={s.id} onClick={() => onChange(s.id)} data-active={value === s.id} className="seg-item">
          <Ico name={s.icon} />
          <span>{s.label}</span>
        </button>
      ))}
    </div>
  );
}

/** bitta bo'lim ichidagi 2-3 kichik ko'rinish (masalan Darslar | Testlar) */
export function SubTabs({ items, value, onChange }: {
  items: Section[]; value: string; onChange: (v: string) => void;
}) {
  if (items.length < 2) return null;
  return (
    <div className="subtabs">
      {items.map((s) => (
        <button key={s.id} onClick={() => onChange(s.id)} data-active={value === s.id} className="subtab">
          {s.label}
        </button>
      ))}
    </div>
  );
}
