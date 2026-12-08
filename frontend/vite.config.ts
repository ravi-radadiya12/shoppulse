import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    // API_PORT lets a second stack run beside the default one (for example in live e2e runs).
    // [FLOW 4.4] dev proxy: browser calls :5173/api/* (same origin, no CORS), Vite forwards to the Express API on :3001 -> backend/src/server.ts (FLOW 4.5)
    proxy: { '/api': `http://localhost:${process.env.API_PORT ?? '3001'}` },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    css: false,
  },
});
