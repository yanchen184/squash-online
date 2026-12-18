import { devices, expect, test, type CDPSession, type Page } from '@playwright/test';
import { skipVersus } from './versus';

/** Touch points go through the Chrome DevTools Protocol so the page sees real touch pointer events; r is the contact radius. */
type Point = { id: number; x: number; y: number; r?: number };
const touch = (cdp: CDPSession, type: 'touchStart' | 'touchMove' | 'touchEnd', pts: Point[]): Promise<unknown> =>
  cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((p) => ({ id: p.id, x: p.x, y: p.y, radiusX: p.r ?? 20, radiusY: p.r ?? 20, force: 1 })) });

const pauseSheet = (page: Page) => page.getByTestId('pause');

async function startMatch(page: Page): Promise<CDPSession> {
  await page.goto('/');
  await page.getByRole('button', { name: '對戰 AI' }).tap();
  await page.getByTestId('pick-next').tap();
  await page.getByRole('button', { name: /^簡單/ }).tap();
  await skipVersus(page);
  await expect(page.getByTestId('score')).toContainText('你 0 : 0');
  return page.context().newCDPSession(page);
}

async function pauseCenter(page: Page): Promise<{ x: number; y: number; box: { x: number; y: number; width: number; height: number } }> {
  const box = (await page.locator('#pause-btn').boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2, box };
}

/** Waits long enough for a click to land, then checks the game is still running. */
async function stillPlaying(page: Page): Promise<void> {
  await page.waitForTimeout(300);
  await expect(pauseSheet(page)).toBeHidden();
}

const { defaultBrowserType: _browser, ...phone } = devices['iPhone 13'];

test.describe('phone 390x844: only a deliberate press pauses', () => {
  test.use({ ...phone, viewport: { width: 390, height: 844 } });

  test('pulls, second fingers, wall taps and taps beside the button never pause; a tap on it does', async ({ page }) => {
    const cdp = await startMatch(page);
    const btn = await pauseCenter(page);

    // A pull from the court released on the pause button.
    const from = { x: 300, y: 660 };
    await touch(cdp, 'touchStart', [{ id: 1, ...from }]);
    for (let i = 1; i <= 8; i++) {
      await touch(cdp, 'touchMove', [{ id: 1, x: from.x + ((btn.x - from.x) * i) / 8, y: from.y + ((btn.y - from.y) * i) / 8 }]);
      await page.waitForTimeout(15);
    }
    await touch(cdp, 'touchEnd', []);
    await stillPlaying(page);

    // A second finger taps the pause button while the first is pulling.
    await touch(cdp, 'touchStart', [{ id: 1, x: 200, y: 660 }]);
    await touch(cdp, 'touchMove', [{ id: 1, x: 200, y: 600 }]);
    await touch(cdp, 'touchStart', [{ id: 1, x: 200, y: 600 }, { id: 2, x: btn.x, y: btn.y }]);
    await touch(cdp, 'touchEnd', [{ id: 1, x: 200, y: 600 }]);
    await touch(cdp, 'touchMove', [{ id: 1, x: 200, y: 540 }]);
    await touch(cdp, 'touchEnd', []);
    await stillPlaying(page);

    // Rapid taps across the front wall.
    for (let i = 0; i < 12; i++) {
      await touch(cdp, 'touchStart', [{ id: 1, x: 120 + i * 15, y: 200 + (i % 3) * 40 }]);
      await touch(cdp, 'touchEnd', []);
      await page.waitForTimeout(40);
    }
    await stillPlaying(page);

    // Fingertip taps just beside the button, which Chromium's touch adjustment sends to the button.
    const { box } = btn;
    for (const [x, y] of [[box.x - 6, btn.y], [box.x - 15, btn.y], [btn.x, box.y + box.height + 6], [box.x - 8, box.y + box.height + 8]]) {
      await touch(cdp, 'touchStart', [{ id: 1, x: x!, y: y! }]);
      await touch(cdp, 'touchEnd', []);
      await stillPlaying(page);
    }

    // A window blur without leaving the page does not pause touch play.
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    await stillPlaying(page);

    // A deliberate tap on the button pauses.
    await touch(cdp, 'touchStart', [{ id: 1, x: btn.x, y: btn.y }]);
    await touch(cdp, 'touchEnd', []);
    await expect(pauseSheet(page)).toBeVisible();
    await page.screenshot({ path: 'docs/images/pause-phone.png' });
    await page.getByRole('button', { name: '繼續' }).tap();
    await expect(pauseSheet(page)).toBeHidden();
  });

  test('leaving the page pauses', async ({ page }) => {
    await startMatch(page);
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect(pauseSheet(page)).toBeVisible();
  });
});

test('desktop: window blur and the pause button still pause', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await page.getByRole('button', { name: '對戰 AI' }).click();
  await page.getByTestId('pick-next').click();
  await page.getByRole('button', { name: /^簡單/ }).click();
  await skipVersus(page);
  await expect(page.getByTestId('score')).toContainText('你 0 : 0');
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await expect(pauseSheet(page)).toBeVisible();
  await page.getByRole('button', { name: '繼續' }).click();
  await expect(pauseSheet(page)).toBeHidden();
  await page.getByRole('button', { name: '暫停' }).click();
  await expect(pauseSheet(page)).toBeVisible();
});
