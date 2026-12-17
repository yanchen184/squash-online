import { expect, test, type Browser, type Page } from '@playwright/test';

/** Online 1v1 against `wrangler dev` (SPEED 8) with the fake lobby from e2e/fake-lobby.mjs. */
const SHOTS = 'docs/images';
const LOBBY_PORT = Number(process.env.E2E_LOBBY_PORT ?? 4319);

interface OnlineInfo {
  code: string | null;
  seat: 0 | 1 | null;
  phase: 'lobby' | 'playing' | 'result' | null;
  status: 'idle' | 'open' | 'retrying' | 'closed';
  rtt: number;
  result: { winner: 0 | 1; reason: 'score' | 'forfeit' } | null;
}

declare global {
  interface Window {
    __wallrally?: { online(): OnlineInfo; drop(): void; weather(): { weather: string } | null; players(): { style: string; stamina: number; staminaMax: number }[] | null };
  }
}

interface Player {
  readonly page: Page;
  readonly errors: string[];
  readonly close: () => Promise<void>;
}

async function signedIn(browser: Browser, id: string, name: string): Promise<Player> {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  await context.addInitScript((user) => localStorage.setItem('fake-lobby-user', JSON.stringify(user)), { id, name });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  return { page, errors, close: () => context.close() };
}

const info = (page: Page) => page.evaluate(() => window.__wallrally!.online());

test('online play needs a lobby login; single-player does not', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('online').click();
  await expect(page.getByTestId('online-status')).toContainText('需要大廳帳號');
  await expect(page.getByTestId('login')).toHaveAttribute('href', new RegExp(`^http://localhost:${LOBBY_PORT}/login\\?returnTo=.*online%3D1`));
  await expect(page.getByTestId('create-room')).toBeHidden();
  await page.screenshot({ path: `${SHOTS}/online-login.png` });
});

test('two signed-in players finish a best-of-three with mirrored results and survive a reconnect', async ({ browser }) => {
  test.setTimeout(600_000);
  const host = await signedIn(browser, 'e2e-host', '房主阿明');
  const guest = await signedIn(browser, 'e2e-guest', '訪客小美');
  try {
    await host.page.goto('/?autopilot&online=1&weather=aurora');
    await expect(host.page.getByTestId('online-status')).toContainText('房主阿明');
    await host.page.getByTestId('create-room').click();
    await expect(host.page.getByTestId('room-code')).toHaveText(/^[A-Z0-9]{4}$/);
    const code = (await info(host.page)).code!;
    await expect(host.page).toHaveURL(new RegExp(`room=${code}`));

    await guest.page.goto('/?autopilot&online=1&weather=snow');
    await guest.page.getByTestId('join-code').fill(code.toLowerCase());
    await guest.page.getByTestId('join-room').click();
    await expect(guest.page.getByTestId('room-code')).toHaveText(code);
    await expect(host.page.getByTestId('seat-1')).toContainText('訪客小美');
    await host.page.getByTestId('room-pick-xiaobai').click();
    await guest.page.getByTestId('room-pick-jimmy').click();
    await expect(host.page.getByTestId('seat-1')).toHaveAttribute('data-character', 'jimmy');
    await expect(guest.page.getByTestId('seat-0')).toHaveAttribute('data-character', 'xiaobai');
    await host.page.screenshot({ path: `${SHOTS}/online-room.png` });

    await host.page.getByTestId('ready').click();
    await guest.page.getByTestId('ready').click();
    for (const p of [host.page, guest.page]) {
      await expect(p.getByTestId('score')).toBeVisible({ timeout: 15_000 });
      await expect(p.getByTestId('ping')).toHaveText(/延遲 \d+ ms/, { timeout: 10_000 });
    }
    expect((await info(host.page)).seat).toBe(0);
    expect((await info(guest.page)).seat).toBe(1);
    for (const p of [host.page, guest.page]) {
      expect(await p.evaluate(() => (window as unknown as { __wallrallyArt: { characters: string[] } }).__wallrallyArt.characters)).toEqual(['xiaobai', 'jimmy']);
      await expect.poll(() => p.evaluate(() => window.__wallrally!.players()?.map((q) => q.style))).toEqual(['power', 'control']);
      expect(await p.evaluate(() => window.__wallrally!.players()?.[0]?.staminaMax)).toBe(115);
      expect(await p.evaluate(() => window.__wallrally!.weather()?.weather)).toBe('aurora');
      await expect(p.getByTestId('weather')).toHaveText('極光');
    }
    await host.page.waitForTimeout(1500);
    await guest.page.screenshot({ path: `${SHOTS}/online-play.png` });

    await guest.page.evaluate(() => window.__wallrally!.drop());
    await expect(host.page.getByTestId('net-banner')).toContainText('對手斷線', { timeout: 5_000 });
    await expect.poll(async () => (await info(guest.page)).status, { timeout: 20_000 }).toBe('open');
    await expect(host.page.getByTestId('net-banner')).toBeHidden({ timeout: 10_000 });
    expect((await info(guest.page)).seat).toBe(1);

    for (const p of [host.page, guest.page]) await expect(p.getByTestId('result')).toBeVisible({ timeout: 480_000 });
    const [a, b] = [await info(host.page), await info(guest.page)];
    expect(a.result).toEqual(b.result);
    expect(a.result?.reason).toBe('score');
    const titles = [await host.page.locator('#result-title').textContent(), await guest.page.locator('#result-title').textContent()];
    expect(new Set(titles)).toEqual(new Set(['你贏了', '你輸了']));
    const scores = [await host.page.locator('#result-score').textContent(), await guest.page.locator('#result-score').textContent()];
    const games = scores.map((s) => s!.match(/(\d) : (\d)/)!.slice(1).map(Number));
    expect(games[0]).toEqual([games[1]![1], games[1]![0]]);
    expect(Math.max(...games[0]!)).toBe(2);
    await host.page.screenshot({ path: `${SHOTS}/online-result-host.png` });
    await guest.page.screenshot({ path: `${SHOTS}/online-result-guest.png` });

    await host.page.getByTestId('rematch').click();
    await guest.page.getByTestId('rematch').click();
    await expect(host.page.getByTestId('room')).toBeVisible();
    expect(host.errors).toEqual([]);
    expect(guest.errors).toEqual([]);
  } finally {
    await host.close();
    await guest.close();
  }
});
