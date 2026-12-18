import { expect, test, type Page } from '@playwright/test';
import { skipVersus } from './versus';

interface WeatherProbe { weather: string; court: string; particles: number }

const weather = (page: Page): Promise<WeatherProbe | null> =>
  page.evaluate(() => (window as unknown as { __wallrally: { weather(): WeatherProbe | null } }).__wallrally.weather());

test('weather: a chosen weather is applied and announced once at match start', async ({ page }) => {
  await page.goto('/?autopilot&court=glass&weather=sakura');
  await page.getByRole('button', { name: '對戰 AI' }).click();
  await page.getByTestId('pick-next').click();
  await page.getByRole('button', { name: /^普通/ }).click();
  await skipVersus(page);
  await expect(page.getByTestId('weather')).toHaveText('櫻花');
  await expect.poll(async () => (await weather(page))?.weather, { timeout: 30_000 }).toBe('sakura');
  expect(await weather(page)).toMatchObject({ court: 'glass' });
  expect((await weather(page))!.particles).toBeGreaterThan(0);
  await expect(page.getByTestId('weather')).toBeHidden({ timeout: 5_000 });
});

test('weather: the club court shows no outdoor particles', async ({ page }) => {
  await page.goto('/?autopilot&court=club&weather=snow');
  await page.getByRole('button', { name: '對戰 AI' }).click();
  await page.getByTestId('pick-next').click();
  await page.getByRole('button', { name: /^普通/ }).click();
  await skipVersus(page);
  await expect.poll(async () => (await weather(page))?.weather, { timeout: 30_000 }).toBe('snow');
  expect(await weather(page)).toMatchObject({ court: 'club', particles: 0 });
});

test('weather: the setting persists and random resolves to one of six', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '設定' }).click();
  await expect(page.locator('#set-weather')).toHaveValue('random');
  await page.locator('#set-weather').selectOption('night');
  await page.reload();
  await page.getByRole('button', { name: '設定' }).click();
  await expect(page.locator('#set-weather')).toHaveValue('night');
  await page.locator('#set-weather').selectOption('random');
  await page.goto('/?autopilot');
  await page.getByRole('button', { name: '對戰 AI' }).click();
  await page.getByTestId('pick-next').click();
  await page.getByRole('button', { name: /^普通/ }).click();
  await skipVersus(page);
  await expect.poll(async () => (await weather(page))?.weather, { timeout: 30_000 }).toMatch(/^(clear|dusk|night|sakura|snow|aurora)$/);
});
