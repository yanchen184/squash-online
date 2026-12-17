// Two new lobby accounts play one online best-of-three on production, with a disconnect and reconnect in the middle.
// Usage: node e2e/prod-match.mjs   (BASE_URL, LOBBY_URL and OUT_DIR override https://squash.yanchen.app, https://game.yanchen.app and docs/images/prod)
// PHONE=1 node e2e/prod-match.mjs   plays on two iPhone 13 (portrait, touch) in the simple controls mode; screenshots go to docs/images/prod-phone.
import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { chromium, devices } from '@playwright/test';

const BASE = process.env.BASE_URL ?? 'https://squash.yanchen.app';
const LOBBY = process.env.LOBBY_URL ?? 'https://game.yanchen.app';
const PHONE = Boolean(process.env.PHONE);
const OUT = process.env.OUT_DIR ?? (PHONE ? 'docs/images/prod-phone' : 'docs/images/prod');
const GAME_QUERY = PHONE ? '?autopilot&online=1&controls=simple' : '?autopilot&online=1';
const CARD_URL = 'https://squash.yanchen.app/';
const password = `Test-${randomUUID()}`;
const stamp = Date.now();

const log = (msg) => console.log(`${new Date().toISOString()}  ${msg}`);
const info = (page) => page.evaluate(() => window.__wallrally?.online());
const lineup = (page) => page.evaluate(() => ({ characters: window.__wallrallyArt?.characters, players: window.__wallrally?.players() }));
const PICKS = ['baobo', 'dada'];
const STYLES = ['speed', 'allround'];
const mask = (page) => [page.locator('#online-status'), page.locator('#account'), page.locator('input[name=email]'), page.locator('input[name=password]')];
const shot = (page, name) => page.screenshot({ path: `${OUT}/${name}.png`, mask: mask(page) });

async function until(fn, ok, timeoutMs, label) {
  const end = Date.now() + timeoutMs;
  for (;;) {
    const value = await fn();
    if (ok(value)) return value;
    if (Date.now() > end) throw new Error(`timeout: ${label} (last ${JSON.stringify(value)})`);
    await new Promise((r) => setTimeout(r, 250));
  }
}

async function player(browser, tag, name) {
  const { defaultBrowserType: _browser, ...phone } = devices['iPhone 13'];
  const context = await browser.newContext(PHONE ? { ...phone, locale: 'zh-TW' } : { viewport: { width: 1280, height: 720 }, locale: 'zh-TW' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`${LOBBY}/login.html?mode=register`);
  const form = page.locator('#form-register');
  await form.locator('[name=name]').fill(name);
  await form.locator('[name=email]').fill(`squash-${tag}-${stamp}@example.com`);
  await form.locator('[name=password]').fill(password);
  await form.locator('button[type=submit]').click();
  await page.waitForURL(`${LOBBY}/`);
  log(`${tag}: registered and signed in to the lobby`);
  return { page, errors, close: () => context.close() };
}

async function fromLobbyCard(page) {
  await page.goto(`${LOBBY}/`);
  const play = page.locator('a.btn-play[data-game="squash-online"]').first();
  await play.scrollIntoViewIfNeeded();
  const [tab] = await Promise.all([page.context().waitForEvent('page'), play.click()]);
  await tab.waitForLoadState('load');
  if (tab.url() !== CARD_URL) throw new Error(`lobby card opened ${tab.url()}`);
  return tab;
}

await mkdir(OUT, { recursive: true });
const browser = await chromium.launch();
const host = await player(browser, 'host', '正式測試房主');
const guest = await player(browser, 'guest', '正式測試訪客');
try {
  await shot(host.page, 'lobby');
  const hostTab = await fromLobbyCard(host.page);
  const guestTab = await fromLobbyCard(guest.page);
  log(`both lobby cards opened ${CARD_URL}`);
  for (const tab of [hostTab, guestTab]) tab.on('pageerror', (e) => host.errors.push(String(e)));

  await hostTab.goto(`${BASE}/${GAME_QUERY}`);
  await until(() => hostTab.getByTestId('create-room').isVisible(), Boolean, 15_000, 'host signed in on game');
  await hostTab.getByTestId('create-room').click();
  const code = (await until(() => info(hostTab), (v) => /^[A-Z0-9]{4}$/.test(v?.code ?? ''), 15_000, 'room code')).code;
  log(`room ${code} created`);

  await guestTab.goto(`${BASE}/${GAME_QUERY}`);
  await until(() => guestTab.getByTestId('join-code').isVisible(), Boolean, 15_000, 'guest signed in on game');
  await guestTab.getByTestId('join-code').fill(code);
  await guestTab.getByTestId('join-room').click();
  await until(() => hostTab.getByTestId('seat-1').textContent(), (t) => t?.includes('正式測試訪客'), 15_000, 'guest on host seat list');
  await hostTab.getByTestId(`room-pick-${PICKS[0]}`).click();
  await guestTab.getByTestId(`room-pick-${PICKS[1]}`).click();
  await until(() => hostTab.getByTestId('seat-1').getAttribute('data-character'), (c) => c === PICKS[1], 10_000, 'host sees guest pick');
  await until(() => guestTab.getByTestId('seat-0').getAttribute('data-character'), (c) => c === PICKS[0], 10_000, 'guest sees host pick');
  log(`picks synced: host ${PICKS[0]}, guest ${PICKS[1]}`);
  await shot(hostTab, 'room');

  await hostTab.getByTestId('ready').click();
  await guestTab.getByTestId('ready').click();
  for (const p of [hostTab, guestTab]) {
    await until(() => p.getByTestId('ping').textContent(), (t) => /延遲 \d+ ms/.test(t ?? ''), 20_000, 'ping shown');
  }
  if (PHONE) {
    for (const p of [hostTab, guestTab]) {
      const mode = await p.evaluate(() => ({ controls: document.documentElement.dataset.controls, touch: navigator.maxTouchPoints, width: innerWidth }));
      if (mode.controls !== 'simple' || mode.touch < 1) throw new Error(`not in the simple touch mode: ${JSON.stringify(mode)}`);
      if (await p.getByTestId('touch').isVisible()) throw new Error('advanced touch buttons are visible in the simple mode');
    }
    log('both phones are in the simple touch mode');
  }
  log(`match started; host ${await hostTab.getByTestId('ping').textContent()}, guest ${await guestTab.getByTestId('ping').textContent()}`);
  await hostTab.waitForTimeout(3000);
  for (const [tag, p] of [['host', hostTab], ['guest', guestTab]]) {
    const v = await lineup(p);
    if (JSON.stringify(v.characters) !== JSON.stringify(PICKS) || JSON.stringify(v.players?.map((q) => q.style)) !== JSON.stringify(STYLES)) throw new Error(`${tag} lineup: ${JSON.stringify(v)}`);
    log(`${tag} sees ${JSON.stringify(v.characters)} styles ${JSON.stringify(v.players.map((q) => q.style))} stamina ${JSON.stringify(v.players.map((q) => Math.round(q.stamina) + '/' + q.staminaMax))}`);
  }
  await shot(hostTab, 'play-host');
  await shot(guestTab, 'play-guest');

  await guestTab.evaluate(() => window.__wallrally?.drop());
  await until(() => hostTab.getByTestId('net-banner').textContent(), (t) => t?.includes('對手斷線'), 5_000, 'host sees opponent away');
  await shot(hostTab, 'reconnect-host');
  await until(() => info(guestTab), (v) => v?.status === 'open', 30_000, 'guest reconnected');
  await until(() => hostTab.getByTestId('net-banner').isHidden(), Boolean, 10_000, 'banner cleared');
  const back = await info(guestTab);
  if (back.seat !== 1 || back.phase !== 'playing') throw new Error(`after reconnect: ${JSON.stringify(back)}`);
  log('guest dropped and reconnected to seat 1; match resumed');

  const progress = async () => {
    const [h, g] = [await info(hostTab), await info(guestTab)];
    const score = async (p) => (await p.getByTestId('score').textContent())?.trim();
    log(`host ${await score(hostTab)} ${h.phase}/${h.status} | guest ${await score(guestTab)} ${g.phase}/${g.status}`);
    return [h, g];
  };
  try {
    let next = Date.now() + 60_000;
    await until(async () => {
      if (Date.now() > next) { next += 60_000; await progress(); }
      return (await hostTab.getByTestId('result').isVisible()) && (await guestTab.getByTestId('result').isVisible());
    }, Boolean, 1_500_000, 'both results shown');
  } catch (e) {
    await progress();
    await shot(hostTab, 'timeout-host');
    await shot(guestTab, 'timeout-guest');
    throw e;
  }
  const [a, b] = [await info(hostTab), await info(guestTab)];
  if (JSON.stringify(a.result) !== JSON.stringify(b.result)) throw new Error(`results differ: ${JSON.stringify([a.result, b.result])}`);
  const [ha, gb] = [await lineup(hostTab), await lineup(guestTab)];
  const legs = (v) => JSON.stringify(v.players.map((q) => [q.style, q.stamina.toFixed(2), q.staminaMax]));
  if (legs(ha) !== legs(gb)) throw new Error(`final stamina differs: ${legs(ha)} vs ${legs(gb)}`);
  log(`final stamina same on both: ${legs(ha)}`);
  const view = async (p) => `${await p.locator('#result-title').textContent()} ${await p.locator('#result-score').textContent()}`;
  log(`host: ${await view(hostTab)} | guest: ${await view(guestTab)} | ${JSON.stringify(a.result)}`);
  await shot(hostTab, 'result-host');
  await shot(guestTab, 'result-guest');

  if (host.errors.length) throw new Error(`page errors: ${host.errors.join(' | ')}`);
  log('PASS');
} finally {
  await host.close();
  await guest.close();
  await browser.close();
}
