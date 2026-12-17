// 用法：node art-src/shoot.mjs <網址根> [輸出資料夾]
// 以 1440×900 視窗截 /art-preview/：2 球員 × 10 狀態、2 球場、逐幀取樣；並記錄首屏時間與傳輸量。
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';

const base = (process.argv[2] ?? 'http://localhost:4417').replace(/\/$/, '');
const out = process.argv[3] ?? 'docs/images/art';
mkdirSync(join(out, 'frames'), { recursive: true });

const PLAYERS = ['kai', 'mira'];
const STATES = ['idle', 'run', 'shuffle', 'swing_fore', 'swing_back', 'lunge', 'dive', 'serve', 'celebrate', 'dejected'];
const FACING_FOR = { run: 'right', shuffle: 'left', dive: 'right', lunge: 'front', celebrate: 'front', dejected: 'front', serve: 'back' };

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));

async function open(query) {
  await page.goto(`${base}/art-preview/?${query}`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__artPreview?.ready === true, null, { timeout: 60_000 });
  await page.waitForTimeout(400);
}

async function firstLoad() {
  const client = await page.context().newCDPSession(page);
  await client.send('Network.enable');
  await client.send('Network.setCacheDisabled', { cacheDisabled: true });
  let bytes = 0;
  client.on('Network.loadingFinished', (e) => (bytes += e.encodedDataLength));
  const started = Date.now();
  await open('player=kai&state=idle&court=club');
  const wallMs = Date.now() - started;
  const firstPaintMs = await page.evaluate(() => window.__artPreview.firstPaintMs);
  await client.send('Network.setCacheDisabled', { cacheDisabled: false });
  return { wallMs, firstPaintMs: Math.round(firstPaintMs), transferredBytes: bytes };
}

const report = { base, firstLoad: await firstLoad(), shots: [] };

for (const court of ['club', 'glass']) {
  await open(`player=kai&state=swing_fore&court=${court}`);
  await page.waitForTimeout(2500);
  const file = join(out, `court-${court}.png`);
  await page.screenshot({ path: file });
  report.shots.push(file);
}

for (const player of PLAYERS) {
  for (const state of STATES) {
    const facing = FACING_FOR[state] ?? 'back';
    await open(`player=${player}&state=${state}&facing=${facing}&court=club&frame=4`);
    const file = join(out, `${player}-${state}.png`);
    await page.screenshot({ path: file });
    report.shots.push(file);
  }
}

for (const player of PLAYERS) {
  for (const state of ['swing_fore', 'run']) {
    for (let frame = 0; frame < 8; frame++) {
      await open(`player=${player}&state=${state}&facing=right&court=glass&frame=${frame}&demo=0`);
      const file = join(out, 'frames', `${player}-${state}-${frame}.png`);
      await page.locator('#frameView').screenshot({ path: file });
      report.shots.push(file);
    }
  }
}

report.errors = errors;
writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify({ firstLoad: report.firstLoad, shots: report.shots.length, errors }, null, 2));
await browser.close();
