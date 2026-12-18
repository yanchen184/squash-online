import { devices, expect, test, type CDPSession, type Page } from '@playwright/test';
import { skipVersus } from './versus';

/** Sim input bits, as in src/sim/input.ts. */
const IN_FORWARD = 1;
const IN_BACK = 2;
const IN_LEFT = 4;
const IN_RIGHT = 8;
/** Shot bit per `data-shot` button. */
const SHOT_BUTTONS: [bit: number, shot: string][] = [
  [16, 'drive'], [32, 'drop'], [64, 'lob'], [128, 'kill'], [256, 'boast'], [512, 'rboast'], [2048, 'lunge'],
];
const IN_VARIANT = 1024;
const IN_DIVE = 4096;

function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
}

async function center(page: Page, selector: string): Promise<{ x: number; y: number }> {
  const b = (await page.locator(selector).boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}

/** Real multi-finger touch through the Chrome DevTools Protocol: one finger on the stick, another on the buttons. */
class Fingers {
  private readonly points = new Map<number, { x: number; y: number }>();
  constructor(private readonly cdp: CDPSession) {}

  private send(type: 'touchStart' | 'touchMove' | 'touchEnd'): Promise<unknown> {
    const touchPoints = [...this.points].map(([id, p]) => ({ id, x: p.x, y: p.y, radiusX: 8, radiusY: 8, force: 1 }));
    return this.cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  }

  async down(id: number, x: number, y: number): Promise<void> {
    this.points.set(id, { x, y });
    await this.send('touchStart');
  }

  async move(id: number, x: number, y: number): Promise<void> {
    this.points.set(id, { x, y });
    await this.send('touchMove');
  }

  async up(id: number): Promise<void> {
    this.points.delete(id);
    await this.send('touchEnd');
  }
}

const hint = (page: Page): Promise<number> => page.evaluate(() => (window as unknown as { __wallrallyHint: () => number }).__wallrallyHint());

/**
 * Plays with touch only. The human-proxy AI's choice (`?touchpilot`) says where to go and when to swing;
 * this loop turns it into stick drags and swing-button taps.
 */
async function playByTouch(page: Page, until: (swings: number) => Promise<boolean>, timeoutMs: number): Promise<{ swings: number }> {
  const cdp = await page.context().newCDPSession(page);
  const fingers = new Fingers(cdp);
  const vp = page.viewportSize()!;
  const stick = { x: Math.round(vp.width * 0.2), y: Math.round(vp.height * 0.82) };
  const buttons = await Promise.all(SHOT_BUTTONS.map(async ([bit, shot]) => [bit, await center(page, `[data-shot="${shot}"]`)] as const));
  const lunge = buttons.find(([bit]) => bit === 2048)![1];
  const variant = await center(page, '[data-hold="variant"]');
  const reach = 40;
  await fingers.down(0, stick.x, stick.y);
  let swings = 0;
  let tapHeld = false;
  let variantHeld = false;
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline && !(await until(swings))) {
    const bits = await hint(page);
    const dx = (bits & IN_RIGHT ? reach : 0) - (bits & IN_LEFT ? reach : 0);
    const dy = (bits & IN_BACK ? reach : 0) - (bits & IN_FORWARD ? reach : 0);
    await fingers.move(0, stick.x + dx, stick.y + dy);
    const wantVariant = (bits & IN_VARIANT) !== 0;
    if (wantVariant && !variantHeld) await fingers.down(2, variant.x, variant.y);
    if (!wantVariant && variantHeld) await fingers.up(2);
    variantHeld = wantVariant;
    if (tapHeld) {
      await fingers.up(1);
      tapHeld = false;
      continue;
    }
    if (bits & IN_DIVE) {
      await fingers.down(1, lunge.x, lunge.y);
      await fingers.up(1);
      await fingers.down(1, lunge.x, lunge.y);
      tapHeld = true;
      continue;
    }
    const hit = buttons.find(([bit]) => bits & bit);
    if (hit) {
      await fingers.down(1, hit[1].x, hit[1].y);
      tapHeld = true;
      if (hit[0] !== 2048) swings += 1;
    }
  }
  if (tapHeld) await fingers.up(1);
  if (variantHeld) await fingers.up(2);
  await fingers.up(0);
  return { swings };
}

const scoreOf = async (page: Page): Promise<number> => {
  const m = (await page.getByTestId('score').textContent())!.match(/你 (\d+) : (\d+)/);
  return m ? Number(m[1]) + Number(m[2]) : 0;
};

/** The phones the touch controls are checked on, emulated in Chromium (the default browser) so the touch events go through CDP. */
const PHONES = [
  { name: 'iPhone 13 portrait', device: devices['iPhone 13'], shot: 'touch-iphone' },
  { name: 'Pixel 7 portrait', device: devices['Pixel 7'], shot: 'touch-pixel' },
  { name: 'iPhone 13 landscape', device: devices['iPhone 13 landscape'], shot: 'touch-iphone-landscape' },
] as const;

for (const phone of PHONES) {
  test.describe(phone.name, () => {
    const { defaultBrowserType: _browser, ...device } = phone.device;
    test.use(device);

    test('menu to a point played with the stick and shot buttons', async ({ page }) => {
      const errors = trackErrors(page);
      await page.goto('/?touchpilot&controls=advanced');
      await expect(page.getByTestId('menu')).toBeVisible();
      await expect(page.locator('#menu .keys[data-scheme="touch"][data-controls="advanced"]')).toBeVisible();
      await page.screenshot({ path: `docs/images/${phone.shot}-menu.png` });

      await page.getByRole('button', { name: '對戰 AI' }).tap();

      await page.getByTestId('pick-next').tap();
      await page.getByRole('button', { name: /^簡單/ }).tap();
      await skipVersus(page, 'tap');
      await expect(page.getByTestId('touch')).toBeVisible();
      await expect(page.getByTestId('score')).toContainText('你 0 : 0');
      for (const shot of ['抽球', '高球', '殺球', '短球', '反角', '逆反角', '變化（按住）', '弓步（連按兩下飛撲）']) {
        const b = (await page.getByRole('button', { name: shot, exact: true }).boundingBox())!;
        const vp = page.viewportSize()!;
        expect(b.x).toBeGreaterThanOrEqual(0);
        expect(b.x + b.width).toBeLessThanOrEqual(vp.width);
        expect(b.y + b.height).toBeLessThanOrEqual(vp.height);
      }

      let shotTaken = false;
      const result = await playByTouch(page, async (swings) => {
        if (!shotTaken && (await page.getByTestId('score').textContent())?.includes('你 0 : 0')) {
          const active = await page.locator('.stick-base.active').count();
          if (active > 0) {
            await page.screenshot({ path: `docs/images/${phone.shot}-play.png` });
            shotTaken = true;
          }
        }
        return swings > 0 && (await scoreOf(page)) >= 1;
      }, 90_000);
      expect(result.swings).toBeGreaterThan(0);
      expect(await scoreOf(page)).toBeGreaterThanOrEqual(1);
      await page.screenshot({ path: `docs/images/${phone.shot}-point.png` });
      expect(errors).toEqual([]);
    });
  });
}

test.describe('Pixel 7 full match', () => {
  const { defaultBrowserType: _browser, ...device } = devices['Pixel 7'];
  test.use(device);

  test('menu, a whole match versus AI to the result, rematch screen fits', async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto('/?autopilot&speed=8&controls=advanced');
    await page.getByRole('button', { name: '對戰 AI' }).tap();
    await page.getByTestId('pick-next').tap();
    await page.getByRole('button', { name: /^普通/ }).tap();
    await skipVersus(page, 'tap');
    await expect(page.getByTestId('touch')).toBeVisible();
    await expect(page.getByTestId('result')).toBeVisible({ timeout: 170_000 });
    await expect(page.getByTestId('touch')).toBeHidden();
    const box = (await page.getByTestId('result').boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(page.viewportSize()!.height);
    await expect(page.locator('#result-title')).toHaveText(/你贏了|你輸了/);
    await page.screenshot({ path: 'docs/images/touch-pixel-result.png' });
    await page.locator('#result').getByRole('button', { name: '回選單' }).tap();
    await expect(page.getByTestId('menu')).toBeVisible();
    expect(errors).toEqual([]);
  });
});

test.describe('iPhone 13 tutorial and settings', () => {
  const { defaultBrowserType: _browser, ...device } = devices['iPhone 13'];
  test.use(device);

  test('tutorial speaks touch, settings keep the sound and music switches', async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto('/?controls=advanced');
    await page.getByRole('button', { name: '設定' }).tap();
    await page.getByRole('switch', { name: '音樂' }).tap();
    await expect(page.getByRole('switch', { name: '音樂' })).not.toBeChecked();
    await expect(page.getByRole('switch', { name: '音效' })).toBeChecked();
    await page.screenshot({ path: 'docs/images/touch-iphone-settings.png' });
    await page.reload();
    await page.getByRole('button', { name: '設定' }).tap();
    await expect(page.getByRole('switch', { name: '音樂' })).not.toBeChecked();
    await page.getByRole('button', { name: '返回' }).tap();

    await page.getByRole('button', { name: '教學' }).tap();
    await expect(page.getByTestId('tutorial')).toContainText('搖桿');
    await expect(page.getByTestId('touch')).toBeVisible();
    await page.waitForTimeout(800);
    await page.screenshot({ path: 'docs/images/touch-iphone-tutorial.png' });
    for (let i = 0; i < 7; i++) await page.getByRole('button', { name: '跳過這段' }).tap();
    await expect(page.getByTestId('tutorial-done')).toBeVisible({ timeout: 10_000 });
    expect(errors).toEqual([]);
  });
});
