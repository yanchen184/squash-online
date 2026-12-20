import { expect, test, type Page } from '@playwright/test';
import { skipVersus } from './versus';

interface ImpactItem { kind: string; stopMs: number; shake: number; shakeMs: number }
interface ShownBall { frozen: boolean; shakeX: number; shakeY: number }
interface Probe { impacts(): ImpactItem[]; shownBall(): ShownBall[] }

const probe = <T>(page: Page, fn: (p: Probe) => T): Promise<T> =>
  page.evaluate(`(${fn.toString()})(window.__wallrally)`) as Promise<T>;

async function startMatch(page: Page): Promise<void> {
  await page.goto('/?autopilot');
  await page.getByRole('button', { name: '對戰 AI' }).click();
  await page.getByTestId('pick-next').click();
  await page.getByRole('button', { name: /^普通/ }).click();
  await skipVersus(page);
}

test('impact: hard hits freeze the picture and shake the camera', async ({ page }) => {
  await startMatch(page);
  await expect.poll(() => probe(page, (p) => p.impacts().filter((i) => i.shake > 0).length), { timeout: 60_000 }).toBeGreaterThan(0);
  const impacts = await probe(page, (p) => p.impacts());
  expect(impacts.some((i) => i.stopMs > 0)).toBe(true);
  expect(impacts.every((i) => i.shake <= 0.08 && i.stopMs <= 117)).toBe(true);
  await expect.poll(() => probe(page, (p) => p.shownBall().some((b) => b.frozen)), { timeout: 30_000 }).toBe(true);
});

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });
  test('impact: prefers-reduced-motion never shakes the camera', async ({ page }) => {
    await startMatch(page);
    await expect.poll(() => probe(page, (p) => p.impacts().length), { timeout: 60_000 }).toBeGreaterThan(2);
    const impacts = await probe(page, (p) => p.impacts());
    expect(impacts.every((i) => i.shake === 0)).toBe(true);
    expect(impacts.every((i) => i.stopMs <= 50)).toBe(true);
    const frames = await probe(page, (p) => p.shownBall());
    expect(frames.length).toBeGreaterThan(30);
    expect(frames.every((b) => b.shakeX === 0 && b.shakeY === 0)).toBe(true);
  });
});
