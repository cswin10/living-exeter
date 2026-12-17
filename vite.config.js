import { defineConfig } from 'vite';
// base './' so the built dist/ works from any path (private static hosting); data is fetched with relative URLs.
export default defineConfig({
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 900, assetsInlineLimit: 0 },
  server: { host: true, port: 5173, strictPort: true },
});
