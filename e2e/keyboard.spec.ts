import { expect, test, type Page } from '@playwright/test';

/** Sim input bits, as in src/sim/input.ts. */
const KEYS: [bit: number, key: string][] = [
  [1, 'ArrowUp'],
  [2, 'ArrowDown'],
  [4, 'ArrowLeft'],
  [8, 'ArrowRight'],
];
const IN_SWING = 16;

const hint = (page: Page): Promise<number> => page.evaluate(() => (window as unknown as { __wallrallyHint: () => number }).__wallrallyHint());

/**
 * Plays a whole match with real key presses. The human-proxy AI's choice (`?touchpilot`) says which arrows to
 * hold and when to press Space; the keyboard is the only input the match receives.
 */
async function playByKeys(page: Page, done: () => Promise<boolean>, timeoutMs: number): Promise<number> {
  const held = new Set<string>();
  const end = Date.now() + timeoutMs;
  let swings = 0;
  let swingDown = false;
  while (Date.now() < end) {
    if (await done()) break;
    const bits = await hint(page);
    for (const [bit, key] of KEYS) {
      const want = (bits & bit) !== 0;
      if (want && !held.has(key)) { await page.keyboard.down(key); held.add(key); }
      if (!want && held.has(key)) { await page.keyboard.up(key); held.delete(key); }
    }
    const swing = (bits & IN_SWING) !== 0;
    if (swing && !swingDown) { await page.keyboard.press('Space'); swings++; }
    swingDown = swing;
  }
  for (const key of held) await page.keyboard.up(key);
  return swings;
}

test('desktop keyboard: a whole match versus AI played with arrow keys and Space', async ({ page }) => {
  test.setTimeout(900_000);
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/?touchpilot');
  await page.getByRole('button', { name: '對戰 AI' }).click();
  await page.getByRole('button', { name: /^簡單/ }).click();
  await expect(page.getByTestId('score')).toContainText('AI・簡單');
  await expect(page.locator('#touch')).toBeHidden();

  const result = page.getByTestId('result');
  const swings = await playByKeys(page, () => result.isVisible(), 840_000);
  await expect(result).toBeVisible();
  console.log(`keyboard swings: ${swings}`);
  expect(swings).toBeGreaterThan(20);
  expect(Number(await page.locator('[data-stat="回合數"]').textContent())).toBeGreaterThan(10);
  await page.screenshot({ path: 'docs/images/keyboard-result-1440.png' });
  expect(errors).toEqual([]);
});
