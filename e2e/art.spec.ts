import { expect, test, type Page } from '@playwright/test';

interface ArtProbe { ready: boolean; states: string[]; court: string; character: string }

const probe = (page: Page): Promise<ArtProbe> =>
  page.evaluate(() => (window as unknown as { __wallrallyArt: ArtProbe }).__wallrallyArt);

for (const court of ['club', 'glass'] as const) {
  for (const character of ['kai', 'mira'] as const) {
    test(`art: ${court} court with ${character} reaches a swing without console errors`, async ({ page }) => {
      const errors: string[] = [];
      page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
      page.on('pageerror', (e) => errors.push(e.message));
      await page.setViewportSize({ width: 1280, height: 720 });
      await page.goto(`/?autopilot&speed=2&court=${court}&player=${character}`);
      await page.getByRole('button', { name: '對戰 AI' }).click();
      await page.getByRole('button', { name: /^普通/ }).click();
      await expect.poll(async () => (await probe(page)).ready, { timeout: 30_000 }).toBe(true);
      expect(await probe(page)).toMatchObject({ court, character });
      await expect.poll(async () => (await probe(page)).states.some((s) => s.startsWith('swing_')), { timeout: 60_000 }).toBe(true);
      await page.screenshot({ path: `docs/images/art-${court}-${character}.png` });
      expect(errors).toEqual([]);
    });
  }
}

test('art: settings switch court and character and persist', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '設定' }).click();
  await page.locator('#set-court').selectOption('glass');
  await page.locator('#set-character').selectOption('mira');
  await page.reload();
  await page.getByRole('button', { name: '設定' }).click();
  await expect(page.locator('#set-court')).toHaveValue('glass');
  await expect(page.locator('#set-character')).toHaveValue('mira');
  expect(await probe(page)).toMatchObject({ court: 'glass', character: 'mira' });
});
