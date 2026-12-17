// Screenshots the court lines from the default match camera, then stages balls that touch each wall's out line.
// Usage: node e2e/court-lines.mjs   (BASE_URL and OUT_DIR override https://squash.yanchen.app and docs/images/lines; PREFIX names the files)
import { mkdir } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const BASE = process.env.BASE_URL ?? 'https://squash.yanchen.app';
const OUT = process.env.OUT_DIR ?? 'docs/images/lines';
const PREFIX = process.env.PREFIX ?? 'after';

await mkdir(OUT, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'zh-TW' });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto(`${BASE}/`);
await page.getByRole('button', { name: '發球機練習' }).click();
await page.waitForFunction(() => window.__wallrallyArt?.ready === true, null, { timeout: 15000 }).catch(() => {});
await page.waitForTimeout(800);
await page.screenshot({ path: `${OUT}/${PREFIX}-court.png` });
console.log(`${OUT}/${PREFIX}-court.png`);

const staged = await page.evaluate(() => typeof window.__wallrally?.lineTest === 'function');
const results = [];
if (staged) {
  for (const target of ['left', 'right', 'front', 'back']) {
    const call = await page.evaluate((t) => window.__wallrally.lineTest(t), target);
    await page.waitForTimeout(call.waitMs);
    await page.screenshot({ path: `${OUT}/${PREFIX}-${target}.png` });
    const card = await page.locator('#callcard').isVisible() ? await page.locator('#callcard').innerText() : '';
    results.push({ target, expected: call.expected, card: card.replace(/\s+/g, ' ') });
    console.log(`${OUT}/${PREFIX}-${target}.png`);
    await page.waitForTimeout(1800);
  }
}
console.log(JSON.stringify({ staged, results, errors }, null, 2));
await browser.close();
if (errors.length) process.exit(1);
