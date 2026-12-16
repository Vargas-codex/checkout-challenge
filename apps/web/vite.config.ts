import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { devApiProxy } from './src/config/dev-proxy';

export default defineConfig({
  plugins: [react()],
  // Same-origin `/api` in local dev, forwarded to the Nest API on :3000 (see dev-proxy.ts).
  server: { proxy: devApiProxy() },
  preview: { proxy: devApiProxy() },
  build: { outDir: 'dist', sourcemap: false },
});
