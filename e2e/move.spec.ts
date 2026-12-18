import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { devices, expect, test, type CDPSession, type Page } from '@playwright/test';

/** `MOVE_SHOTS_DIR=<dir> MOVE_SHOTS_TAG=after npx playwright test e2e/move.spec.ts` also saves screenshots and the per-frame table there. */
const SHOTS_DIR = process.env.MOVE_SHOTS_DIR;
const TAG = process.env.MOVE_SHOTS_TAG ?? 'run';
/** From the new tap until the player is this close (m) to it, the run must not slow below run speed. */
const BRAKE_ZONE_M = 0.9;

interface Frame {
  t: number;
  x: number;
  z: number;
  vx?: number;
  vz?: number;
  anim?: string;
  animT?: number;
  marker?: { visible: boolean; fading: boolean; x: number; z: number; r: number; opacity: number } | null;
}

interface Debug {
  view: () => { x: number; z: number; vx?: number; vz?: number; anim?: string; animT?: number } | null;
  moveMarker?: () => Frame['marker'];
  screenOf: (x: number, z: number) => { x: number; y: number };
}

async function tap(cdp: CDPSession, page: Page, x: number, z: number): Promise<void> {
  const at = await page.evaluate(([px, pz]) => (window as unknown as { __wallrally: Debug }).__wallrally.screenOf(px!, pz!), [x, z]);
  const touchPoints = [{ id: 7, x: Math.round(at.x), y: Math.round(at.y), radiusX: 8, radiusY: 8, force: 1 }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

/** Records one frame per animation frame into `window.__moveFrames` until `window.__moveStop` is set. */
function startRecorder(page: Page): Promise<void> {
  return page.evaluate(() => {
    const w = window as unknown as { __wallrally: Debug; __moveFrames: Frame[]; __moveStop: boolean };
    w.__moveFrames = [];
    w.__moveStop = false;
    const t0 = performance.now();
    const loop = (): void => {
      if (w.__moveStop) return;
      const v = w.__wallrally.view();
      if (v) w.__moveFrames.push({ t: performance.now() - t0, x: v.x, z: v.z, vx: v.vx, vz: v.vz, anim: v.anim, animT: v.animT, marker: w.__wallrally.moveMarker?.() ?? null });
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  });
}

const speedOf = (f: Frame, prev: Frame | undefined): number =>
  f.vx !== undefined && f.vz !== undefined ? Math.hypot(f.vx, f.vz) : prev ? Math.hypot(f.x - prev.x, f.z - prev.z) / Math.max(1e-3, (f.t - prev.t) / 1000) : 0;

function table(frames: readonly Frame[], fromT: number, toT: number): string {
  const rows = ['t(ms)\tx\tz\tspeed(m/s)\tanim\tanimT\tmarker'];
  frames.forEach((f, i) => {
    if (f.t < fromT || f.t > toT) return;
    const m = f.marker ? `${f.marker.visible ? (f.marker.fading ? 'fade' : 'on') : 'off'}@${f.marker.x.toFixed(2)},${f.marker.z.toFixed(2)} r=${f.marker.r.toFixed(2)} a=${f.marker.opacity.toFixed(2)}` : '-';
    rows.push([f.t.toFixed(0), f.x.toFixed(3), f.z.toFixed(3), speedOf(f, frames[i - 1]).toFixed(2), f.anim ?? '-', f.animT ?? '-', m].join('\t'));
  });
  return rows.join('\n');
}

const { defaultBrowserType: _browser, ...iphone } = devices['iPhone 13'];

test.describe('iPhone 13 portrait tap-to-move', () => {
  test.use(iphone);

  test('A then B mid-run keeps running through the turn, and the marker jumps to B', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('/');
    await page.getByRole('button', { name: '發球機練習' }).tap();
    await expect(page.getByTestId('score')).toContainText('練習');
    await page.waitForTimeout(800);
    const cdp = await page.context().newCDPSession(page);

    const start = (await page.evaluate(() => (window as unknown as { __wallrally: Debug }).__wallrally.view()))!;
    const a = { x: start.x < 3.2 ? 5.6 : 0.8, z: 3.0 };
    const b = { x: start.x, z: start.z };

    await startRecorder(page);
    await tap(cdp, page, a.x, a.z);
    const tA = await page.evaluate(() => (window as unknown as { __moveFrames: Frame[] }).__moveFrames.at(-1)?.t ?? 0);

    await expect.poll(() => page.evaluate(() => {
      const f = (window as unknown as { __wallrally: Debug }).__wallrally.view()!;
      return f.vx !== undefined ? Math.hypot(f.vx, f.vz!) : 0;
    }), { timeout: 3000, intervals: [16] }).toBeGreaterThan(2.6);
    await tap(cdp, page, b.x, b.z);
    const tB = await page.evaluate(() => (window as unknown as { __moveFrames: Frame[] }).__moveFrames.at(-1)?.t ?? 0);
    const got = await page.evaluate(() => (window as unknown as { __wallrally: { simple: () => { target: { x: number; z: number } | null } } }).__wallrally.simple().target);
    expect(got).not.toBeNull();
    const target = got!;
    await page.waitForTimeout(60);
    if (SHOTS_DIR) await page.screenshot({ path: join(SHOTS_DIR, `${TAG}-2-retarget-mid-turn.png`), scale: 'css' });
    await page.waitForTimeout(1600);
    const frames = await page.evaluate(() => {
      const w = window as unknown as { __moveFrames: Frame[]; __moveStop: boolean };
      w.__moveStop = true;
      return w.__moveFrames;
    });

    if (SHOTS_DIR) {
      mkdirSync(SHOTS_DIR, { recursive: true });
      writeFileSync(join(SHOTS_DIR, `${TAG}-frames.json`), JSON.stringify({ a, b, target, tA, tB, frames }));
      writeFileSync(join(SHOTS_DIR, `${TAG}-frames.txt`), `A=${JSON.stringify(a)} B=${JSON.stringify(target)} tapA=${tA.toFixed(0)}ms tapB=${tB.toFixed(0)}ms\n${table(frames, tA - 20, tB + 900)}\n`);
    }

    const after = frames.filter((f) => f.t > tB);
    const dist = (f: Frame): number => Math.hypot(f.x - target.x, f.z - target.z);
    expect(dist(frames.at(-1)!)).toBeLessThan(0.4);
    const brakeAt = after.findIndex((f) => dist(f) < BRAKE_ZONE_M);
    expect(brakeAt).toBeGreaterThan(0);
    const turn = after.slice(0, brakeAt);
    const speeds = turn.map((f) => Math.hypot(f.vx!, f.vz!));
    expect(Math.min(...speeds)).toBeGreaterThan(1.6);
    expect(turn.every((f) => f.anim === 'run')).toBe(true);
    for (let i = 1; i < turn.length; i++) expect(turn[i]!.animT!).toBeGreaterThanOrEqual(turn[i - 1]!.animT!);

    const first = after[0]!.marker!;
    expect(first).toMatchObject({ visible: true, fading: false });
    expect(first.x).toBeCloseTo(target.x, 3);
    expect(first.z).toBeCloseTo(target.z, 3);
    expect(frames.at(-1)!.marker!.visible).toBe(false);

    if (SHOTS_DIR) {
      await tap(cdp, page, target.x < 3.2 ? 5.4 : 1.0, 8.6);
      await page.waitForTimeout(60);
      await page.screenshot({ path: join(SHOTS_DIR, `${TAG}-1-marker-appears.png`), scale: 'css' });
    }
    expect(errors).toEqual([]);
  });
});
