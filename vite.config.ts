import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './',
  plugins: [react()],
  server: {
    port: 5173,
    open: false,
    fs: {
      allow: ['..'],
    },
    watch: {
      // CRITICAL: prevent Chokidar from indexing 82,000+ PNGs inside junctions
      // (otherwise Node's event loop freezes and stalls HTTP static requests!).
      ignored: [
        '**/public/assets/img/**',
        '**/public/assets/sprites/**',
        '**/public/assets/portraits_exact/**',
        '**/public/data/maps/**',
        '**/public/data/decoded/**',
        '**/dist/**',
      ],
    },
  },
  build: {
    target: 'es2022',
    outDir: 'dist',
    assetsInlineLimit: 0,
  },
});
