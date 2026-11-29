import { defineConfig } from 'vite';

export default defineConfig({
  base: '/diablo-survivor/',
  server: { host: '127.0.0.1', port: 5241, strictPort: true },
  preview: { host: '127.0.0.1', port: 5242, strictPort: true },
  build: { outDir: 'dist', assetsInlineLimit: 0 },
});
