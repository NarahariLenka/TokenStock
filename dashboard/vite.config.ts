import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig({
  root,
  base: './',
  plugins: [react(), tailwindcss()],
  build: {
    outDir: fileURLToPath(new URL('../dist/dashboard', import.meta.url)),
    emptyOutDir: true,
    sourcemap: false,
    chunkSizeWarningLimit: 400,
  },
  server: {
    // For `npm run dev:dashboard`: proxy API calls to a running `tokenstock dashboard` on 4777.
    proxy: { '/api': { target: 'http://127.0.0.1:4777', changeOrigin: false, headers: { host: '127.0.0.1:4777' } } },
  },
});
