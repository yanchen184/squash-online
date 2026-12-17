import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: '/',
  build: { target: 'es2022', assetsInlineLimit: 0, chunkSizeWarningLimit: 900 },
  server: { port: 4417, strictPort: true },
  test: { include: ['tests/**/*.test.ts'], environment: 'node', testTimeout: 60000 },
});
