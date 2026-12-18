import { devices, expect, test, type Page } from '@playwright/test';
import { skipVersus } from './versus';

const PHONES = [
  { width: 390, height: 844 },
  { width: 360, height: 740 },
  { width: 430, height: 932 },
] as const;

/** Elements that can sit at the top of the screen during play; none may cover another. */
const TOP_ITEMS = ['.score', '.meters', '#ping', '#pause-btn', '#weather-tag', '#net-banner', '#coach', '#callcard'];
/** Text that must fit on one line without being clipped. */
const ONE_LINE = ['#score-points', '#score-who', '#score-sub', '.meter span', '#ping', '#pause-btn', '#weather-tag'];
/** Text that may wrap but must not be clipped. */
const NO_CLIP = ['#score-main', '#net-banner', '#call-title', '#call-detail', '#coach-title', '#coach-text'];

interface Report {
  boxes: { sel: string; x: number; y: number; w: number; h: number }[];
  clipped: string[];
  wrapped: string[];
  viewport: { w: number; h: number };
}

/** Shows the longest notices the game can raise, all at once, on top of whatever is playing. */
async function raiseNotices(page: Page): Promise<void> {
  await page.evaluate(() => {
    const set = (id: string, text?: string) => {
      const el = document.getElementById(id)!;
      el.hidden = false;
      if (text !== undefined) el.textContent = text;
      el.style.animation = 'none';
    };
    set('weather-tag', '夜晚・螢火蟲');
    set('net-banner', '連線中斷，重新連線中…（30 秒內回來可繼續）');
    set('callcard');
    set('call-title', 'No let 不重打');
    set('call-detail', '你本來就救不到這球，不重打');
  });
}

async function measure(page: Page): Promise<Report> {
  return page.evaluate(({ top, oneLine, noClip }) => {
    const visible = (el: Element) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
    const boxes = top.flatMap((sel) => [...document.querySelectorAll(sel)].filter(visible).map((el) => {
      const r = el.getBoundingClientRect();
      return { sel, x: r.x, y: r.y, w: r.width, h: r.height };
    }));
    const clipped: string[] = [];
    const wrapped: string[] = [];
    for (const sel of [...oneLine, ...noClip]) {
      for (const el of document.querySelectorAll<HTMLElement>(sel)) {
        if (!visible(el) || !el.textContent) continue;
        if (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1) clipped.push(`${sel} "${el.textContent}"`);
        if (!oneLine.includes(sel)) continue;
        const range = document.createRange();
        range.selectNodeContents(el);
        const lines = new Set([...range.getClientRects()].map((r) => Math.round(r.top)));
        if (lines.size > 1) wrapped.push(`${sel} "${el.textContent}"`);
      }
    }
    return { boxes, clipped, wrapped, viewport: { w: innerWidth, h: innerHeight } };
  }, { top: TOP_ITEMS, oneLine: ONE_LINE, noClip: NO_CLIP });
}

function expectClean(r: Report, expected: string[]): void {
  const seen = r.boxes.map((b) => b.sel);
  for (const sel of expected) expect(seen, `${sel} is on screen`).toContain(sel);
  for (const b of r.boxes) {
    expect(b.x, `${b.sel} left edge`).toBeGreaterThanOrEqual(0);
    expect(b.x + b.w, `${b.sel} right edge`).toBeLessThanOrEqual(r.viewport.w + 0.5);
    expect(b.y, `${b.sel} top edge`).toBeGreaterThanOrEqual(0);
  }
  const overlaps: string[] = [];
  for (let i = 0; i < r.boxes.length; i++) {
    for (let j = i + 1; j < r.boxes.length; j++) {
      const a = r.boxes[i];
      const b = r.boxes[j];
      if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) overlaps.push(`${a.sel} × ${b.sel}`);
    }
  }
  expect(overlaps).toEqual([]);
  expect(r.clipped).toEqual([]);
  expect(r.wrapped).toEqual([]);
}

const { defaultBrowserType: _browser, viewport: _viewport, ...phone } = devices['iPhone 13'];

for (const size of PHONES) {
  test.describe(`phone ${size.width}×${size.height}`, () => {
    test.use({ ...phone, viewport: size });

    test('AI match: HUD, weather, call card and banner keep apart', async ({ page }) => {
      await page.goto('/?weather=night');
      await page.getByRole('button', { name: '對戰 AI' }).tap();
      await page.getByTestId('pick-next').tap();
      await page.getByRole('button', { name: /^普通/ }).tap();
      await skipVersus(page, 'tap');
      await expect(page.locator('#score-main')).toContainText('AI・普通');
      await expect(page.locator('#score-sub')).toHaveText('局 0–0');
      await expect(page.getByTestId('weather')).toHaveText('夜晚・螢火蟲');
      expectClean(await measure(page), ['.score', '.meters', '#pause-btn', '#weather-tag']);
      await raiseNotices(page);
      expectClean(await measure(page), ['.score', '.meters', '#pause-btn', '#weather-tag', '#net-banner', '#callcard']);
    });

    test('practice: both score lines show in full', async ({ page }) => {
      await page.goto('/');
      await page.getByRole('button', { name: '發球機練習' }).tap();
      await expect(page.locator('#score-main')).toContainText('練習');
      await expect(page.locator('#score-sub')).toContainText('最佳');
      await raiseNotices(page);
      expectClean(await measure(page), ['.score', '.meters', '#pause-btn', '#weather-tag', '#net-banner', '#callcard']);
    });

    test('tutorial: coach card sits below the HUD and the weather tag', async ({ page }) => {
      await page.goto('/');
      await page.getByRole('button', { name: '教學' }).tap();
      await expect(page.getByTestId('tutorial')).toBeVisible();
      await raiseNotices(page);
      expectClean(await measure(page), ['.score', '.meters', '#pause-btn', '#weather-tag', '#coach', '#callcard']);
    });

    test('online end of game: 12-character name, double-digit score and latency fit', async ({ page }) => {
      await page.goto('/');
      await page.evaluate(() => {
        document.getElementById('menu')!.hidden = true;
        document.getElementById('hud')!.hidden = false;
        document.getElementById('pause-btn')!.hidden = true;
        const ping = document.getElementById('ping')!;
        ping.hidden = false;
        ping.textContent = '延遲 999 ms';
        document.getElementById('score-points')!.textContent = '你 10 : 11';
        document.getElementById('score-who')!.textContent = 'ＷＷＷＷＷＷＷＷＷＷＷＷ';
        document.getElementById('score-sub')!.textContent = '局 2–2';
      });
      await raiseNotices(page);
      expectClean(await measure(page), ['.score', '.meters', '#ping', '#weather-tag', '#net-banner', '#callcard']);
    });
  });
}
