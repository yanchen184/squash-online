import { devices, expect, test, type Page } from '@playwright/test';

/** Shows the referee call card and the network banner together and returns both boxes. */
async function overlayBoxes(page: Page) {
  await page.goto('/');
  await page.evaluate(() => {
    const show = (id: string, text?: string) => {
      const el = document.getElementById(id)!;
      el.hidden = false;
      if (text) el.textContent = text;
    };
    document.getElementById('menu')!.hidden = true;
    show('callcard');
    show('call-title', 'Let');
    show('call-detail', '擋到對手揮拍路線，重打這一分');
    show('net-banner', '對手斷線，等待重新連線… 28 秒');
  });
  const call = (await page.locator('#callcard').boundingBox())!;
  const banner = (await page.locator('#net-banner').boundingBox())!;
  return { call, banner };
}

function overlaps(a: { y: number; height: number }, b: { y: number; height: number }): boolean {
  return a.y < b.y + b.height && b.y < a.y + a.height;
}

test('network banner stays clear of the referee call card on desktop', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const { call, banner } = await overlayBoxes(page);
  expect(overlaps(call, banner)).toBe(false);
});

for (const name of ['iPhone 13', 'iPhone 13 landscape'] as const) {
  test.describe(name, () => {
    const { defaultBrowserType: _browser, ...device } = devices[name];
    test.use(device);
    test('network banner stays clear of the referee call card', async ({ page }) => {
      const { call, banner } = await overlayBoxes(page);
      expect(await page.evaluate(() => document.documentElement.dataset.scheme)).toBe('touch');
      expect(overlaps(call, banner)).toBe(false);
    });
  });
}
