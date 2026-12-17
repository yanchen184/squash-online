import { defineConfig } from '@playwright/test';

const PORT = 4417;
const LOBBY_PORT = 4319;

export default defineConfig({
  testDir: 'e2e',
  testMatch: '*.spec.ts',
  timeout: 180_000,
  workers: 1,
  reporter: 'list',
  use: { baseURL: `http://127.0.0.1:${PORT}`, trace: 'retain-on-failure' },
  webServer: [
    {
      command: 'node e2e/fake-lobby.mjs',
      url: `http://localhost:${LOBBY_PORT}`,
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
    {
      command: `npm run build && node e2e/dev-worker.mjs ${PORT} http://localhost:${LOBBY_PORT} 8`,
      url: `http://127.0.0.1:${PORT}`,
      reuseExistingServer: !process.env.CI,
      timeout: 240_000,
    },
  ],
});
