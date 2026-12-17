import { defineConfig } from '@playwright/test';

const PORT = Number(process.env.E2E_PORT ?? 4417);
const LOBBY_PORT = Number(process.env.E2E_LOBBY_PORT ?? 4319);
/** `BASE_URL=https://wallrally.yanchen.app npx playwright test e2e/touch.spec.ts` runs specs against a deployed site; no local servers start. */
const remote = process.env.BASE_URL;

export default defineConfig({
  testDir: 'e2e',
  testMatch: '*.spec.ts',
  timeout: 180_000,
  workers: 1,
  reporter: 'list',
  use: { baseURL: remote ?? `http://127.0.0.1:${PORT}`, trace: 'retain-on-failure' },
  webServer: remote
    ? undefined
    : [
        {
          command: 'node e2e/fake-lobby.mjs',
          env: { FAKE_LOBBY_PORT: String(LOBBY_PORT) },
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
