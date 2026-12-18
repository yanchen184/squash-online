import { devices, expect, test, type CDPSession, type Page } from '@playwright/test';
import { skipVersus } from './versus';

/** Sim input bits, as in src/sim/input.ts. */
const IN_FORWARD = 1;
const IN_BACK = 2;
const IN_LEFT = 4;
const IN_RIGHT = 8;
const KEY_OF: [bit: number, key: string][] = [[16, 'drive'], [32, 'drop'], [64, 'lob'], [128, 'kill'], [256, 'boast'], [512, 'rboast']];
const SHOT_BITS = 16 | 32 | 64 | 128 | 256 | 512;
/** Tap this far (m) ahead of the player in the direction the human-proxy AI wants to run. */
const TAP_LEAD_M = 1.1;
/** Taps no more often than this while the AI keeps running. */
const TAP_EVERY_MS = 180;

interface View {
  me: number;
  phase: string;
  x: number;
  z: number;
  swingT: number;
  lastHitter: number;
  score: { points: [number, number]; games: [number, number] };
}

interface SimpleInfo {
  target: { x: number; z: number } | null;
  pulling: boolean;
  lastShot: { key: string } | null;
  shots: number;
}

function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
}

const hint = (page: Page): Promise<number> => page.evaluate(() => (window as unknown as { __wallrallyHint: () => number }).__wallrallyHint());
const view = (page: Page): Promise<View | null> => page.evaluate(() => (window as unknown as { __wallrally: { view: () => View | null } }).__wallrally.view());
const info = (page: Page): Promise<SimpleInfo> => page.evaluate(() => (window as unknown as { __wallrally: { simple: () => SimpleInfo } }).__wallrally.simple());
const screenOf = (page: Page, x: number, z: number): Promise<{ x: number; y: number }> =>
  page.evaluate(([px, pz]) => (window as unknown as { __wallrally: { screenOf: (x: number, z: number) => { x: number; y: number } } }).__wallrally.screenOf(px!, pz!), [x, z]);

/** One finger at a time through the Chrome DevTools Protocol, so the page sees real touch pointer events. */
class Finger {
  constructor(private readonly cdp: CDPSession, private readonly id: number) {}

  private send(type: 'touchStart' | 'touchMove' | 'touchEnd', x = 0, y = 0): Promise<unknown> {
    const touchPoints = type === 'touchEnd' ? [] : [{ id: this.id, x, y, radiusX: 8, radiusY: 8, force: 1 }];
    return this.cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  }

  async tap(x: number, y: number): Promise<void> {
    await this.send('touchStart', x, y);
    await this.send('touchEnd');
  }

  /** Presses at (x, y), drags along the path with `stepMs` between samples, then lets go. */
  async pull(x: number, y: number, path: readonly { dx: number; dy: number }[], stepMs: number, page: Page, holdMs = 0, beforeRelease?: () => Promise<void>): Promise<void> {
    await this.send('touchStart', x, y);
    for (const p of path) {
      await this.send('touchMove', x + p.dx, y + p.dy);
      if (stepMs > 0) await page.waitForTimeout(stepMs);
    }
    if (holdMs > 0) await page.waitForTimeout(holdMs);
    await beforeRelease?.();
    await this.send('touchEnd');
  }
}

/** Pull vector per shot key, in pull radii (up is the front wall), and the pause between drag samples that sets its speed. */
const PULLS: Record<string, { dx: number; dy: number; stepMs: number }> = {
  drive: { dx: 0.12, dy: -0.6, stepMs: 12 },
  drop: { dx: 0, dy: -0.3, stepMs: 25 },
  lob: { dx: 0, dy: -0.95, stepMs: 30 },
  kill: { dx: 0, dy: -0.3, stepMs: 4 },
  boast: { dx: -0.7, dy: 0.1, stepMs: 12 },
  rboast: { dx: 0.7, dy: 0.1, stepMs: 12 },
};

/** Splits a pull into four evenly spaced drag samples. */
function pathOf(dx: number, dy: number, radius: number): { dx: number; dy: number }[] {
  return [1, 2, 3, 4].map((i) => ({ dx: (dx * radius * i) / 4, dy: (dy * radius * i) / 4 }));
}

export interface PlayLog {
  pulls: number;
  taps: number;
  /** Rally pulls that returned the ball (the player became the last hitter). */
  hits: number;
  keys: Set<string>;
}

/** True once the player becomes the last hitter within `ms`. */
async function becameHitter(page: Page, ms: number): Promise<boolean> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const v = await view(page);
    if (v && v.lastHitter === v.me) return true;
    await page.waitForTimeout(30);
  }
  return false;
}

/**
 * Plays with taps and pulls only. The human-proxy AI (`?touchpilot`) says which way to run and when and what to swing;
 * running becomes a tap on the floor ahead of the player, a swing becomes a pull released at once.
 * `onPull` runs while the finger is still held, e.g. to take a screenshot of the arrow.
 */
async function playSimple(page: Page, until: () => Promise<boolean>, timeoutMs: number, onPull?: (n: number) => Promise<void>): Promise<PlayLog> {
  const cdp = await page.context().newCDPSession(page);
  const tapper = new Finger(cdp, 1);
  const puller = new Finger(cdp, 2);
  const vp = page.viewportSize()!;
  const radius = Math.min(140, Math.max(90, Math.min(vp.width, vp.height) * 0.3));
  const anchor = { x: Math.round(vp.width * 0.5), y: Math.round(vp.height * 0.78) };
  const log: PlayLog = { pulls: 0, taps: 0, hits: 0, keys: new Set() };
  let lastTap = 0;
  const deadline = Date.now() + timeoutMs;
  let report = Date.now();
  while (Date.now() < deadline && !(await until())) {
    if (process.env.SIMPLE_DEBUG && Date.now() - report > 10_000) {
      report = Date.now();
      const v = await view(page);
      process.stdout.write(`[simple] pulls=${log.pulls} hits=${log.hits} taps=${log.taps} keys=${[...log.keys].join(',')} score=${JSON.stringify(v?.score)}
`);
    }
    const bits = await hint(page);
    const shot = KEY_OF.find(([bit]) => bits & bit);
    if (shot) {
      const p = PULLS[shot[1]]!;
      const n = log.pulls;
      const pre = await view(page);
      const returning = pre?.phase === 'rally' && pre.lastHitter !== pre.me;
      await puller.pull(anchor.x, anchor.y, pathOf(p.dx, p.dy, radius), p.stepMs, page, 0, onPull ? () => onPull(n) : undefined);
      log.pulls += 1;
      if (returning && (await becameHitter(page, 700))) log.hits += 1;
      const last = (await info(page)).lastShot;
      if (last) log.keys.add(last.key);
      continue;
    }
    const dx = (bits & IN_RIGHT ? 1 : 0) - (bits & IN_LEFT ? 1 : 0);
    const dz = (bits & IN_BACK ? 1 : 0) - (bits & IN_FORWARD ? 1 : 0);
    if ((dx || dz) && !(bits & SHOT_BITS) && Date.now() - lastTap >= TAP_EVERY_MS) {
      const v = await view(page);
      if (!v) continue;
      const len = Math.hypot(dx, dz);
      const at = await screenOf(page, v.x + (dx / len) * TAP_LEAD_M, v.z + (dz / len) * TAP_LEAD_M);
      if (at.x > 4 && at.x < vp.width - 4 && at.y > 4 && at.y < vp.height - 4) {
        await tapper.tap(Math.round(at.x), Math.round(at.y));
        log.taps += 1;
        lastTap = Date.now();
      }
    }
  }
  return log;
}

const gamesPlayed = async (page: Page): Promise<number> => {
  const v = await view(page);
  return v ? v.score.games[0] + v.score.games[1] : 0;
};

const PHONES = [
  { name: 'iPhone 13 portrait', device: devices['iPhone 13'], shot: 'simple-iphone' },
  { name: 'iPhone 13 landscape', device: devices['iPhone 13 landscape'], shot: 'simple-iphone-landscape' },
] as const;

for (const phone of PHONES) {
  test.describe(`${phone.name} simple controls`, () => {
    const { defaultBrowserType: _browser, ...device } = phone.device;
    test.use(device);

    test('tap to move, pull to swing, a whole game versus the easy AI', async ({ page }) => {
      test.setTimeout(900_000);
      const errors = trackErrors(page);
      await page.goto('/?touchpilot');
      await expect(page.getByTestId('simple-line')).toBeVisible();
      await page.screenshot({ path: `docs/images/${phone.shot}-menu.png` });

      await page.getByRole('button', { name: '對戰 AI' }).tap();
      await page.getByTestId('pick-next').tap();
      await page.getByRole('button', { name: /^簡單/ }).tap();
      await skipVersus(page);
      await expect(page.getByTestId('score')).toContainText('你 0 : 0');
      await expect(page.getByTestId('touch')).toBeHidden();

      const cdp = await page.context().newCDPSession(page);
      const before = (await view(page))!;
      const spot = { x: before.x < 3.2 ? before.x + 1.4 : before.x - 1.4, z: before.z - 0.8 };
      const at = await screenOf(page, spot.x, spot.z);
      await new Finger(cdp, 3).tap(Math.round(at.x), Math.round(at.y));
      await expect.poll(async () => (await info(page)).target).not.toBeNull();
      await page.waitForTimeout(150);
      await page.screenshot({ path: `docs/images/${phone.shot}-tap.png` });

      let arrowShot = false;
      const log = await playSimple(page, async () => (await gamesPlayed(page)) >= 1, 840_000, async () => {
        if (arrowShot) return;
        arrowShot = true;
        await expect(page.getByTestId('pull')).toHaveAttribute('data-active', 'true');
        await page.screenshot({ path: `docs/images/${phone.shot}-pull.png` });
      });
      const end = (await view(page))!;
      await page.screenshot({ path: `docs/images/${phone.shot}-game.png` });
      expect(end.score.games[0] + end.score.games[1]).toBeGreaterThanOrEqual(1);
      expect(log.taps).toBeGreaterThan(0);
      expect(log.pulls).toBeGreaterThan(0);
      expect(log.hits).toBeGreaterThan(0);
      expect(arrowShot).toBe(true);
      expect(errors).toEqual([]);
    });
  });
}

test.describe('iPhone 13 portrait simple controls video', () => {
  test('records taps and pulls with the arrow preview, under 30 s', async ({ browser, baseURL }) => {
    test.setTimeout(120_000);
    const { defaultBrowserType: _browser, ...device } = devices['iPhone 13'];
    const context = await browser.newContext({ ...device, baseURL, recordVideo: { dir: 'test-results/simple-video', size: device.viewport } });
    const page = await context.newPage();
    const errors = trackErrors(page);
    await page.goto('/?touchpilot');
    await page.getByRole('button', { name: '對戰 AI' }).tap();
    await page.getByTestId('pick-next').tap();
    await page.getByRole('button', { name: /^簡單/ }).tap();
    await skipVersus(page);
    await expect(page.getByTestId('score')).toContainText('你 0 : 0');

    let arrows = 0;
    const log = await playSimple(page, async () => false, 22_000, async () => {
      if ((await page.getByTestId('pull').getAttribute('data-active')) === 'true') arrows += 1;
      await page.waitForTimeout(350);
    });
    const video = page.video()!;
    await context.close();
    await video.saveAs('docs/videos/simple-pull.webm');
    expect(log.taps).toBeGreaterThan(0);
    expect(arrows).toBeGreaterThan(0);
    expect(errors).toEqual([]);
  });
});

test.describe('tune panel', () => {
  test('?tune=1 shows sliders that persist and exports the pull log', async ({ page }) => {
    await page.goto('/?tune=1');
    const panel = page.locator('#tune-panel');
    await expect(panel).toContainText('手感調整');
    const dead = panel.locator('label', { hasText: '死區 px' });
    await dead.locator('input').fill('20');
    await expect(dead.locator('output')).toHaveText('20');
    await page.reload();
    await expect(page.locator('#tune-panel label', { hasText: '死區 px' }).locator('output')).toHaveText('20');
    await expect(panel).toContainText('擊球紀錄');
    const download = page.waitForEvent('download');
    await panel.getByRole('button', { name: '匯出紀錄 JSON' }).click();
    expect((await download).suggestedFilename()).toMatch(/^wallrally-pulls-\d+\.json$/);
    await panel.getByRole('button', { name: '重設' }).click();
    await expect(dead.locator('output')).toHaveText('14');
  });

  test('no panel without ?tune=1', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('button', { name: '對戰 AI' })).toBeVisible();
    await expect(page.locator('#tune-panel')).toHaveCount(0);
  });
});
