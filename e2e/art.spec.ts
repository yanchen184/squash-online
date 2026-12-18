import { expect, test, type Page } from '@playwright/test';
import { skipVersus } from './versus';

interface ArtProbe { ready: boolean; states: (string | null)[]; requested: (string | null)[]; court: string; character: string; characters: string[]; sprites: string[] }

const probe = (page: Page): Promise<ArtProbe> =>
  page.evaluate(() => (window as unknown as { __wallrallyArt: ArtProbe }).__wallrallyArt);

const RUNS = [
  { court: 'club', character: 'xiaobai', opponent: 'dada' },
  { court: 'glass', character: 'jimmy', opponent: 'baobo' },
] as const;

for (const { court, character, opponent } of RUNS) {
  test(`art: ${court} court, ${character} vs ${opponent} reaches a swing without console errors`, async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push(e.message));
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto(`/?autopilot&speed=2&court=${court}&player=${character}&opponent=${opponent}`);
    await page.getByRole('button', { name: '對戰 AI' }).click();
    await page.getByTestId('pick-next').click();
    await page.getByRole('button', { name: /^普通/ }).click();
    await skipVersus(page);
    await expect.poll(async () => (await probe(page)).ready, { timeout: 30_000 }).toBe(true);
    expect(await probe(page)).toMatchObject({ court, character, characters: [character, opponent] });
    // 還沒交揮拍幀的角色畫面會退回同角色的其他狀態，所以看動畫邏輯要求的狀態
    await expect.poll(async () => (await probe(page)).requested.some((s) => s?.startsWith('swing_')), { timeout: 60_000 }).toBe(true);
    expect((await probe(page)).states.every((s) => s !== null)).toBe(true);
    await page.screenshot({ path: `docs/images/art-${court}-${character}.png` });
    expect(errors).toEqual([]);
  });
}

test('art: court setting and picked character persist', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '設定' }).click();
  await page.locator('#set-court').selectOption('glass');
  await page.locator('#settings [data-go="menu"]').click();
  await page.getByRole('button', { name: '對戰 AI' }).click();
  await page.getByTestId('pick-baobo').click();
  await page.reload();
  await page.getByRole('button', { name: '對戰 AI' }).click();
  await expect(page.getByTestId('pick-baobo')).toHaveAttribute('aria-checked', 'true');
  expect(await probe(page)).toMatchObject({ court: 'glass', character: 'baobo' });
});
