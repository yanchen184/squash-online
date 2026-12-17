import { expect, test, type Page } from '@playwright/test';

function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
}

async function noScroll(page: Page): Promise<void> {
  const o = await page.evaluate(() => ({
    h: document.documentElement.scrollWidth > window.innerWidth,
    v: document.documentElement.scrollHeight > window.innerHeight,
  }));
  expect(o).toEqual({ h: false, v: false });
}

test('desktop: menu, a full match against the AI to the result title', async ({ page }) => {
  const errors = trackErrors(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/?autopilot&speed=8');
  await expect(page.getByTestId('menu')).toBeVisible();
  await noScroll(page);
  await page.screenshot({ path: 'docs/images/menu-1440.png' });
  await page.getByRole('button', { name: '對戰簡易 AI' }).click();
  await expect(page.getByTestId('score')).toContainText('你');
  await page.waitForTimeout(1500);
  await noScroll(page);
  await page.screenshot({ path: 'docs/images/match-1440.png' });
  await expect(page.getByTestId('result')).toBeVisible({ timeout: 150_000 });
  await expect(page.locator('#result-title')).toHaveText(/你贏了|你輸了/);
  await page.screenshot({ path: 'docs/images/result-1440.png' });
  expect(errors).toEqual([]);
});

test('mobile width: menu fits and practice starts', async ({ page }) => {
  const errors = trackErrors(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await noScroll(page);
  for (const b of await page.locator('#menu button').all()) {
    expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  await page.screenshot({ path: 'docs/images/menu-390.png' });
  await page.getByRole('button', { name: '發球機練習' }).click();
  await expect(page.getByTestId('score')).toContainText('練習');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: 'docs/images/practice-390.png' });
  await page.getByRole('button', { name: '選單' }).click();
  await expect(page.getByTestId('menu')).toBeVisible();
  expect(errors).toEqual([]);
});
