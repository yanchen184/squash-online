// Screenshots the art court: an establishing shot at match start (back-wall stands in view) and play view, phone and desktop.
// Usage: node e2e/court-shots.mjs   (BASE_URL defaults to http://localhost:4417; OUT_DIR to docs/images/court; COURT to club)
import { mkdir } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const BASE = process.env.BASE_URL ?? 'http://localhost:4417';
const OUT = process.env.OUT_DIR ?? 'docs/images/court';
const COURT = process.env.COURT ?? 'club';

async function startMatch(page) {
  await page.goto(`${BASE}/?autopilot&speed=1&court=${COURT}`);
  await page.click('[data-go="pick"]');
  await page.click('[data-testid="pick-next"]');
  await page.click('[data-difficulty="normal"]');
  await page.waitForFunction(() => window.__wallrallyArt?.ready === true, null, { timeout: 30000 });
  await page.getByTestId('versus').press('Enter');
}

const browser = await chromium.launch();
await mkdir(OUT, { recursive: true });
for (const [name, viewport, mobile] of [['phone', { width: 390, height: 844 }, true], ['desktop', { width: 1280, height: 800 }, false]]) {
  const page = await browser.newPage({ viewport, isMobile: mobile, hasTouch: mobile });
  await startMatch(page);
  await page.waitForFunction(() => window.__wallrally.establishing(), null, { timeout: 5000 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT}/${COURT}-${name}-establish.png` });
  await page.waitForFunction(() => !window.__wallrally.establishing(), null, { timeout: 10000 });
  await page.waitForTimeout(4000);
  await page.screenshot({ path: `${OUT}/${COURT}-${name}-play.png` });
  console.log(`${COURT} ${name}: saved`);
  await page.close();
}
await browser.close();
