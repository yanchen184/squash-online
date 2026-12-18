// Picks one character against the AI on autopilot and records which animation states actually play for that character.
// Usage: node scripts/art/comfy/states-play.mjs <id> <opponent> <state,state,...>   (BASE_URL defaults to http://localhost:4417)
// Exits 0 once every listed state was shown un-substituted (shown === requested) for player 0; exits 1 on timeout or page error.
import { chromium } from '@playwright/test';

const [id, opponent, wanted] = process.argv.slice(2);
if (!id || !opponent || !wanted) {
  console.error('usage: node scripts/art/comfy/states-play.mjs <id> <opponent> <state,state,...>');
  process.exit(2);
}
const BASE = process.env.BASE_URL ?? 'http://localhost:4417';
const TIMEOUT_MS = Number(process.env.TIMEOUT_MS ?? 600_000);
const want = new Set(wanted.split(','));
const seen = new Map();

const browser = await chromium.launch();
let ok = false;
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, locale: 'zh-TW' });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`${BASE}/?autopilot&speed=3&opponent=${opponent}`);
  await page.getByRole('button', { name: '對戰 AI' }).click();
  await page.getByTestId(`pick-${id}`).click();
  await page.getByTestId('pick-next').click();
  await page.getByRole('button', { name: /^普通/ }).click();
  const end = Date.now() + TIMEOUT_MS;
  while (Date.now() < end && [...want].some((s) => !seen.has(s))) {
    const art = await page.evaluate(() => window.__wallrallyArt);
    const shown = art?.states?.[0];
    if (art?.characters?.[0] !== undefined && art.characters[0] !== id) throw new Error(`player 0 is ${art.characters[0]}`);
    if (shown && shown === art.requested?.[0] && !seen.has(shown)) {
      seen.set(shown, Date.now());
      console.log(`${new Date().toISOString()}  ${id} shows ${shown}`);
    }
    if (errors.length) throw new Error(`page errors: ${errors.join(' | ')}`);
    await page.waitForTimeout(50);
  }
  const missing = [...want].filter((s) => !seen.has(s));
  console.log(`${id}: seen [${[...seen.keys()].join(', ')}]${missing.length ? `, missing [${missing.join(', ')}]` : ''}`);
  ok = missing.length === 0;
} finally {
  await browser.close();
}
process.exit(ok ? 0 : 1);
