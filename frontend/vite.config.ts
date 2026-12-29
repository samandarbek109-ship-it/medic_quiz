import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// BASE_PATH — GitHub Pages kabi sub-path deploylar uchun (masalan /medic_quiz/)
const base = process.env.BASE_PATH || '/';

export default defineConfig({
  base,
  plugins: [react()],
  server: { host: '0.0.0.0', port: 5173, allowedHosts: true },
  preview: { host: '0.0.0.0', port: 5173, allowedHosts: true },
  esbuild: {
    // ishlab chiqarishda keraksiz kod olib tashlanadi — tezroq yuklanadi
    drop: ['console', 'debugger'],
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    target: 'es2019',
    cssCodeSplit: true,
    chunkSizeWarningLimit: 700,
    rollupOptions: {
      output: {
        // MUHIM: fayl nomlari BARQAROR (hash'siz). Aks holda har deploy'da eski
        // index.html o'chirilgan JS'ni so'rab "sahifa yuklanmadi" (oq ekran) beradi.
        // Versiya nazorati service worker'da (stale-while-revalidate).
        entryFileNames: 'assets/app.js',
        chunkFileNames: 'assets/[name].js',
        assetFileNames: 'assets/[name][extname]',
        // vendor alohida chunk: sahifa kodi yangilanganda brauzer keshini saqlaydi
        manualChunks: {
          react: ['react', 'react-dom', 'react-router-dom'],
          supabase: ['@supabase/supabase-js'],
        },
      },
    },
  },
});
