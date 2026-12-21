// Captures a 1920x1080 mid-rally frame of the packaged game for the store covers.
// Run from the repo root: CG_SCALE=1.5 node crazygames/wallrally/test/cover-shot.mjs <hires-dir>
// then: python crazygames/tools/make_covers.py <hires-dir>
import fs from 'node:fs';
import path from 'node:path';
import { unzipToTemp, serve } from '../../tools/harness.mjs';
import { openCrazy } from '../../tools/cg-harness.mjs';

const out = path.resolve(process.argv[2] ?? '.scratch/hires', 'wallrally');
fs.mkdirSync(out, { recursive: true });
const zip = unzipToTemp(path.resolve('crazygames/wallrally/wallrally-crazygames.zip'));
const server = await serve(zip.dir);
const { browser, page } = await openCrazy(`${server.url}?autopilot`, { viewport: { width: 1280, height: 720 } });
await page.locator('#career-play').click({ timeout: 30000 });
await page.locator('#cg-hint-skip').click({ timeout: 10000 });
await page.waitForTimeout(Number(process.env.COVER_DELAY_MS) || 6000);
await page.screenshot({ path: path.join(out, 'cover.png') });
await browser.close();
server.close();
console.log(path.join(out, 'cover.png'));
