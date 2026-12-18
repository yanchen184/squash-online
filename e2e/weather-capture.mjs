// Screenshots every weather on the glass court and the club court, and reports frame time and particle count.
// Usage: node e2e/weather-capture.mjs   (BASE_URL defaults to http://localhost:5291; OUT_DIR to docs/images/weather)
import { mkdir } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const BASE = process.env.BASE_URL ?? 'http://localhost:5291';
const OUT = process.env.OUT_DIR ?? 'docs/images/weather';
const WEATHERS = ['clear', 'dusk', 'night', 'sakura', 'snow', 'aurora'];

async function shoot(page, court, weather) {
  await page.goto(`${BASE}/?autopilot&speed=1&court=${court}&weather=${weather}`);
  await page.click('[data-go="pick"]');
  await page.click('[data-testid="pick-next"]');
  await page.click('[data-difficulty="normal"]');
  await page.getByTestId('versus').press('Enter');
  await page.waitForFunction(() => window.__wallrallyArt?.ready === true, null, { timeout: 15000 });
  const tag = await page.locator('[data-testid="weather"]').textContent();
  if (weather === 'snow' && court === 'glass') await page.screenshot({ path: `${OUT}/announce.png` });
  await page.waitForTimeout(Number(process.env.WAIT_MS ?? 3500));
  const fps = await page.evaluate(() => new Promise((done) => {
    let n = 0;
    const t0 = performance.now();
    const tick = () => { n += 1; if (performance.now() - t0 < 1000) requestAnimationFrame(tick); else done(n); };
    requestAnimationFrame(tick);
  }));
  const state = await page.evaluate(() => window.__wallrally.weather());
  await page.screenshot({ path: `${OUT}/${court}-${weather}.png` });
  console.log(`${court} ${weather} tag=${tag} fps=${fps} state=${JSON.stringify(state)}`);
}

await mkdir(OUT, { recursive: true });
const browser = await chromium.launch({ args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
for (const court of (process.env.COURTS ?? 'glass,club').split(',')) for (const w of (process.env.WEATHERS ?? WEATHERS.join(',')).split(',')) await shoot(page, court, w);
await browser.close();
