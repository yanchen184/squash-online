import { devices, expect, test, type Page } from '@playwright/test';
import { skipVersus } from './versus';

interface ArtProbe { characters: string[]; sprites: string[] }

const probe = (page: Page): Promise<ArtProbe> =>
  page.evaluate(() => (window as unknown as { __wallrallyArt: ArtProbe }).__wallrallyArt);

const ROSTER = ['baobo', 'dada', 'jimmy', 'xiaobai'];
const STYLE: Record<string, string> = { baobo: 'speed', dada: 'allround', jimmy: 'control', xiaobai: 'power' };

const styles = (page: Page): Promise<string[] | undefined> =>
  page.evaluate(() => (window as unknown as { __wallrally: { players(): { style: string }[] | null } }).__wallrally.players()?.map((q) => q.style));

async function cardsInside(page: Page): Promise<void> {
  const vp = page.viewportSize()!;
  for (const id of ROSTER) {
    const box = (await page.getByTestId(`pick-${id}`).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(vp.width + 0.5);
    expect(box.y + box.height).toBeLessThanOrEqual(vp.height + 0.5);
  }
  const next = (await page.getByTestId('pick-next').boundingBox())!;
  expect(next.y + next.height).toBeLessThanOrEqual(vp.height + 0.5);
}

async function pickAndPlay(page: Page, id: string, act: 'click' | 'tap'): Promise<void> {
  const card = page.getByTestId(`pick-${id}`);
  await card[act]();
  await expect(card).toHaveAttribute('aria-checked', 'true');
  for (const other of ROSTER.filter((o) => o !== id)) await expect(page.getByTestId(`pick-${other}`)).toHaveAttribute('aria-checked', 'false');
  await page.getByTestId('pick-next')[act]();
  await page.getByRole('button', { name: /^普通/ })[act]();
  await skipVersus(page);
  await expect.poll(async () => (await probe(page)).characters[0]).toBe(id);
  const { characters } = await probe(page);
  expect(ROSTER).toContain(characters[1]);
  expect(characters[1]).not.toBe(id);
  await expect.poll(() => styles(page)).toEqual([STYLE[id], STYLE[characters[1]!]]);
}

test('pick: desktop shows four characters with name and style, chosen one plays', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?autopilot');
  await page.getByRole('button', { name: '對戰 AI' }).click();
  await expect(page.getByTestId('pick')).toBeVisible();
  for (const [id, name, style] of [['baobo', '包柏', '速度型'], ['dada', '達達', '全能型'], ['jimmy', '吉米', '控球型'], ['xiaobai', '小白', '力量型']]) {
    await expect(page.getByTestId(`pick-${id}`)).toContainText(name);
    await expect(page.getByTestId(`pick-${id}`)).toContainText(style);
  }
  await cardsInside(page);
  await page.screenshot({ path: 'docs/images/pick-1280.png' });
  await page.getByTestId('pick-dada').focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('pick-jimmy')).toHaveAttribute('aria-checked', 'true');
  await pickAndPlay(page, 'xiaobai', 'click');
});

for (const [name, landscape] of [['portrait', false], ['landscape', true]] as const) {
  test.describe(`pick: phone ${name}`, () => {
    const { defaultBrowserType: _browser, ...device } = devices[landscape ? 'Pixel 7 landscape' : 'Pixel 7'];
    test.use(device);

    test('cards fit and tapping picks a character', async ({ page }) => {
      await page.goto('/?autopilot');
      await page.getByRole('button', { name: '對戰 AI' }).tap();
      await expect(page.getByTestId('pick')).toBeVisible();
      await cardsInside(page);
      await page.screenshot({ path: `docs/images/pick-pixel7-${name}.png` });
      await pickAndPlay(page, 'baobo', 'tap');
    });
  });
}
