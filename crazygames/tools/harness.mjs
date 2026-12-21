import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.woff2': 'font/woff2',
  '.glb': 'model/gltf-binary',
};

/** Unzips an itch upload into a fresh temp folder and checks itch.io's packaging limits. */
export function unzipToTemp(zipPath) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'itch-'));
  const tar = process.platform === 'win32' ? 'C:\\Windows\\System32\\tar.exe' : 'bsdtar';
  execFileSync(tar, ['-xf', zipPath, '-C', dir]);
  const files = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else files.push(p);
    }
  };
  walk(dir);
  const bytes = files.reduce((n, f) => n + fs.statSync(f).size, 0);
  return {
    dir,
    fileCount: files.length,
    bytes,
    hasRootIndex: fs.existsSync(path.join(dir, 'index.html')),
  };
}

export function serve(root) {
  const server = http.createServer((req, res) => {
    const urlPath = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    let file = path.join(root, urlPath);
    if (!file.startsWith(root)) {
      res.writeHead(403).end();
      return;
    }
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
    if (!fs.existsSync(file)) {
      res.writeHead(404).end('not found');
      return;
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      resolve({ url: `http://127.0.0.1:${server.address().port}/`, close: () => server.close() });
    });
  });
}

/**
 * Opens the game with every non-local request aborted (simulated offline).
 * Records blocked URLs, page errors, console errors and 404s for the report.
 */
export async function openOffline(url, { viewport, isMobile = false, hasTouch = false } = {}) {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const context = await browser.newContext({ viewport, isMobile, hasTouch, deviceScaleFactor: 1 });
  const log = { blocked: [], pageErrors: [], consoleErrors: [], notFound: [] };
  await context.route('**/*', (route) => {
    const u = route.request().url();
    if (u.startsWith('http://127.0.0.1') || u.startsWith('data:') || u.startsWith('blob:')) return route.continue();
    log.blocked.push(u);
    return route.abort('internetdisconnected');
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => log.pageErrors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && log.consoleErrors.push(m.text()));
  page.on('response', (r) => r.status() >= 400 && log.notFound.push(`${r.status()} ${r.url()}`));
  await page.goto(url);
  return { browser, context, page, log };
}

export function makeChecker(name) {
  const results = [];
  return {
    check(label, ok, detail = '') {
      results.push({ label, ok: Boolean(ok), detail: String(detail) });
      console.log(`${ok ? 'PASS' : 'FAIL'}  [${name}] ${label}${detail ? `  (${detail})` : ''}`);
    },
    results,
  };
}

export function writeResult(outDir, name, results, log) {
  fs.mkdirSync(outDir, { recursive: true });
  const passed = results.filter((r) => r.ok).length;
  const lines = [
    `# ${name} verification`,
    '',
    `Run at: ${new Date().toISOString()}`,
    `Result: ${passed}/${results.length} passed`,
    '',
    ...results.map((r) => `- ${r.ok ? 'PASS' : 'FAIL'} ${r.label}${r.detail ? ` — ${r.detail}` : ''}`),
    '',
    `Blocked external requests: ${log.blocked.length}`,
    ...log.blocked.slice(0, 20).map((u) => `  - ${u}`),
    `Page errors: ${log.pageErrors.length}`,
    ...log.pageErrors.slice(0, 20).map((u) => `  - ${u}`),
    `Console errors: ${log.consoleErrors.length}`,
    ...log.consoleErrors.slice(0, 20).map((u) => `  - ${u}`),
    '',
  ];
  fs.writeFileSync(path.join(outDir, 'result.md'), lines.join('\n'));
  return { passed, total: results.length };
}
