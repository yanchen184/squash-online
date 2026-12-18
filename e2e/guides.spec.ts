import { writeFileSync } from 'node:fs';
import { devices, expect, test, type CDPSession, type Page } from '@playwright/test';

/** Sim input bits, as in src/sim/input.ts. */
const IN_FORWARD = 1;
const IN_BACK = 2;
const IN_LEFT = 4;
const IN_RIGHT = 8;
const SHOT_BITS = 16 | 32 | 64 | 128 | 256 | 512;
/** Tap this far (m) ahead of the player in the direction the human-proxy AI wants to run. */
const TAP_LEAD_M = 1.1;
const TAP_EVERY_MS = 180;

interface Guides {
  aim: { x: number; z: number; r: number } | null;
  tin: number;
  timing: 'perfect' | 'early' | 'late' | null;
  wall: boolean;
  arc: number;
  incoming: { x: number; z: number; r: number; side: number } | null;
  shot: { wall: boolean; arc: number; tin: number; serve: boolean; mark: string; arcColor: string } | null;
  stand: { x: number; z: number } | null;
  stamina: number;
}

interface View {
  me: number;
  phase: string;
  x: number;
  z: number;
  lastHitter: number;
}

type Hooks = {
  guides: () => Guides;
  view: () => View | null;
  screenOf: (x: number, z: number) => { x: number; y: number };
};

const guides = (page: Page): Promise<Guides> => page.evaluate(() => (window as unknown as { __wallrally: Hooks }).__wallrally.guides());
const view = (page: Page): Promise<View | null> => page.evaluate(() => (window as unknown as { __wallrally: Hooks }).__wallrally.view());
const hint = (page: Page): Promise<number> => page.evaluate(() => (window as unknown as { __wallrallyHint: () => number }).__wallrallyHint());

function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
}

function touch(cdp: CDPSession, type: 'touchStart' | 'touchMove' | 'touchEnd', id: number, x = 0, y = 0): Promise<unknown> {
  const touchPoints = type === 'touchEnd' ? [] : [{ id, x, y, radiusX: 8, radiusY: 8, force: 1 }];
  return cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
}

/** Taps the floor toward where the human-proxy AI wants to run; returns the hint bits. */
async function follow(page: Page, cdp: CDPSession, lastTap: { at: number }): Promise<number> {
  const bits = await hint(page);
  const dx = (bits & IN_RIGHT ? 1 : 0) - (bits & IN_LEFT ? 1 : 0);
  const dz = (bits & IN_BACK ? 1 : 0) - (bits & IN_FORWARD ? 1 : 0);
  if ((dx || dz) && !(bits & SHOT_BITS) && Date.now() - lastTap.at >= TAP_EVERY_MS) {
    const v = await view(page);
    if (v) {
      const len = Math.hypot(dx, dz);
      const tx = v.x + (dx / len) * TAP_LEAD_M;
      const tz = v.z + (dz / len) * TAP_LEAD_M;
      const at = await page.evaluate(([x, z]) => (window as unknown as { __wallrally: Hooks }).__wallrally.screenOf(x!, z!), [tx, tz]);
      const vp = page.viewportSize()!;
      if (at.x > 4 && at.x < vp.width - 4 && at.y > 4 && at.y < vp.height - 4) {
        await touch(cdp, 'touchStart', 1, Math.round(at.x), Math.round(at.y));
        await touch(cdp, 'touchEnd', 1);
        lastTap.at = Date.now();
      }
    }
  }
  return bits;
}

async function startMatch(page: Page, url: string): Promise<void> {
  await page.goto(url);
  await page.getByRole('button', { name: '對戰 AI' }).tap();
  await page.getByTestId('pick-next').tap();
  await page.getByRole('button', { name: /^簡單/ }).tap();
  await page.getByTestId('versus').press('Enter');
  await expect(page.getByTestId('score')).toContainText('你 0 : 0');
}

/** Where swipes start, and the pull radius, as the game sizes it for this viewport. */
function swipeAnchor(page: Page): { anchor: { x: number; y: number }; radius: number } {
  const vp = page.viewportSize()!;
  return {
    anchor: { x: Math.round(vp.width * 0.5), y: Math.round(vp.height * 0.78) },
    radius: Math.min(140, Math.max(90, Math.min(vp.width, vp.height) * 0.3)),
  };
}

const { defaultBrowserType: _browser, ...phone } = devices['iPhone 13'];

test.describe('portrait 390×844 court guides', () => {
  test.use(phone);

  test('versus card counts down, then the match starts on its own', async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto('/');
    await page.getByRole('button', { name: '對戰 AI' }).tap();
    await page.getByTestId('pick-next').tap();
    await page.getByRole('button', { name: /^簡單/ }).tap();
    const card = page.getByTestId('versus');
    await expect(card).toBeVisible();
    await expect(page.getByTestId('vs-player-0')).toContainText('你');
    await expect(page.getByTestId('vs-player-1')).toContainText('AI');
    const rows = page.getByTestId('vs-row');
    await expect(rows).toHaveCount(4);
    await expect(rows.locator('.vs-label')).toHaveText(['速度', '力量', '準度', '體力']);
    for (const text of await page.locator('[data-testid^="vs-score-"]').allTextContents()) expect(text).toMatch(/^(10|[1-9])$/);
    await expect(page.getByTestId('vs-count')).toContainText('秒後開始');
    await page.waitForTimeout(400);
    await page.screenshot({ path: 'docs/images/versus-portrait.png' });
    expect(await view(page)).toBeNull();
    await expect(card).toBeHidden({ timeout: 8_000 });
    await expect(page.getByTestId('score')).toContainText('你 0 : 0');
    await expect.poll(async () => (await view(page))?.phase ?? null).not.toBeNull();
    expect(errors).toEqual([]);
  });

  test('mid-swipe shows the trail, the landing circle and the flight arc; the incoming ball shows where to stand', async ({ page }) => {
    test.setTimeout(150_000);
    const errors = trackErrors(page);
    await page.goto('/?touchpilot&speed=0.35');
    await page.getByRole('button', { name: '對戰 AI' }).tap();
    await page.getByTestId('pick-next').tap();
    await page.getByRole('button', { name: /^簡單/ }).tap();
    await page.getByTestId('versus').press('Enter');
    await expect(page.getByTestId('score')).toContainText('你 0 : 0');

    const cdp = await page.context().newCDPSession(page);
    const vp = page.viewportSize()!;
    const radius = Math.min(140, Math.max(90, Math.min(vp.width, vp.height) * 0.3));
    const anchor = { x: Math.round(vp.width * 0.5), y: Math.round(vp.height * 0.78) };
    const lastTap = { at: 0 };
    let standShot = false;
    let swipeShot = false;
    const deadline = Date.now() + 120_000;
    while (Date.now() < deadline && !(standShot && swipeShot)) {
      const g = await guides(page);
      const v = await view(page);
      if (!standShot && g.stand && g.incoming && v && v.lastHitter !== v.me && v.phase === 'rally') {
        await page.screenshot({ path: 'docs/images/guides-incoming.png' });
        standShot = true;
      }
      const bits = await follow(page, cdp, lastTap);
      if (!(bits & SHOT_BITS)) continue;
      await touch(cdp, 'touchStart', 2, anchor.x, anchor.y);
      for (let i = 1; i <= 6; i++) {
        await touch(cdp, 'touchMove', 2, anchor.x + Math.round(radius * 0.1 * i / 6), anchor.y - Math.round(radius * 0.65 * i / 6));
        await page.waitForTimeout(14);
      }
      const mid = await guides(page);
      const trail = await page.getByTestId('pull-trail').getAttribute('d');
      if (!swipeShot && mid.aim && mid.arc > 1 && trail) {
        expect(mid.aim.r).toBeGreaterThan(0);
        expect(mid.wall).toBe(true);
        expect(await page.getByTestId('pull').getAttribute('data-active')).toBe('true');
        const shot = await page.screenshot();
        if ((await guides(page)).aim) {
          writeFileSync('docs/images/guides-swipe.png', shot);
          swipeShot = true;
        }
      }
      await touch(cdp, 'touchEnd', 2);
    }
    expect(swipeShot).toBe(true);
    expect(standShot).toBe(true);
    const g = await guides(page);
    expect(g.stamina).toBeGreaterThan(0);
    expect(errors).toEqual([]);
  });

  test('landing-circle cells that would hit the tin are painted red', async ({ page }) => {
    const errors = trackErrors(page);
    await startMatch(page, '/');
    const v = (await view(page))!;
    const sectors = 16;
    const rings = 2;
    const tin = Array.from({ length: sectors * rings }, (_, i) => i % sectors >= sectors / 2);
    const preview = {
      x: 3.2, z: 3.4, radius: 1.0, wall: { x: 3.2, y: 0.5 }, tin,
      arc: [{ x: v.x, y: 1, z: v.z }, { x: 3.2, y: 0.5, z: 0 }, { x: 3.2, y: 0.05, z: 3.4 }],
    };
    await page.evaluate((p) => (window as unknown as { __wallrally: { showAim: (p: unknown) => void } }).__wallrally.showAim(p), preview);
    const g = await guides(page);
    expect(g.aim?.r).toBeCloseTo(1.0, 5);
    expect(g.tin).toBe(tin.filter(Boolean).length);
    await page.screenshot({ path: 'docs/images/guides-tin-red.png' });
    await page.evaluate(() => (window as unknown as { __wallrally: { showAim: (p: null) => void } }).__wallrally.showAim(null));
    expect((await guides(page)).tin).toBe(0);
    expect(errors).toEqual([]);
  });

  test('each hit names its timing beside the player', async ({ page }) => {
    test.setTimeout(150_000);
    const errors = trackErrors(page);
    await startMatch(page, '/?touchpilot');
    const cdp = await page.context().newCDPSession(page);
    const { anchor, radius } = swipeAnchor(page);
    const lastTap = { at: 0 };
    const words = new Set<string>();
    const delays = [0, 160, 320];
    let n = 0;
    const deadline = Date.now() + 120_000;
    while (Date.now() < deadline && words.size < 3) {
      const bits = await follow(page, cdp, lastTap);
      if (!(bits & SHOT_BITS)) continue;
      await touch(cdp, 'touchStart', 2, anchor.x, anchor.y);
      await touch(cdp, 'touchMove', 2, anchor.x, anchor.y - Math.round(radius * 0.6));
      await page.waitForTimeout(delays[n++ % delays.length]!);
      await touch(cdp, 'touchEnd', 2);
      const until = Date.now() + 1_200;
      while (Date.now() < until) {
        const t = (await guides(page)).timing;
        if (t) {
          if (!words.has(t)) await page.screenshot({ path: `docs/images/guides-timing-${t}.png` });
          words.add(t);
          break;
        }
        await page.waitForTimeout(40);
      }
    }
    expect(words.size).toBeGreaterThan(0);
    expect(errors).toEqual([]);
  });
  test('the opponent\'s shot shows its wall point, landing circle and arc, like the player\'s own', async ({ page }) => {
    test.setTimeout(150_000);
    const errors = trackErrors(page);
    await startMatch(page, '/?touchpilot&speed=0.35');
    const cdp = await page.context().newCDPSession(page);
    const { anchor, radius } = swipeAnchor(page);
    const lastTap = { at: 0 };
    let theirs = false;
    let mine = false;
    const deadline = Date.now() + 120_000;
    while (Date.now() < deadline && !(theirs && mine)) {
      const g = await guides(page);
      const v = await view(page);
      if (v && v.phase === 'rally' && g.incoming && g.shot && !g.shot.serve && g.shot.arc > 1 && g.shot.wall) {
        expect(g.incoming.r).toBeGreaterThan(0);
        expect(g.shot.tin).toBeGreaterThanOrEqual(0);
        if (!theirs && g.incoming.side !== v.me) {
          expect(g.shot.mark).toBe('#ff6a13');
          expect(g.shot.arcColor).toBe('#ff6a13');
          await page.screenshot({ path: 'docs/images/guides-opponent.png' });
          theirs = true;
        } else if (!mine && g.incoming.side === v.me) {
          expect(g.shot.mark).toBe('#40e0ff');
          expect(g.shot.arcColor).toBe('#ffffff');
          await page.screenshot({ path: 'docs/images/guides-mine.png' });
          mine = true;
        }
      }
      const bits = await follow(page, cdp, lastTap);
      if (!(bits & SHOT_BITS)) continue;
      await touch(cdp, 'touchStart', 2, anchor.x, anchor.y);
      await touch(cdp, 'touchMove', 2, anchor.x, anchor.y - Math.round(radius * 0.6));
      await touch(cdp, 'touchEnd', 2);
    }
    expect(theirs).toBe(true);
    expect(mine).toBe(true);
    expect(errors).toEqual([]);
  });

  test('three easy swipes: short slow is a drop, long flick a kill, long slow a lob; the label follows the finger and the shot is called', async ({ page }) => {
    test.setTimeout(240_000);
    const errors = trackErrors(page);
    await startMatch(page, '/?touchpilot&speed=0.35');
    await page.evaluate(() => {
      const svg = document.querySelector('[data-testid="pull"]')!;
      const seen: string[] = [];
      (window as unknown as { __labels: string[] }).__labels = seen;
      new MutationObserver(() => {
        const text = svg.querySelector('.pull-label')?.textContent ?? '';
        if (text && seen[seen.length - 1] !== text) seen.push(text);
      }).observe(svg, { subtree: true, childList: true, characterData: true, attributes: true });
      const call = document.querySelector<HTMLElement>('[data-testid="shotcall"]')!;
      const calls: string[] = [];
      (window as unknown as { __myCalls: string[] }).__myCalls = calls;
      new MutationObserver(() => {
        if (!call.hidden && call.dataset.side === 'me' && call.classList.contains('pop')) calls.push(call.textContent ?? '');
      }).observe(call, { attributes: true, childList: true, characterData: true, subtree: true });
    });
    const labels = (): Promise<string[]> => page.evaluate(() => [...(window as unknown as { __labels: string[] }).__labels]);
    const lastKey = (): Promise<string | null> =>
      page.evaluate(() => (window as unknown as { __wallrally: { simple: () => { lastShot: { key: string } | null } } }).__wallrally.simple().lastShot?.key ?? null);
    const cdp = await page.context().newCDPSession(page);
    const { anchor, radius } = swipeAnchor(page);
    // Touch events carry their own timestamps, dated ahead of the page clock by more than CDP takes to deliver them, so the
    // speed the game measures is the gesture's own.
    const LEAD_S = 2;
    const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', timestamp: number, y = 0): Promise<unknown> =>
      cdp.send('Input.dispatchTouchEvent', { type, timestamp, touchPoints: type === 'touchEnd' ? [] : [{ id: 2, x: anchor.x, y }] });
    /** Drags straight up `share` of the pull radius in `steps` moves `stepMs` apart; returns the last move's timestamp. */
    const drag = async (share: number, steps: number, stepMs: number): Promise<number> => {
      const t0 = (await page.evaluate(() => performance.timeOrigin + performance.now())) / 1000 + LEAD_S;
      await send('touchStart', t0, anchor.y);
      for (let i = 1; i <= steps; i++) await send('touchMove', t0 + (i * stepMs) / 1000, anchor.y - Math.round((radius * share * i) / steps));
      return t0 + (steps * stepMs) / 1000;
    };
    /** Waits until the page clock is `holdS` past `t`, i.e. the finger has been still that long. */
    const holdUntil = async (t: number, holdS: number): Promise<void> => {
      const now = (await page.evaluate(() => performance.timeOrigin + performance.now())) / 1000;
      await page.waitForTimeout(Math.max(0, (t + holdS - now) * 1000));
    };
    const gestures = [
      { key: 'drop', name: '短球', swipe: async () => { await holdUntil(await drag(0.32, 4, 16), 0.25); return null; } },
      { key: 'kill', name: '殺球', swipe: async () => (await drag(0.95, 4, 16)) + 0.016 },
      { key: 'lob', name: '高球', swipe: async () => { await holdUntil(await drag(0.95, 8, 40), 0.25); return null; } },
    ];
    const lastTap = { at: 0 };
    const deadline = Date.now() + 200_000;
    const done = new Set<string>();
    const calledShots = new Set<string>();
    while (Date.now() < deadline && (done.size < gestures.length || calledShots.size === 0)) {
      const bits = await follow(page, cdp, lastTap);
      if (!(bits & SHOT_BITS)) continue;
      const g = gestures.find((x) => !done.has(x.key)) ?? gestures[0];
      await page.evaluate(() => {
        (window as unknown as { __labels: string[] }).__labels.length = 0;
        (window as unknown as { __myCalls: string[] }).__myCalls.length = 0;
      });
      const liftAt = await g.swipe();
      await expect(page.getByTestId('pull')).toHaveAttribute('data-shot', g.key, { timeout: 1000 });
      await expect(page.locator('[data-testid="pull"] circle')).toHaveCount(0);
      await page.screenshot({ path: `docs/images/gesture-${g.key}.png` });
      await send('touchEnd', liftAt ?? (await page.evaluate(() => performance.timeOrigin + performance.now())) / 1000);
      expect(await lastKey()).toBe(g.key);
      const myCalls = (): Promise<string[]> => page.evaluate(() => [...(window as unknown as { __myCalls: string[] }).__myCalls]);
      const outcome = (): Promise<string> =>
        page.evaluate(() => (window as unknown as { __wallrally: { pullLog: () => { result: string }[] } }).__wallrally.pullLog().at(-1)?.result ?? 'pending');
      await expect.poll(outcome, { timeout: 30_000 }).not.toBe('pending');
      const served = await page.evaluate(() =>
        (window as unknown as { __wallrally: { feed: () => { type: string; anim?: string[] }[] } }).__wallrally.feed().filter((e) => e.type === 'hit').at(-1)?.anim?.[0] === 'serve');
      if (!['whiff', 'dropped'].includes(await outcome()) && !served) {
        // A return that meets the ball is called by its name, or 救球 when stretched.
        await expect.poll(myCalls, { timeout: 2000 }).not.toEqual([]);
        const [called] = await myCalls();
        if (called !== '救球！') {
          expect(called).toContain(g.name);
          calledShots.add(g.key);
        }
      }
      const seen = await labels();
      expect(seen.some((t) => t.startsWith(g.name))).toBe(true);
      if (g.key === 'drop') expect(seen.findIndex((t) => t.startsWith('抽球'))).toBeLessThan(seen.findIndex((t) => t.startsWith('短球')));
      done.add(g.key);
    }
    expect([...done]).toEqual(['drop', 'kill', 'lob']);
    expect(calledShots.size).toBeGreaterThan(0);
    expect(errors).toEqual([]);
  });

  test('every shot is called out above the hitter, the opponent in another colour and the kill the biggest', async ({ page }) => {
    const errors = trackErrors(page);
    await startMatch(page, '/?touchpilot&speed=0.35');
    await page.waitForFunction(() => !(window as unknown as { __wallrally: { establishing: () => boolean } }).__wallrally.establishing());
    const call = page.getByTestId('shotcall');
    const shots = [
      ['drive', '抽球！'], ['drop', '短球！'], ['lob', '高球！'], ['kill', '殺球！'],
      ['boast', '反角！'], ['rboast', '逆反角！'], ['bwboast', '後牆！'], ['retrieve', '救球！'],
    ] as const;
    const sizes: Record<string, number> = {};
    for (const side of [0, 1] as const) {
      for (const [shot, text] of shots) {
        await page.evaluate(([s, sd]) => (window as unknown as { __wallrally: { callShot: (h: object) => void } }).__wallrally.callShot({ shot: s, side: sd, variant: null }), [shot, side] as const);
        await expect(call).toBeVisible();
        await expect(call).toHaveText(text);
        sizes[`${side}-${shot}`] = await call.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
        // The pop is frozen just after its burst so the screenshot shows the same frame however long it takes.
        await call.evaluate((el) => {
          for (const a of el.getAnimations()) { a.pause(); a.currentTime = 220; }
          el.removeAttribute('hidden');
        });
        await page.screenshot({ path: `tmp/shotcall/${side === 0 ? 'me' : 'opp'}-${shot}.png` });
      }
    }
    expect(sizes['0-kill']).toBeGreaterThan(sizes['0-drive']!);
    expect(sizes['1-kill']).toBeGreaterThan(sizes['1-drive']!);
    await page.evaluate(() => (window as unknown as { __wallrally: { callShot: (h: object) => void } }).__wallrally.callShot({ shot: 'lob', side: 1, variant: null }));
    const opp = await call.evaluate((el) => getComputedStyle(el).color);
    await page.evaluate(() => (window as unknown as { __wallrally: { callShot: (h: object) => void } }).__wallrally.callShot({ shot: 'lob', side: 0, variant: null }));
    const mine = await call.evaluate((el) => getComputedStyle(el).color);
    expect(opp).not.toBe(mine);
    expect(errors).toEqual([]);
  });
});
