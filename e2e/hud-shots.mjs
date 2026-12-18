// Phone screenshots of the top HUD at match start (weather tag showing) and in practice, at three phone sizes.
// Usage: BASE_URL=https://wallrally.yanchen.app OUT_DIR=<dir> LABEL=before node e2e/hud-shots.mjs
import { mkdir } from 'node:fs/promises';
import { chromium, devices } from '@playwright/test';

const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:4417';
const OUT = process.env.OUT_DIR ?? 'docs/images/hud';
const LABEL = process.env.LABEL ?? 'shot';
const SIZES = [[390, 844], [360, 740], [430, 932]];
const { defaultBrowserType: _b, viewport: _v, ...phone } = devices['iPhone 13'];

await mkdir(OUT, { recursive: true });
const browser = await chromium.launch();
try {
  for (const [width, height] of SIZES) {
    const ctx = await browser.newContext({ ...phone, viewport: { width, height } });
    const page = await ctx.newPage();
    await page.goto(`${BASE}/?weather=aurora`);
    await page.getByRole('button', { name: '對戰 AI' }).tap();
    await page.getByTestId('pick-next').tap();
    await page.getByRole('button', { name: /^普通/ }).tap();
    await page.getByTestId('versus').tap();
    await page.getByTestId('weather').waitFor({ state: 'visible' });
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${OUT}/${LABEL}-match-${width}x${height}.png` });
    await page.goto(`${BASE}/?weather=clear`);
    await page.getByRole('button', { name: '發球機練習' }).tap();
    await page.getByTestId('weather').waitFor({ state: 'visible' });
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${OUT}/${LABEL}-practice-${width}x${height}.png` });
    await ctx.close();
    console.log(`${LABEL} ${width}x${height} done`);
  }
} finally {
  await browser.close();
}
