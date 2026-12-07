// PNG export verification for 3D Build.
//
//   node scripts/export-png.mjs
//
// Serves a throwaway copy of the repo on 127.0.0.1:8125, opens it in a
// desktop context and a mobile touch context, and drives the real UI:
// click Export PNG, check the download is a valid PNG of the canvas size
// with real room pixels (not blank), that the selection and undo history
// are untouched, and that the mobile tap works too. Writes
// verify/export-png.png (a screenshot of the room after export).
// Exits non-zero on any failure; prints PASS/FAIL per check.
//
// Same CDN note as scripts/undo-redo.mjs: the app loads Three.js from
// jsdelivr, which headless Chromium here cannot reach, so the test copy
// vendors the exact same Three.js r160 files and rewrites only the
// import map in the copy — the repo itself stays CDN-only.
import { chromium } from 'playwright';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const TEST_COPY = '/tmp/3dbuild-test-copy-png';
const PORT = 8125;
const URL = `http://127.0.0.1:${PORT}/`;
const SHOT = path.join(ROOT, 'verify/export-png.png');

async function prepareTestCopy() {
  await fs.rm(TEST_COPY, { recursive: true, force: true });
  await fs.cp(ROOT, TEST_COPY, { recursive: true, filter: (src) => !src.includes('/.git') && !src.includes('/node_modules') });
  await fs.mkdir(path.join(TEST_COPY, 'vendor/addons/controls'), { recursive: true });
  const dl = (url, dest) => {
    const r = spawnSync('curl', ['-sL', '--max-time', '60', '-o', dest, url], { encoding: 'utf8' });
    if (r.status !== 0) throw new Error(`curl failed for ${url}: ${r.stderr}`);
  };
  dl('https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js', path.join(TEST_COPY, 'vendor/three.module.js'));
  dl('https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/controls/OrbitControls.js', path.join(TEST_COPY, 'vendor/addons/controls/OrbitControls.js'));
  const htmlPath = path.join(TEST_COPY, 'index.html');
  let html = await fs.readFile(htmlPath, 'utf8');
  html = html.replace('https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js', './vendor/three.module.js');
  html = html.replace('https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/', './vendor/addons/');
  await fs.writeFile(htmlPath, html);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
}

async function startServer() {
  await prepareTestCopy();
  const srv = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: TEST_COPY, stdio: 'ignore' });
  for (let i = 0; i < 50; i++) {
    try {
      const r = await fetch(URL);
      if (r.ok) return srv;
    } catch { /* not up yet */ }
    await sleep(200);
  }
  throw new Error('http server did not start');
}

const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
function pngInfo(buf) {
  if (buf.length < 33 || !buf.subarray(0, 8).equals(PNG_SIG)) return null;
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

// Decode the exported data URL in-page and count distinct colors over a
// coarse sample grid — a blank/black render would collapse to ~1 color.
async function pixelStats(page) {
  return page.evaluate(async () => {
    const res = window.__3dbuild.exportPNG();
    if (!res || !res.dataUrl) return null;
    const img = new Image();
    await new Promise((ok, bad) => { img.onload = ok; img.onerror = bad; img.src = res.dataUrl; });
    const c = document.createElement('canvas');
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    const seen = new Set();
    const step = 4 * 7; // sample every 7th pixel
    for (let i = 0; i < d.length; i += step) {
      seen.add((d[i] << 16) | (d[i + 1] << 8) | d[i + 2]);
      if (seen.size > 500) break;
    }
    return { w: c.width, h: c.height, colors: seen.size, filename: res.filename };
  });
}

async function main() {
  const srv = await startServer();
  let exitCode = 0;
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
  try {
    // ---------- Desktop ----------
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();
    const problems = [];
    page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
    page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
    page.on('requestfailed', (r) => problems.push('request failed: ' + r.url()));
    page.on('response', (r) => { if (r.status() >= 400) problems.push(`HTTP ${r.status()}: ${r.url()}`); });

    await page.goto(URL, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.__3dbuild && document.querySelectorAll('#catalog-grid .catalog-item').length >= 12);
    await sleep(400);

    check('fresh load has living-room preset (8 items)',
      (await page.evaluate(() => window.__3dbuild.state.items.length)) === 8);
    check('Export PNG button exists and is enabled',
      await page.evaluate(() => { const b = document.getElementById('btn-export-png'); return !!b && !b.disabled; }));

    // 1. Real button click -> browser download, valid PNG of canvas size.
    const dlPromise = page.waitForEvent('download', { timeout: 10000 });
    await page.click('#btn-export-png');
    const download = await dlPromise;
    const fname = download.suggestedFilename();
    check('download filename is 3d-room-YYYYMMDD-HHmm.png',
      /^3d-room-\d{8}-\d{4}\.png$/.test(fname), fname);
    const dlPath = await download.path();
    const buf = await fs.readFile(dlPath);
    const info = pngInfo(buf);
    check('downloaded file is a valid PNG', !!info, `${buf.length} bytes`);
    const canvasSize = await page.evaluate(() => {
      const c = window.__3dbuild.renderer.domElement;
      return { w: c.width, h: c.height };
    });
    check('PNG size matches the canvas backing store',
      !!info && info.width === canvasSize.w && info.height === canvasSize.h,
      info ? `${info.width}x${info.height} vs canvas ${canvasSize.w}x${canvasSize.h}` : 'no PNG');
    check('PNG is not tiny (real scene content)', buf.length > 20000, `${buf.length} bytes`);
    const toast = await page.evaluate(() => document.getElementById('toast').textContent);
    check('toast confirms the PNG export', /PNG/.test(toast), toast);

    // 2. Pixel content: the exported image has many colors (not blank).
    const stats = await pixelStats(page);
    check('exported image decodes with real room pixels',
      !!stats && stats.colors > 50, stats ? `${stats.w}x${stats.h}, ${stats.colors}+ distinct colors` : 'no data URL');

    // 3. Export leaves the room untouched: selection, undo depth, layout.
    await page.evaluate(() => {
      const T = window.__3dbuild;
      const sofa = T.state.items.find((i) => i.userData.type === 'sofa');
      T.select(sofa);
    });
    const before = await page.evaluate(() => JSON.stringify(window.__3dbuild.serialize()));
    const depthBefore = await page.evaluate(() => window.__3dbuild.undoDepth);
    await page.click('#btn-export-png');
    await sleep(400);
    const after = await page.evaluate(() => JSON.stringify(window.__3dbuild.serialize()));
    const depthAfter = await page.evaluate(() => window.__3dbuild.undoDepth);
    const selAfter = await page.evaluate(() => {
      const T = window.__3dbuild;
      return T.state.selected ? T.state.selected.userData.type : null;
    });
    check('export does not change the layout', after === before);
    check('export does not add an undo step', depthAfter === depthBefore, `${depthBefore} -> ${depthAfter}`);
    check('export keeps the selection (sofa still selected)', selAfter === 'sofa', String(selAfter));

    await page.screenshot({ path: SHOT });
    check('desktop screenshot written', true, SHOT);
    check('no console/page/request errors on desktop', problems.length === 0, problems.join(' | '));
    await ctx.close();

    // ---------- Mobile: tap Export PNG ----------
    const mctx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: 2,
    });
    const mpage = await mctx.newPage();
    const mproblems = [];
    mpage.on('console', (m) => { if (m.type() === 'error') mproblems.push('console: ' + m.text()); });
    mpage.on('pageerror', (e) => mproblems.push('pageerror: ' + e.message));
    await mpage.goto(URL, { waitUntil: 'networkidle' });
    await mpage.waitForFunction(() => window.__3dbuild && document.querySelectorAll('#catalog-grid .catalog-item').length >= 12);
    await sleep(400);
    const mdlPromise = mpage.waitForEvent('download', { timeout: 10000 });
    await mpage.tap('#btn-export-png');
    const mdownload = await mdlPromise;
    const mbuf = await fs.readFile(await mdownload.path());
    const minfo = pngInfo(mbuf);
    check('mobile: tap Export PNG downloads a valid PNG',
      !!minfo && /^3d-room-\d{8}-\d{4}\.png$/.test(mdownload.suggestedFilename()),
      minfo ? `${minfo.width}x${minfo.height}, ${mbuf.length} bytes` : 'invalid PNG');
    const mstats = await pixelStats(mpage);
    check('mobile: exported image has real room pixels',
      !!mstats && mstats.colors > 50, mstats ? `${mstats.colors}+ colors` : 'no data URL');
    check('no console/page errors on mobile', mproblems.length === 0, mproblems.join(' | '));
    await mctx.close();
  } finally {
    await browser.close();
    srv.kill();
  }
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  if (failed.length) exitCode = 1;
  process.exit(exitCode);
}

main().catch((e) => { console.error('FAIL  harness:', e.message); process.exit(1); });
