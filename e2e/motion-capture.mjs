// Screenshots each shot and footwork move from an autopilot match, then records a gameplay video.
// Usage: node e2e/motion-capture.mjs   (BASE_URL defaults to http://localhost:5291; OUT_DIR to docs/images/motion;
// VIDEO to docs/gameplay-motion.mp4; SHOTS_MS and VIDEO_MS set how long each pass runs; COURT picks club or glass)
import { mkdir, readdir, rm } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { chromium } from '@playwright/test';

const BASE = process.env.BASE_URL ?? 'http://localhost:5291';
const OUT = process.env.OUT_DIR ?? 'docs/images/motion';
const VIDEO = process.env.VIDEO ?? 'docs/gameplay-motion.mp4';
const SHOTS_MS = Number(process.env.SHOTS_MS ?? 150000);
const VIDEO_MS = Number(process.env.VIDEO_MS ?? 50000);
const COURT = process.env.COURT ?? 'club';
const VIEW = { width: 1280, height: 720 };

/** Name of the moment a feed item shows, or null when it is not one we capture. */
function momentOf(f) {
  if (f.type === 'hit') {
    if (f.reach === 'lunge') return 'lunge';
    if (f.reach === 'dive') return 'dive';
    if (f.overhead) return 'overhead';
    if (f.volley) return 'volley';
    if (f.variant) return 'variant';
    return f.quality === 'loose' ? `${f.key}-loose` : f.key;
  }
  if (f.type === 'wall' && f.wall !== 'front' && f.wall !== 'back' && f.y <= 0.14) return 'nick';
  if (f.type === 'out') return 'out';
  if (f.type === 'tin') return 'tin';
  if (f.stamina < 50) return 'tired';
  return null;
}

const WANT = ['drive', 'kill', 'drop', 'lob', 'boast', 'rboast', 'volley', 'overhead', 'variant', 'kill-loose', 'drive-loose', 'lunge', 'dive', 'nick', 'out', 'tin', 'tired', 'timing'];
/** Wall-clock delay after the event before the shot is taken, so the follow-through and effect are on screen. */
const DELAY = { dive: 260, lunge: 160, out: 120, tin: 80, nick: 60 };

async function startMatch(page, speed) {
  await page.goto(`${BASE}/?autopilot&speed=${speed}&court=${COURT}`);
  await page.click('[data-go="pick"]');
  await page.click('[data-testid="pick-next"]');
  await page.click('[data-difficulty="normal"]');
  await page.getByTestId('versus').press('Enter');
  await page.waitForFunction(() => window.__wallrallyArt?.ready === true, null, { timeout: 15000 }).catch(() => {});
}

async function screenshots(browser) {
  await mkdir(OUT, { recursive: true });
  const page = await browser.newPage({ viewport: VIEW, locale: 'zh-TW' });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await startMatch(page, 0.5);
  const done = new Set();
  const seen = new Set();
  const until = Date.now() + SHOTS_MS;
  while (Date.now() < until && done.size < WANT.length) {
    if (!done.has('timing') && await page.isVisible('#timing')) {
      await page.waitForTimeout(180);
      await page.screenshot({ path: `${OUT}/${COURT}-timing.png` });
      done.add('timing');
      console.log(`${OUT}/${COURT}-timing.png`);
    }
    const feed = await page.evaluate(() => window.__wallrally.feed());
    for (const f of feed) {
      const id = `${f.t}|${f.type}|${f.wall ?? ''}`;
      if (seen.has(id)) continue;
      seen.add(id);
      const name = momentOf(f);
      if (!name || done.has(name) || !WANT.includes(name)) continue;
      await page.waitForTimeout(DELAY[name] ?? 90);
      await page.screenshot({ path: `${OUT}/${COURT}-${name}.png` });
      done.add(name);
      console.log(`${OUT}/${COURT}-${name}.png`);
      break;
    }
    await page.waitForTimeout(25);
  }
  await page.close();
  return { captured: [...done], missing: WANT.filter((w) => !done.has(w)), errors };
}

async function video(browser) {
  const dir = 'test-results/motion-video';
  await rm(dir, { recursive: true, force: true });
  const ctx = await browser.newContext({ viewport: VIEW, locale: 'zh-TW', recordVideo: { dir, size: VIEW } });
  const page = await ctx.newPage();
  await startMatch(page, 1);
  const seen = new Map();
  const until = Date.now() + VIDEO_MS;
  while (Date.now() < until) {
    await page.waitForTimeout(400);
    for (const f of await page.evaluate(() => window.__wallrally.feed())) {
      const name = momentOf(f);
      if (name) seen.set(`${f.t}|${f.type}`, name.replace('-loose', ''));
    }
  }
  await ctx.close();
  const [webm] = await readdir(dir);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', `${dir}/${webm}`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '28', '-movflags', '+faststart', VIDEO]);
  const counts = {};
  for (const n of seen.values()) counts[n] = (counts[n] ?? 0) + 1;
  return { video: VIDEO, counts };
}

const browser = await chromium.launch({ args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'] });
const shots = SHOTS_MS > 0 ? await screenshots(browser) : null;
const clip = VIDEO_MS > 0 ? await video(browser) : null;
await browser.close();
console.log(JSON.stringify({ shots, clip }, null, 2));
if (shots?.errors.length) process.exit(1);
