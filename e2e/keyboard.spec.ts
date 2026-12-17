import { expect, test, type Page } from '@playwright/test';

/** Sim input bits, as in src/sim/input.ts. */
const KEYS: [bit: number, key: string][] = [
  [1, 'ArrowUp'],
  [2, 'ArrowDown'],
  [4, 'ArrowLeft'],
  [8, 'ArrowRight'],
];
const IN_SWING = 16;

interface Hint {
  /** Movement bits the pilot holds on this frame. */
  move: number;
  /** True once per swing the pilot started since the last hint, even if it began and ended between reads. */
  swing: boolean;
}

/**
 * Watches the pilot's choice on every animation frame inside the page and latches each swing it starts,
 * so a swing shorter than the driver's round trip is still pressed.
 */
const watchPilot = (page: Page): Promise<void> =>
  page.evaluate((swingBit) => {
    const w = window as unknown as { __wallrallyHint: () => number; __pilotWatch?: { swings: number; last: number } };
    if (w.__pilotWatch) return;
    const watch = { swings: 0, last: 0 };
    w.__pilotWatch = watch;
    const frame = (): void => {
      const bits = w.__wallrallyHint();
      if (bits & swingBit && !(watch.last & swingBit)) watch.swings += 1;
      watch.last = bits;
      requestAnimationFrame(frame);
    };
    frame();
  }, IN_SWING);

/**
 * Resolves on the first animation frame where the pilot's movement differs from `prevMove` or a swing is
 * pending, or with null once the result screen is up.
 */
const nextHint = (page: Page, prevMove: number): Promise<Hint | null> =>
  page.evaluate(
    ({ last, swingBit }) =>
      new Promise<Hint | null>((resolve) => {
        const w = window as unknown as { __wallrallyHint: () => number; __pilotWatch: { swings: number } };
        const check = (): void => {
          if (document.querySelector<HTMLElement>('[data-testid="result"]')?.checkVisibility()) return resolve(null);
          const move = w.__wallrallyHint() & ~swingBit;
          const swing = w.__pilotWatch.swings > 0;
          if (swing) w.__pilotWatch.swings -= 1;
          if (move !== last || swing) return resolve({ move, swing });
          requestAnimationFrame(check);
        };
        check();
      }),
    { last: prevMove, swingBit: IN_SWING },
  );

/**
 * Plays a whole match with real key presses. The human-proxy AI's choice (`?touchpilot`) says which arrows to
 * hold and when to press Space; the keyboard is the only input the match receives.
 */
async function playByKeys(page: Page, timeoutMs: number): Promise<number> {
  const held = new Set<string>();
  const end = Date.now() + timeoutMs;
  let swings = 0;
  let move = -1;
  await watchPilot(page);
  while (Date.now() < end) {
    const next = await nextHint(page, move);
    if (next === null) break;
    move = next.move;
    for (const [bit, key] of KEYS) {
      const want = (move & bit) !== 0;
      if (want && !held.has(key)) { await page.keyboard.down(key); held.add(key); }
      if (!want && held.has(key)) { await page.keyboard.up(key); held.delete(key); }
    }
    if (next.swing) { await page.keyboard.press('Space'); swings++; }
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
  const swings = await playByKeys(page, 840_000);
  await expect(result).toBeVisible();
  console.log(`keyboard swings: ${swings}`);
  expect(swings).toBeGreaterThan(20);
  expect(Number(await page.locator('[data-stat="回合數"]').textContent())).toBeGreaterThan(10);
  await page.screenshot({ path: 'docs/images/keyboard-result-1440.png' });
  expect(errors).toEqual([]);
});
