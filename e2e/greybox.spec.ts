import { expect, test, type Page } from '@playwright/test';
import { skipVersus } from './versus';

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

async function insideViewport(page: Page, testId: string): Promise<void> {
  const box = (await page.getByTestId(testId).boundingBox())!;
  const vp = page.viewportSize()!;
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(vp.height);
}

test('desktop: normal match with the human proxy to the result, pause and rematch', async ({ page }) => {
  const errors = trackErrors(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/?autopilot&speed=8');
  await expect(page.getByTestId('menu')).toBeVisible();
  await noScroll(page);
  await page.screenshot({ path: 'docs/images/menu-1440.png' });

  await page.getByRole('button', { name: '對戰 AI' }).click();

  await page.getByTestId('pick-next').click();
  await expect(page.getByTestId('difficulty')).toBeVisible();
  await insideViewport(page, 'difficulty');
  await page.screenshot({ path: 'docs/images/difficulty-1440.png' });
  await page.getByRole('button', { name: /^普通/ }).click();
  await skipVersus(page);
  await expect(page.getByTestId('score')).toContainText('AI・普通');
  await page.waitForTimeout(1500);
  await noScroll(page);
  await page.screenshot({ path: 'docs/images/match-1440.png' });

  await page.keyboard.press('Escape');
  await expect(page.getByTestId('pause')).toBeVisible();
  const frozen = await page.getByTestId('score').textContent();
  await page.waitForTimeout(1500);
  expect(await page.getByTestId('score').textContent()).toBe(frozen);
  await page.screenshot({ path: 'docs/images/pause-1440.png' });
  await page.getByRole('button', { name: '繼續' }).click();
  await expect(page.getByTestId('pause')).toBeHidden();

  await expect(page.getByTestId('result')).toBeVisible({ timeout: 170_000 });
  await insideViewport(page, 'result');
  const games = (await page.locator('#result-score').textContent())!.match(/(\d+) : (\d+)/)!;
  const youWon = Number(games[1]) > Number(games[2]);
  await expect(page.locator('#result-title')).toHaveText(youWon ? '你贏了' : '你輸了');
  await expect(page.locator('#result-title')).toHaveAttribute('data-winner', youWon ? 'you' : 'ai');
  const longest = Number((await page.locator('[data-stat="最長回合"]').textContent())!.match(/\d+/)![0]);
  expect(longest).toBeGreaterThanOrEqual(4);
  expect(Number(await page.locator('[data-stat="回合數"]').textContent())).toBeGreaterThan(10);
  await noScroll(page);
  await page.screenshot({ path: 'docs/images/result-1440.png' });

  await page.getByRole('button', { name: '再來一場' }).click();
  await expect(page.getByTestId('result')).toBeHidden();
  await expect(page.getByTestId('score')).toContainText(/你 0 : [01] AI・普通　局 0–0/);
  expect(errors).toEqual([]);
});

test('desktop: tutorial completes all seven lessons', async ({ page }) => {
  const errors = trackErrors(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/?autopilot&speed=4');
  await page.getByRole('button', { name: '教學' }).click();
  await expect(page.getByTestId('tutorial')).toContainText('移動與擊球');
  await page.waitForTimeout(1200);
  await page.screenshot({ path: 'docs/images/tutorial-1440.png' });
  for (const title of ['六種球路', '變化球', '弓步與飛撲', '五種發球', '讓位', '計分與 Let']) {
    await expect(page.getByTestId('tutorial')).toContainText(title, { timeout: 90_000 });
  }
  await expect(page.getByTestId('call')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('call')).toContainText('Let 重打');
  await page.screenshot({ path: 'docs/images/let-call-1440.png' });
  await expect(page.getByTestId('tutorial-done')).toBeVisible({ timeout: 60_000 });
  await noScroll(page);
  expect(errors).toEqual([]);
});

test('tutorial lessons can be skipped', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '教學' }).click();
  for (let i = 0; i < 7; i++) await page.getByRole('button', { name: '跳過這段' }).click();
  await expect(page.getByTestId('tutorial-done')).toBeVisible({ timeout: 10_000 });
});

test('mobile width: menu, settings and practice fit', async ({ page }) => {
  const errors = trackErrors(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await noScroll(page);
  for (const b of await page.locator('#menu button').all()) {
    expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  await page.screenshot({ path: 'docs/images/menu-390.png' });
  await page.getByRole('button', { name: '設定' }).click();
  await insideViewport(page, 'settings');
  await page.getByRole('switch', { name: /減少動態/ }).check();
  await page.screenshot({ path: 'docs/images/settings-390.png' });
  await page.reload();
  await page.getByRole('button', { name: '設定' }).click();
  await expect(page.getByRole('switch', { name: /減少動態/ })).toBeChecked();
  await page.getByRole('button', { name: '返回' }).click();
  await page.getByRole('button', { name: '對戰 AI' }).click();
  await page.getByTestId('pick-next').click();
  await insideViewport(page, 'difficulty');
  await page.getByRole('button', { name: '返回' }).click();
  await expect(page.getByTestId('pick')).toBeVisible();
  await page.getByRole('button', { name: '返回' }).click();
  await page.getByRole('button', { name: '發球機練習' }).click();
  await expect(page.getByTestId('score')).toContainText('練習');
  await page.waitForTimeout(1500);
  await noScroll(page);
  await page.screenshot({ path: 'docs/images/practice-390.png' });
  await page.getByRole('button', { name: '暫停' }).click();
  await page.getByRole('button', { name: '回選單' }).first().click();
  await expect(page.getByTestId('menu')).toBeVisible();
  expect(errors).toEqual([]);
});
