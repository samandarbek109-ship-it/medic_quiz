/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        tg: {
          bg: 'var(--tg-bg)',
          sec: 'var(--tg-sec)',
          text: 'var(--tg-text)',
          hint: 'var(--tg-hint)',
          link: 'var(--tg-link)',
          accent: 'var(--tg-accent)',
          surface: 'var(--tg-surface)',
          surface2: 'var(--tg-surface-2)',
          line: 'var(--tg-line)',
          chat: 'var(--tg-chat)',
          bubbleIn: 'var(--tg-bubble-in)',
          bubbleOut: 'var(--tg-bubble-out)',
          btn: 'var(--tg-btn)',
          btnText: 'var(--tg-btn-text)',
          /* eski nomlar */
          secondary: 'var(--tg-sec)',
          button: 'var(--tg-btn)',
          buttonText: 'var(--tg-btn-text)',
          hint2: 'var(--tg-hint)',
          ok: 'var(--tg-ok)',
          warn: 'var(--tg-warn)',
          bad: 'var(--tg-bad)',
        },
      },
      borderRadius: {
        tg: '10px',
      },
      transitionDuration: {
        tg: '120ms',
      },
    },
  },
  plugins: [],
};
