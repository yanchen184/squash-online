import { devices, expect, test, type CDPSession, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { skipVersus } from './versus';

/** `ZOOM_SHOTS=<dir>` 另存平常取景、擊球拉近、高球拉遠三張截圖與一段影片 */
const SHOTS = process.env.ZOOM_SHOTS;
const IN_FORWARD = 1;
const IN_BACK = 2;
const IN_LEFT = 4;
const IN_RIGHT = 8;
const TAP_LEAD_M = 1.1;
const TAP_EVERY_MS = 180;

interface Cam {
  zoom: number;
  kick: string | null;
  on: boolean;
}
interface View {
  me: number;
  phase: string;
  x: number;
  z: number;
  lastHitter: number;
  ball: { x: number; y: number; z: number };
}
interface SimpleInfo {
  target: { x: number; z: number } | null;
  shots: number;
  lastShot: { key: string } | null;
}

const cam = (page: Page): Promise<Cam> => page.evaluate('window.__wallrally.camera()');
const view = (page: Page): Promise<View | null> => page.evaluate('window.__wallrally.view()');
const info = (page: Page): Promise<SimpleInfo> => page.evaluate('window.__wallrally.simple()');
const establishing = (page: Page): Promise<boolean> => page.evaluate('window.__wallrally.establishing()');
const screenOf = (page: Page, x: number, z: number): Promise<{ x: number; y: number }> => page.evaluate(`window.__wallrally.screenOf(${x}, ${z})`);
const hint = (page: Page): Promise<number> => page.evaluate(() => (window as unknown as { __wallrallyHint: () => number }).__wallrallyHint());

const touch = (cdp: CDPSession, type: 'touchStart' | 'touchMove' | 'touchEnd', x = 0, y = 0, id = 1): Promise<unknown> =>
  cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ id, x, y, radiusX: 8, radiusY: 8, force: 1 }] });

/** 輕點 (x, y) */
async function tap(cdp: CDPSession, x: number, y: number): Promise<void> {
  await touch(cdp, 'touchStart', x, y, 3);
  await touch(cdp, 'touchEnd');
}

/** 從 (x, y) 往 (dx, dy) 拉，分四段，每段間隔 stepMs */
async function pull(page: Page, cdp: CDPSession, x: number, y: number, dx: number, dy: number, stepMs: number): Promise<void> {
  await touch(cdp, 'touchStart', x, y, 2);
  for (let i = 1; i <= 4; i++) {
    await touch(cdp, 'touchMove', x + (dx * i) / 4, y + (dy * i) / 4, 2);
    await page.waitForTimeout(stepMs);
  }
  await touch(cdp, 'touchEnd');
}

/** 球路對應的拉動（以拉動半徑為單位，往上是前牆）與取樣間隔，同 e2e/simple.spec.ts */
const PULLS: Record<string, { dx: number; dy: number; stepMs: number }> = {
  drive: { dx: 0.12, dy: -0.6, stepMs: 12 },
  drop: { dx: 0, dy: -0.3, stepMs: 25 },
  lob: { dx: 0, dy: -0.95, stepMs: 30 },
  kill: { dx: 0, dy: -0.3, stepMs: 4 },
  boast: { dx: -0.7, dy: 0.1, stepMs: 12 },
  rboast: { dx: 0.7, dy: 0.1, stepMs: 12 },
};
/** 拉動的方向與長度決定的類別；快慢由時間決定，與鏡頭無關 */
const SHAPE_OF: Record<string, string> = { drop: 'short', kill: 'short', drive: 'long', lob: 'long', boast: 'boast', rboast: 'rboast' };
const KEY_OF: [number, string][] = [[16, 'drive'], [32, 'drop'], [64, 'lob'], [128, 'kill'], [256, 'boast'], [512, 'rboast']];

async function startMatch(page: Page): Promise<CDPSession> {
  await page.goto('/?touchpilot');
  await page.getByRole('button', { name: '對戰 AI' }).tap();
  await page.getByTestId('pick-next').tap();
  await page.getByRole('button', { name: /^簡單/ }).tap();
  await skipVersus(page, 'tap');
  await expect(page.getByTestId('score')).toContainText('你 0 : 0');
  await expect.poll(() => establishing(page)).toBe(false);
  return page.context().newCDPSession(page);
}

function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
}

const { defaultBrowserType: _browser, ...phone } = devices['iPhone 13'];
const VP = { width: 390, height: 844 };
const RADIUS = Math.min(140, Math.max(90, VP.width * 0.3));
const ANCHOR = { x: Math.round(VP.width * 0.5), y: Math.round(VP.height * 0.78) };

interface Play {
  zooms: number[];
  kicks: Set<string>;
  hitsWhileZoomed: number;
  zoomedPulls: { want: string; got: string | undefined }[];
  taps: { zoom: number; err: number }[];
}

type SpotOf = (v: View, bits: number) => { x: number; z: number } | null;

/** 跑向提示方向前方的地板點，同 e2e/simple.spec.ts */
const towardHint: SpotOf = (v, bits) => {
  const dx = (bits & IN_RIGHT ? 1 : 0) - (bits & IN_LEFT ? 1 : 0);
  const dz = (bits & IN_BACK ? 1 : 0) - (bits & IN_FORWARD ? 1 : 0);
  if (!dx && !dz) return null;
  const len = Math.hypot(dx, dz);
  return { x: v.x + (dx / len) * TAP_LEAD_M, z: v.z + (dz / len) * TAP_LEAD_M };
};

/** 球員旁 0.9 m 的球場內地板點 */
const besidePlayer: SpotOf = (v) => ({
  x: Math.min(5.6, Math.max(0.8, v.x + (v.x < 3.2 ? 0.9 : -0.9))),
  z: Math.min(8.6, Math.max(2, v.z - 0.6)),
});

/**
 * 照 touchpilot 提示拉動擊球，依 spotOf 點地板，每 tapEvery 毫秒最多點一次。
 * 點擊後再取一次 screenOf，鏡頭在這期間移動超過 2.5 px 的點擊不計誤差。
 */
async function play(page: Page, cdp: CDPSession, spotOf: SpotOf, tapEvery: number, done: (p: Play) => boolean, onTick?: (c: Cam, v: View) => Promise<void>): Promise<Play> {
  const out: Play = { zooms: [], kicks: new Set(), hitsWhileZoomed: 0, zoomedPulls: [], taps: [] };
  const deadline = Date.now() + 75_000;
  let lastTap = 0;
  while (Date.now() < deadline && !done(out)) {
    const c = await cam(page);
    out.zooms.push(c.zoom);
    if (c.kick) out.kicks.add(c.kick);
    const v = await view(page);
    if (!v) break;
    if (onTick) await onTick(c, v);
    const bits = await hint(page);
    const shot = KEY_OF.find(([bit]) => bits & bit);
    if (shot) {
      const p = PULLS[shot[1]]!;
      const returning = v.phase === 'rally' && v.lastHitter !== v.me;
      const before = (await info(page)).shots;
      await pull(page, cdp, ANCHOR.x, ANCHOR.y, p.dx * RADIUS, p.dy * RADIUS, p.stepMs);
      const after = await info(page);
      expect(after.shots).toBe(before + 1);
      if (Math.abs(c.zoom - 1) > 0.05) out.zoomedPulls.push({ want: shot[1], got: after.lastShot?.key });
      if (returning && Math.abs(c.zoom - 1) > 0.05) {
        await expect.poll(async () => (await view(page))?.lastHitter, { timeout: 800 }).toBe(v.me).then(() => { out.hitsWhileZoomed += 1; }, () => undefined);
      }
      continue;
    }
    const spot = Date.now() - lastTap >= tapEvery ? spotOf(v, bits) : null;
    if (!spot) continue;
    lastTap = Date.now();
    const at = await screenOf(page, spot.x, spot.z);
    if (at.x < 8 || at.x > VP.width - 8 || at.y < 60 || at.y > VP.height - 8) continue;
    const zoom = (await cam(page)).zoom;
    await tap(cdp, Math.round(at.x), Math.round(at.y));
    const target = (await info(page)).target;
    const after = await screenOf(page, spot.x, spot.z);
    const still = Math.hypot(after.x - at.x, after.y - at.y) < 2.5;
    const inside = spot.x > 0.5 && spot.x < 5.9 && spot.z > 0.8 && spot.z < 9.3;
    if (target && still && inside) out.taps.push({ zoom, err: Math.hypot(target.x - spot.x, target.z - spot.z) });
  }
  return out;
}

const zoomedTaps = (p: Play): { zoom: number; err: number }[] => p.taps.filter((t) => Math.abs(t.zoom - 1) > 0.05);

test.describe('phone 390x844 auto camera', () => {
  test('a floor tap moves to the tapped point while the camera is zoomed', async ({ browser, baseURL }) => {
    test.setTimeout(180_000);
    const context = await browser.newContext({ ...phone, viewport: VP, baseURL });
    const page = await context.newPage();
    const errors = trackErrors(page);
    const cdp = await startMatch(page);
    const p = await play(page, cdp, besidePlayer, 400, (q) => zoomedTaps(q).length >= 12);
    const taps = zoomedTaps(p);
    console.log('zoomed taps [zoom, error m]', JSON.stringify(taps.map((t) => [+t.zoom.toFixed(3), +t.err.toFixed(3)])));
    expect(taps.length).toBeGreaterThanOrEqual(5);
    for (const t of taps) expect(t.err).toBeLessThan(0.15);
    expect(errors).toEqual([]);
    await context.close();
  });

  test('swipes keep their shot while the camera zooms, and hits punch in smoothly', async ({ browser, baseURL }) => {
    test.setTimeout(300_000);
    if (SHOTS) mkdirSync(SHOTS, { recursive: true });
    const context = await browser.newContext({
      ...phone,
      viewport: VP,
      baseURL,
      ...(SHOTS ? { recordVideo: { dir: SHOTS, size: VP } } : {}),
    });
    const page = await context.newPage();
    const errors = trackErrors(page);
    const cdp = await startMatch(page);
    const saved = new Set<string>();
    const snap = async (name: string): Promise<void> => {
      if (!SHOTS || saved.has(name)) return;
      saved.add(name);
      await page.screenshot({ path: `${SHOTS}/${name}.png` });
    };
    const p = await play(page, cdp, towardHint, TAP_EVERY_MS,
      (q) => q.zoomedPulls.length >= 3 && q.kicks.size >= 2 && (!SHOTS || saved.size >= 3),
      async (c, v) => {
        if (c.kick && c.kick !== 'point' && c.zoom > 1.12) await snap('2-hit-zoom-in');
        if (v.phase === 'rally' && v.ball.y > 3.2 && c.zoom < 0.97) await snap('3-lob-zoom-out');
        if (v.phase === 'rally' && !c.kick && Math.abs(c.zoom - 1.1) < 0.12) await snap('1-framing');
      });
    console.log('zoomedPulls', JSON.stringify(p.zoomedPulls), 'hitsWhileZoomed', p.hitsWhileZoomed, 'kicks', [...p.kicks].join(','), 'shots', [...saved].join(','));
    expect(Math.max(...p.zooms) - Math.min(...p.zooms)).toBeGreaterThan(0.1);
    expect(p.zoomedPulls.length).toBeGreaterThanOrEqual(3);
    for (const z of p.zoomedPulls) expect(SHAPE_OF[z.got ?? '']).toBe(SHAPE_OF[z.want]);
    expect(p.kicks.size).toBeGreaterThanOrEqual(1);
    for (let i = 1; i < p.zooms.length; i++) expect(Math.abs(p.zooms[i]! - p.zooms[i - 1]!)).toBeLessThan(0.2);
    expect(errors).toEqual([]);
    const video = page.video();
    await context.close();
    if (SHOTS && video) {
      await video.saveAs(`${SHOTS}/auto-camera.webm`);
      await video.delete();
    }
  });

  test('the pause menu switch turns the auto camera off and it stays off', async ({ browser, baseURL }) => {
    const context = await browser.newContext({ ...phone, viewport: { width: 390, height: 844 }, baseURL });
    const page = await context.newPage();
    await startMatch(page);
    await page.locator('#pause-btn').tap();
    const sw = page.getByTestId('pause').getByRole('switch', { name: '自動鏡頭' });
    await expect(sw).toBeChecked();
    await sw.tap();
    await expect(sw).not.toBeChecked();
    await page.locator('#resume').tap();
    await expect.poll(async () => (await cam(page)).zoom, { timeout: 5000 }).toBe(1);
    expect((await cam(page)).on).toBe(false);
    await page.reload();
    await page.getByRole('button', { name: '設定' }).tap();
    await expect(page.getByTestId('settings').getByRole('switch', { name: /自動鏡頭/ })).not.toBeChecked();
    await context.close();
  });
});
