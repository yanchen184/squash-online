import { expect, test, type Page } from '@playwright/test';
import { skipVersus } from './versus';

/** Sim input bits, as in src/sim/input.ts. */
const HOLD: [bit: number, key: string][] = [
  [1, 'ArrowUp'],
  [2, 'ArrowDown'],
  [4, 'ArrowLeft'],
  [8, 'ArrowRight'],
  [1024, 'ShiftLeft'],
];
/** Shot keys: drive, drop, lob, kill, boast, reverse boast. */
const PRESS: [bit: number, key: string][] = [
  [16, 'KeyJ'],
  [32, 'KeyK'],
  [64, 'KeyL'],
  [128, 'KeyI'],
  [256, 'KeyU'],
  [512, 'KeyO'],
];
const SHOT_BITS = PRESS.reduce((a, [bit]) => a | bit, 0);
const IN_LUNGE = 2048;
const IN_DIVE = 4096;

/**
 * Resolves on the first animation frame where the pilot's bits differ from `prev`, or with null once the
 * result screen is up, so key events follow the hint within one frame plus one round trip.
 */
const nextHint = (page: Page, prev: number): Promise<number | null> =>
  page.evaluate(
    (last) =>
      new Promise<number | null>((resolve) => {
        const check = (): void => {
          if (document.querySelector<HTMLElement>('[data-testid="result"]')?.checkVisibility()) return resolve(null);
          const bits = (window as unknown as { __wallrallyHint: () => number }).__wallrallyHint();
          if (bits !== last) return resolve(bits);
          requestAnimationFrame(check);
        };
        check();
      }),
    prev,
  );

/**
 * Plays a whole match with real key presses. The human-proxy AI's choice (`?touchpilot`) says which arrows to
 * hold and which shot, lunge or dive key to press; the keyboard is the only input the match receives.
 */
async function playByKeys(page: Page, timeoutMs: number): Promise<{ swings: number; lunges: number; dives: number }> {
  const held = new Set<string>();
  const end = Date.now() + timeoutMs;
  const count = { swings: 0, lunges: 0, dives: 0 };
  let bits = -1;
  let prev = 0;
  while (Date.now() < end) {
    const next = await nextHint(page, bits);
    if (next === null) break;
    bits = next;
    for (const [bit, key] of HOLD) {
      const want = (bits & bit) !== 0;
      if (want && !held.has(key)) { await page.keyboard.down(key); held.add(key); }
      if (!want && held.has(key)) { await page.keyboard.up(key); held.delete(key); }
    }
    const rising = bits & ~prev;
    if (rising & IN_DIVE) {
      await page.keyboard.press('Space');
      await page.keyboard.press('Space');
      count.dives++;
    } else if (rising & IN_LUNGE) {
      await page.keyboard.press('Space');
      count.lunges++;
    }
    const shot = PRESS.find(([bit]) => rising & bit);
    if (shot) { await page.keyboard.press(shot[1]); count.swings++; }
    prev = bits & (SHOT_BITS | IN_LUNGE | IN_DIVE);
  }
  for (const key of held) await page.keyboard.up(key);
  return count;
}

test('desktop keyboard: a whole match versus AI played with arrows, shot keys, Shift and Space', async ({ page }) => {
  test.setTimeout(900_000);
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/?touchpilot');
  await expect(async () => {
    await page.getByRole('button', { name: '對戰 AI' }).click();
    await page.getByTestId('pick-next').click();
    await expect(page.getByTestId('difficulty')).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
  await page.getByRole('button', { name: /^簡單/ }).click();
  await skipVersus(page);
  await expect(page.getByTestId('score')).toContainText('AI・簡單');
  await expect(page.locator('#touch')).toBeHidden();

  const result = page.getByTestId('result');
  const { swings, lunges, dives } = await playByKeys(page, 840_000);
  await expect(result).toBeVisible();
  console.log(`keyboard swings: ${swings}, lunge presses: ${lunges}, dive double-taps: ${dives}`);
  const shots = await Promise.all(['直線', '斜線', '短球', '高球', '殺球', '反角', '逆反角', '救球'].map(async (k) => Number(await page.locator(`[data-stat="${k}"]`).textContent())));
  const contacts = shots.reduce((a, b) => a + b, 0);
  console.log(`keyboard contacts: ${contacts}`);
  expect(contacts).toBeGreaterThanOrEqual(5);
  expect(contacts).toBeLessThanOrEqual(swings);
  expect(Number(await page.locator('[data-stat="回合數"]').textContent())).toBeGreaterThan(10);
  await page.screenshot({ path: 'docs/images/keyboard-result-1440.png' });
  expect(errors).toEqual([]);
});
