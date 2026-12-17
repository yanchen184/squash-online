import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: '/',
  build: {
    target: 'es2022',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        artPreview: resolve(import.meta.dirname, 'art-preview/index.html'),
      },
    },
  },
  server: { port: 4417, strictPort: true },
  test: { include: ['tests/**/*.test.ts'], environment: 'node', testTimeout: 60000 },
});
