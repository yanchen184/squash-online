import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  timeout: 180_000,
  use: { baseURL: 'http://localhost:4417' },
  webServer: { command: 'npx vite build && npx vite preview --port 4417 --strictPort', url: 'http://localhost:4417', reuseExistingServer: true, timeout: 120_000 },
});
