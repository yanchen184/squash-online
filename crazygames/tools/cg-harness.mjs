// Test helpers for CrazyGames packages: the SDK runs in its "local" mode
// (127.0.0.1), so ads are simulated by the SDK itself.
import { chromium } from 'playwright';

const SDK_EVENT = /Requesting (game loading start|game loading stop|gameplay start|gameplay stop|happytime|midgame ad|rewarded ad)/;

const AUDIO_PROBE = `(() => {
  const contexts = [];
  const Orig = window.AudioContext || window.webkitAudioContext;
  if (Orig) {
    const Tracked = class extends Orig { constructor(...a) { super(...a); contexts.push(this); } };
    window.AudioContext = Tracked;
    window.webkitAudioContext = Tracked;
  }
  window.__cgAudio = () => ({
    contexts: contexts.map((c) => c.state),
    media: [...document.querySelectorAll('audio,video')].map((m) => ({ paused: m.paused, muted: m.muted, volume: m.volume })),
  });
  window.__cgSilent = () =>
    contexts.every((c) => c.state !== 'running') &&
    [...document.querySelectorAll('audio,video')].every((m) => m.paused || m.muted || m.volume === 0);
})();`;

/** Opens a page with the real CrazyGames SDK allowed and records SDK events and network bytes. */
export async function openCrazy(url, { viewport = { width: 1280, height: 720 }, isMobile = false, hasTouch = false } = {}) {
  // CG_CHANNEL picks an installed browser channel such as msedge; unset uses Playwright's Chromium.
  const browser = await chromium.launch({
    channel: process.env.CG_CHANNEL || undefined,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'],
  });
  // CG_SCALE renders screenshots at a higher pixel density (used for store covers).
  const context = await browser.newContext({ viewport, isMobile, hasTouch, deviceScaleFactor: Number(process.env.CG_SCALE) || 1 });
  await context.addInitScript(AUDIO_PROBE);
  const page = await context.newPage();
  const t0 = Date.now();
  const events = [];
  const net = [];
  const log = { pageErrors: [], consoleErrors: [], notFound: [], bridge: [] };
  page.on('console', (m) => {
    const text = m.text();
    const hit = text.match(SDK_EVENT);
    if (hit) events.push({ t: Date.now() - t0, name: hit[1] });
    if (text.startsWith('[CGBridge]')) log.bridge.push(text);
    if (m.type() === 'error') log.consoleErrors.push(text.slice(0, 300));
  });
  page.on('pageerror', (e) => log.pageErrors.push(String(e).slice(0, 300)));
  page.on('response', (r) => r.status() >= 400 && log.notFound.push(`${r.status()} ${r.url()}`));
  page.on('requestfinished', async (req) => {
    const t = Date.now() - t0;
    try {
      const s = await req.sizes();
      net.push({ t, url: req.url(), bytes: s.responseBodySize + s.responseHeadersSize });
    } catch { /* page closed */ }
  });
  await page.goto(url);
  return { browser, context, page, events, net, log };
}

/** Bytes fetched before the first gameplay start, split into the game's own files and the SDK/CDN. */
export function initialDownload(events, net) {
  const first = events.find((e) => e.name === 'gameplay start');
  if (!first) return null;
  const before = net.filter((n) => n.t <= first.t);
  const local = before.filter((n) => n.url.startsWith('http://127.0.0.1'));
  const sum = (a) => a.reduce((s, n) => s + n.bytes, 0);
  return {
    atMs: first.t,
    gameBytes: sum(local),
    sdkBytes: sum(before) - sum(local),
    gameRequests: local.length,
  };
}

export const silent = (page) => page.evaluate(() => window.__cgSilent());
/** Waits up to timeoutMs for any audio to be live again (AudioContext.resume() settles asynchronously). */
export async function audible(page, timeoutMs = 1500) {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    if (!(await silent(page))) return true;
    await page.waitForTimeout(100);
  }
  return false;
}
export const audioState = (page) => page.evaluate(() => window.__cgAudio());
export const blockerVisible = (page) =>
  page.evaluate(() => {
    const b = document.getElementById('cg-ad-blocker');
    return !!b && getComputedStyle(b).display !== 'none';
  });

/** Waits until a new SDK event with this name shows up after index `from`. */
export async function waitEvent(events, name, from = 0, timeoutMs = 15000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const i = events.findIndex((e, k) => k >= from && e.name === name);
    if (i >= 0) return i;
    await new Promise((r) => setTimeout(r, 50));
  }
  return -1;
}

/**
 * Checks an ad that the game has just requested: UI blocked, game paused and silent
 * while it plays, and the game unblocked and audible-capable afterwards.
 * isPaused(page) is the game-specific "simulation is frozen" probe.
 * startIdx is bridgeLog.length taken before the click that requested the ad.
 */
export async function checkAdCycle(page, bridgeLog, { type, isPaused, check, shotDuring, startIdx }) {
  const started = await waitFor(() => bridgeLog.slice(startIdx).some((l) => l.includes(`${type} ad started`)) || bridgeLog.slice(startIdx).some((l) => l.includes(`${type} ad error`)), 15000);
  const errored = bridgeLog.slice(startIdx).some((l) => l.includes(`${type} ad error`));
  check(`${type}: SDK reported adStarted`, started && !errored, errored ? bridgeLog.slice(startIdx).join(' | ') : '');
  await page.waitForTimeout(800);
  check(`${type}: UI blocked during ad`, await blockerVisible(page));
  check(`${type}: game paused during ad`, await isPaused(page));
  check(`${type}: audio silent during ad`, await silent(page), JSON.stringify(await audioState(page)));
  if (shotDuring) {
    // page.screenshot waits on document.fonts.ready; awaiting it here gives that wait its own bounded step.
    await page.evaluate(() => Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 10000))]));
    await page.screenshot({ path: shotDuring });
  }
  await page.waitForFunction(() => {
    const b = document.getElementById('cg-ad-blocker');
    return !b || getComputedStyle(b).display === 'none';
  }, null, { timeout: 20000 });
  check(`${type}: UI unblocked after ad`, !(await blockerVisible(page)));
}

async function waitFor(fn, timeoutMs) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    if (fn()) return true;
    await new Promise((r) => setTimeout(r, 50));
  }
  return false;
}

export function formatEvents(events) {
  return events.map((e) => `${(e.t / 1000).toFixed(1)}s ${e.name}`);
}
