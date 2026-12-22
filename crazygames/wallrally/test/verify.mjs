// Plays the CrazyGames package with the SDK in local mode. The `autopilot` query lets the
// built-in AI play the human side, so each match runs to the end without scripted input.
// Desktop: one click from the menu into tour stage 1, the in-game hint, a full match, the
// rewarded "double XP" offer, stage 2, the midgame ad on the way back to the menu, progress
// kept after a reload, English text, the initial download size and the SDK event order.
// Then: SDK muteAudio, the 800x450 iframe (text >= 11px) and a full match on a 390x844 phone.
// Run from the repo root after `npm run pack:crazygames`:
//   node crazygames/wallrally/test/verify.mjs
//   CG_CHANNEL=msedge node crazygames/wallrally/test/verify.mjs   (installed Edge; output in test/msedge/)
import fs from 'node:fs';
import path from 'node:path';
import { unzipToTemp, serve, makeChecker } from '../../tools/harness.mjs';
import { openCrazy, initialDownload, checkAdCycle, waitEvent, silent, formatEvents } from '../../tools/cg-harness.mjs';

const SLUG = 'wallrally';
const CHANNEL = process.env.CG_CHANNEL || 'chromium';
const OUT = path.resolve('crazygames', SLUG, 'test', CHANNEL === 'chromium' ? '' : CHANNEL);
const CJK = /[\u3400-\u9fff\uff00-\uffef]/;
const MB = 1024 * 1024;
const MIDGAME_GAP_MS = 180_000;
const MATCH_TIMEOUT_MS = 240_000;
const QUERY = '?autopilot&speed=3';
fs.mkdirSync(OUT, { recursive: true });
const { check, results } = makeChecker(`${SLUG}/${CHANNEL}`);
const shot = (page, name) => page.screenshot({ path: path.join(OUT, name) });

const zip = unzipToTemp(path.resolve('crazygames', SLUG, `${SLUG}-crazygames.zip`));
check('zip has index.html at its root', zip.hasRootIndex);
check('zip within CrazyGames limits (<=1500 files, <=250 MB)', zip.fileCount <= 1500 && zip.bytes <= 250 * MB, `${zip.fileCount} files, ${(zip.bytes / MB).toFixed(1)} MB`);
const server = await serve(zip.dir);

const visible = (page, sel) => page.locator(sel).isVisible().catch(() => false);
const text = (page, sel = 'body') => page.locator(sel).innerText();

/** Visible elements whose own text is smaller than `min` px. */
const smallText = (page, min = 11) =>
  page.evaluate((min) => {
    const out = [];
    for (const el of document.querySelectorAll('body *')) {
      const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.nodeValue.trim());
      if (!own) continue;
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      if (r.width === 0 || r.height === 0 || cs.visibility === 'hidden' || el.closest('[hidden]')) continue;
      if (parseFloat(cs.fontSize) < min) out.push(`${el.tagName.toLowerCase()}#${el.id}.${el.className} ${cs.fontSize} "${el.textContent.trim().slice(0, 20)}"`);
    }
    return out;
  }, min);

/** Plays until the result sheet shows; declines nothing, but records any replay offer. */
async function playToResult(page, onReplay) {
  const end = Date.now() + MATCH_TIMEOUT_MS;
  while (Date.now() < end) {
    if (await visible(page, '#result')) return true;
    if (await visible(page, '#replay')) await onReplay();
    if (await visible(page, '#cg-hint')) await page.locator('#cg-hint-skip').click().catch(() => {});
    await page.waitForTimeout(400);
  }
  return false;
}

// ---------- desktop ----------
const t0 = Date.now();
// AdPolicy counts the midgame gap from the end of the last ad of any kind.
let lastAdAt = t0;
const { browser, page, events, net, log } = await openCrazy(server.url + QUERY, { viewport: { width: 1440, height: 900 } });
await page.locator('#career-play').waitFor({ timeout: 60000 });
check('SDK runs in local mode', (await page.evaluate(() => window.CGBridge.environment)) === 'local');
check('no online / lobby entry in the menu', !(await visible(page, '#online-btn')) && (await page.locator('#login').count()) === 0);
await page.waitForTimeout(800);
const menu = await text(page, '#menu');
check('menu in English', !CJK.test(menu) && /Daily goals/.test(menu), menu.replace(/\n+/g, ' / ').slice(0, 120));
await shot(page, '01-menu.png');

const startIdx = events.length;
await page.locator('#career-play').click();
check('one click from the menu starts gameplay', (await waitEvent(events, 'gameplay start', startIdx)) >= 0);
const dl = initialDownload(events, net);
check('initial download before first gameplay start <= 20 MB', dl && dl.gameBytes <= 20 * MB, dl ? `${(dl.gameBytes / MB).toFixed(2)} MB game + ${(dl.sdkBytes / MB).toFixed(2)} MB SDK in ${dl.gameRequests} requests, ${(dl.atMs / 1000).toFixed(1)} s` : 'no gameplay start');
await page.locator('#cg-hint').waitFor({ timeout: 10000 });
const hint = await text(page, '#cg-hint');
check('in-game tutorial hint in English', !CJK.test(hint), hint.replace(/\s*\n\s*/g, ' / '));
await shot(page, '02-tutorial.png');
if (await visible(page, '#cg-hint')) await page.locator('#cg-hint-skip').click({ timeout: 3000 }).catch(() => {});
await page.waitForTimeout(1500);
const hud = await text(page, '#hud');
check('match HUD in English', !CJK.test(hud), hud.replace(/\n+/g, ' ').slice(0, 80));
await shot(page, '03-match.png');

let replayChecked = false;
const onReplay = async () => {
  await shot(page, '04-replay-offer.png');
  if (replayChecked) return page.locator('#replay-no').click();
  replayChecked = true;
  const idx = events.length;
  const b = log.bridge.length;
  await page.locator('#replay-yes').click();
  check('replay offer requests a rewarded ad', (await waitEvent(events, 'rewarded ad', idx)) >= 0);
  await checkAdCycle(page, log.bridge, { type: 'rewarded', isPaused: () => visible(page, '#replay').then((v) => v || page.evaluate(() => document.getElementById('cg-ad-blocker') !== null)), check, startIdx: b });
  lastAdAt = Date.now();
};
const done1 = await playToResult(page, onReplay);
check('stage 1 match plays to the result screen', done1);
check('no shot callout over the result sheet', !(await visible(page, '#shotcall')));
const result1 = await text(page, '#result');
check('gameplay stop sent on the result screen', (await waitEvent(events, 'gameplay stop', startIdx)) >= 0);
check('result screen in English with XP', !CJK.test(result1) && /\+\d+ XP/.test(result1), result1.replace(/\n+/g, ' / ').slice(0, 160));
await shot(page, '05-result.png');
check('result shows total stars and a racket unlock teaser', /Total stars ★ \d+\/\d+/.test(result1) && (await visible(page, '[data-testid="racket-teaser"]')), (await page.locator('[data-testid="racket-teaser"]').innerText().catch(() => 'no teaser')).replace(/\n+/g, ' / '));

const won1 = /You win/i.test(await text(page, '#result-title'));
let doubled = false;
const tryDouble = async () => {
  if (doubled || !(await visible(page, '#double-xp'))) return;
  const idx = events.length;
  const b = log.bridge.length;
  await page.locator('#double-xp').click();
  check('double XP button requests a rewarded ad', (await waitEvent(events, 'rewarded ad', idx)) >= 0);
  await checkAdCycle(page, log.bridge, { type: 'rewarded', isPaused: () => visible(page, '#result'), check, startIdx: b, shotDuring: path.join(OUT, '06-rewarded-ad.png') });
  lastAdAt = Date.now();
  await page.waitForTimeout(500);
  check('double XP confirmed and the offer removed', /Double XP \+\d+/.test(await text(page, '#result')) && !(await visible(page, '#double-xp')));
  await shot(page, '07-doubled.png');
  doubled = true;
};
await tryDouble();
if (!doubled) check('double XP withheld only after a loss or within 60 s of the last ad', !won1 || Date.now() - lastAdAt < 60_000, `won: ${won1}; ${Math.round((Date.now() - lastAdAt) / 1000)} s since the last ad`);

// Stage 2 (or a retry of stage 1) from the result sheet; no midgame ad before 3 minutes.
const nextIdx = events.length;
await page.locator('#next-stage').click();
check('leaving the result within 3 minutes of the last ad shows no midgame ad', Date.now() - lastAdAt >= MIDGAME_GAP_MS || (await waitEvent(events, 'midgame ad', nextIdx, 1500)) < 0);
check('next stage starts gameplay', (await waitEvent(events, 'gameplay start', nextIdx)) >= 0);
const done2 = await playToResult(page, async () => page.locator('#replay-no').click());
check('second match plays to the result screen', done2);
await shot(page, '08-result-2.png');
await tryDouble();
check('double XP rewarded flow exercised in one of the two matches', doubled);

const wait = MIDGAME_GAP_MS - (Date.now() - lastAdAt) + 1000;
if (wait > 0) await page.waitForTimeout(wait);
const midIdx = events.length;
const midBridge = log.bridge.length;
await page.locator('#result [data-menu]').click();
check('back to menu 3 minutes after the last ad requests a midgame ad', (await waitEvent(events, 'midgame ad', midIdx)) >= 0);
await checkAdCycle(page, log.bridge, { type: 'midgame', isPaused: () => visible(page, '#result'), check, startIdx: midBridge, shotDuring: path.join(OUT, '09-midgame-ad.png') });
await page.locator('#career-play').waitFor({ timeout: 5000 });
const stars = await text(page, '#career-stars');
const level = await text(page, '#career-level');
await shot(page, '10-menu-after.png');

await page.reload();
await page.locator('#career-play').waitFor({ timeout: 60000 });
await page.waitForTimeout(500);
await page.locator('[data-testid="vs-ai"]').click();
await page.locator('#racket-pick').waitFor({ timeout: 5000 });
const racketRow = await text(page, '#racket-pick');
const cards = page.locator('#racket-pick .racket-card');
check('player screen has the 7-racket row in English with one equipped', (await cards.count()) === 7 && !CJK.test(racketRow) && (await page.locator('#racket-pick [aria-checked="true"]').count()) === 1, racketRow.replace(/\n+/g, ' / ').slice(0, 160));
const locked = page.locator('#racket-pick [data-locked="true"]').first();
const equippedBefore = await page.locator('#racket-pick [aria-checked="true"]').getAttribute('data-racket');
if (await locked.count()) await locked.click({ force: true });
check('a locked racket cannot be equipped', (await page.locator('#racket-pick [aria-checked="true"]').getAttribute('data-racket')) === equippedBefore);
await shot(page, '18-racket-pick.png');
await page.locator('#pick [data-go="menu"]').click();
check('progress kept after reload', (await text(page, '#career-stars')) === stars && (await text(page, '#career-level')) === level, `${level}, ${stars}, stage 1 won: ${won1}`);

const names = [...new Set(events.map((e) => e.name))];
check('SDK events seen', ['game loading start', 'game loading stop', 'gameplay start', 'gameplay stop', 'midgame ad'].every((n) => names.includes(n)), formatEvents(events).join(' > '));
const firstStop = events.findIndex((e) => e.name === 'game loading stop');
const firstPlay = events.findIndex((e) => e.name === 'gameplay start');
check('loading stop comes before the first gameplay start', firstStop >= 0 && firstStop < firstPlay);
check('no 404 or other failed responses', log.notFound.length === 0, log.notFound.join(', '));
check('no page errors', log.pageErrors.length === 0, log.pageErrors.join(' | '));
await browser.close();

// ---------- SDK muteAudio ----------
// No autopilot here: the hint closes on the player's first hit, so it stays up until skipped.
const muted = await openCrazy(`${server.url}?muteAudio=true`);
await muted.page.locator('#career-play').click({ timeout: 30000 });
await muted.page.waitForTimeout(2500);
check('SDK muteAudio setting silences the game', (await muted.page.evaluate(() => window.CGBridge.isMuted)) && (await silent(muted.page)));
// The player serves first; the serve timeout (8 s) passes without closing the hint.
const hintUp = await muted.page.locator('#cg-hint').waitFor({ timeout: 30000 }).then(() => muted.page.waitForTimeout(10_000)).then(() => visible(muted.page, '#cg-hint'));
await muted.page.locator('#cg-hint-skip').click({ timeout: 5000 }).catch(() => {});
await muted.page.waitForTimeout(300);
check('tutorial hint stays up until skipped and closes on Got it', hintUp && !(await visible(muted.page, '#cg-hint')));
await muted.browser.close();

// ---------- 800x450 iframe ----------
const small = await openCrazy(server.url + QUERY, { viewport: { width: 800, height: 450 } });
const sp = small.page;
await sp.locator('#career-play').waitFor({ timeout: 60000 });
await sp.waitForTimeout(600);
const pb = await sp.locator('#career-play').boundingBox();
check('Play button inside 800x450 without scrolling', pb !== null && pb.y + pb.height <= 450, pb ? `bottom ${Math.round(pb.y + pb.height)}px` : 'missing');
const tiny0 = await smallText(sp);
check('menu text >= 11px at 800x450', tiny0.length === 0, tiny0.slice(0, 5).join('; '));
await sp.screenshot({ path: path.join(OUT, '11-800x450-menu.png') });
await sp.locator('#career-play').click();
await sp.locator('#cg-hint').waitFor({ timeout: 10000 });
const tiny1 = await smallText(sp);
check('match HUD and hint text >= 11px at 800x450', tiny1.length === 0, tiny1.slice(0, 5).join('; '));
await sp.screenshot({ path: path.join(OUT, '12-800x450-match.png') });
await playToResult(sp, async () => sp.locator('#replay-no').click());
const tiny2 = await smallText(sp);
check('result text >= 11px at 800x450', tiny2.length === 0, tiny2.slice(0, 5).join('; '));
await sp.screenshot({ path: path.join(OUT, '13-800x450-result.png') });
await small.browser.close();

// ---------- 390x844 phone ----------
const phone = await openCrazy(server.url + QUERY, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const pp = phone.page;
await pp.locator('#career-play').waitFor({ timeout: 60000 });
await pp.waitForTimeout(600);
await pp.screenshot({ path: path.join(OUT, '14-phone-menu.png') });
await pp.locator('[data-testid="vs-ai"]').tap();
await pp.locator('#racket-pick').waitFor({ timeout: 5000 });
await pp.locator('#racket-pick').scrollIntoViewIfNeeded();
const rowBox = await pp.locator('#racket-pick .racket-grid').boundingBox();
check('phone: racket row fits the 390px width', rowBox !== null && rowBox.x >= 0 && rowBox.x + rowBox.width <= 390, rowBox ? `${Math.round(rowBox.x)}-${Math.round(rowBox.x + rowBox.width)}px` : 'missing');
await pp.screenshot({ path: path.join(OUT, '14b-phone-racket-pick.png') });
await pp.locator('#pick [data-go="menu"]').tap();
await pp.locator('#career-play').waitFor({ timeout: 5000 });
const phoneIdx = phone.events.length;
await pp.locator('#career-play').tap();
check('phone: tap on Play starts gameplay', (await waitEvent(phone.events, 'gameplay start', phoneIdx)) >= 0);
await pp.locator('#cg-hint').waitFor({ timeout: 10000 });
await pp.screenshot({ path: path.join(OUT, '15-phone-tutorial.png') });
if (await visible(pp, '#cg-hint')) await pp.locator('#cg-hint-skip').tap({ timeout: 3000 }).catch(() => {});
await pp.waitForTimeout(1500);
await pp.screenshot({ path: path.join(OUT, '16-phone-match.png') });
check('phone: full match plays to the result screen', await playToResult(pp, async () => pp.locator('#replay-no').tap()));
check('phone: no shot callout over the result sheet', !(await visible(pp, '#shotcall')));
await pp.screenshot({ path: path.join(OUT, '17-phone-result.png') });
check('phone: no page errors', phone.log.pageErrors.length === 0, phone.log.pageErrors.join(' | '));
await phone.browser.close();
server.close();

const passed = results.filter((r) => r.ok).length;
const md = [
  `# ${SLUG} CrazyGames verification (${CHANNEL})`,
  '',
  `Run at: ${new Date().toISOString()}`,
  `Result: ${passed}/${results.length} passed`,
  '',
  ...results.map((r) => `- ${r.ok ? 'PASS' : 'FAIL'} ${r.label}${r.detail ? ` — ${r.detail}` : ''}`),
  '',
  `Console errors: ${log.consoleErrors.length}`,
  ...log.consoleErrors.slice(0, 20).map((u) => `  - ${u}`),
  '',
];
fs.writeFileSync(path.join(OUT, 'result.md'), md.join('\n'));
fs.writeFileSync(path.join(OUT, 'summary.json'), JSON.stringify({ slug: SLUG, browser: CHANNEL, passed, total: results.length, initialDownload: dl, events: formatEvents(events), results }, null, 2));
console.log(`${passed}/${results.length} passed`);
process.exit(passed === results.length ? 0 : 1);
