// Picks each of the four characters on production, plays the AI until one game ends, and screenshots each character in play.
// Usage: node e2e/prod-characters.mjs   (BASE_URL and OUT_DIR override https://squash.yanchen.app and docs/images/prod-characters)
import { mkdir } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const BASE = process.env.BASE_URL ?? 'https://squash.yanchen.app';
const OUT = process.env.OUT_DIR ?? 'docs/images/prod-characters';
const ROSTER = [
  ['baobo', 'speed', 'dada'],
  ['dada', 'allround', 'jimmy'],
  ['jimmy', 'control', 'xiaobai'],
  ['xiaobai', 'power', 'baobo'],
];
const STYLE = Object.fromEntries(ROSTER.map(([id, style]) => [id, style]));

const log = (msg) => console.log(`${new Date().toISOString()}  ${msg}`);
const probe = (page) => page.evaluate(() => ({ characters: window.__wallrallyArt?.characters, sprites: window.__wallrallyArt?.sprites, players: window.__wallrally?.players(), score: window.__wallrally?.view()?.score }));

async function until(fn, ok, timeoutMs, label) {
  const end = Date.now() + timeoutMs;
  for (;;) {
    const value = await fn();
    if (ok(value)) return value;
    if (Date.now() > end) throw new Error(`timeout: ${label} (last ${JSON.stringify(value)})`);
    await new Promise((r) => setTimeout(r, 250));
  }
}

await mkdir(OUT, { recursive: true });
const browser = await chromium.launch();
const failures = [];
try {
  for (const [id, style, opponent] of ROSTER) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, locale: 'zh-TW' });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    try {
      await page.goto(`${BASE}/?autopilot&speed=3&opponent=${opponent}`);
      await page.getByRole('button', { name: '對戰 AI' }).click();
      await page.getByTestId(`pick-${id}`).click();
      if ((await page.getByTestId(`pick-${id}`).getAttribute('aria-checked')) !== 'true') throw new Error('card not checked');
      await page.getByTestId('pick-next').click();
      await page.getByRole('button', { name: /^普通/ }).click();
      await page.getByTestId('versus').press('Enter');
      const start = await until(() => probe(page), (v) => v.players?.length === 2, 15_000, 'match started');
      if (JSON.stringify(start.characters) !== JSON.stringify([id, opponent])) throw new Error(`characters ${JSON.stringify(start.characters)}`);
      const styles = start.players.map((p) => p.style);
      if (JSON.stringify(styles) !== JSON.stringify([style, STYLE[opponent]])) throw new Error(`styles ${JSON.stringify(styles)}`);
      await until(() => probe(page), (v) => v.players?.[0]?.stamina < v.players?.[0]?.staminaMax, 30_000, 'stamina used');
      await page.waitForTimeout(1500);
      await page.screenshot({ path: `${OUT}/${id}.png` });
      const end = await until(() => probe(page), (v) => (v.score?.games?.[0] ?? 0) + (v.score?.games?.[1] ?? 0) >= 1, 600_000, 'one game finished');
      if (errors.length) throw new Error(`page errors: ${errors.join(' | ')}`);
      log(`${id}: vs ${opponent}, sprites ${JSON.stringify(start.sprites)}, styles ${JSON.stringify(styles)}, stamina max ${start.players.map((p) => p.staminaMax).join('/')}, games ${JSON.stringify(end.score.games)} → ${OUT}/${id}.png`);
    } catch (e) {
      failures.push(`${id}: ${e.message}`);
      log(`${id}: FAIL ${e.message}`);
      await page.screenshot({ path: `${OUT}/${id}-fail.png` }).catch(() => {});
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
}
if (failures.length) {
  console.error(failures.join('\n'));
  process.exit(1);
}
log('PASS');
