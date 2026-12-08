// Wardrobe (new furniture) verification for 3D Build.
//
//   node scripts/new-furniture.mjs
//
// Serves a throwaway copy of the repo on 127.0.0.1:8126, opens it in a
// desktop context and a mobile touch context, and drives the real UI:
// the catalog now lists 13 items including Wardrobe; clicking it adds a
// wardrobe inside the room, recolor + rotate + undo/redo all work on it,
// and the mobile tap adds it too. Writes verify/wardrobe.png (desktop
// screenshot with the wardrobe selected). Exits non-zero on any failure;
// prints PASS/FAIL per check.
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
const TEST_COPY = '/tmp/3dbuild-test-copy-wardrobe';
const PORT = 8126;
const URL = `http://127.0.0.1:${PORT}/`;
const SHOT = path.join(ROOT, 'verify/wardrobe.png');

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
    await page.waitForFunction(() => window.__3dbuild && document.querySelectorAll('#catalog-grid .catalog-item').length >= 13);
    await sleep(400);

    check('fresh load has living-room preset (8 items)',
      (await page.evaluate(() => window.__3dbuild.state.items.length)) === 8);
    const catalogNames = await page.evaluate(() =>
      [...document.querySelectorAll('#catalog-grid .catalog-item .name')].map((el) => el.textContent));
    check('catalog lists 13 items including Wardrobe',
      catalogNames.length === 13 && catalogNames.includes('Wardrobe'),
      catalogNames.join(', '));

    // Click the Wardrobe catalog button (real UI click).
    await page.locator('#catalog-grid .catalog-item', { hasText: 'Wardrobe' }).click();
    await sleep(300);
    const afterAdd = await page.evaluate(() => {
      const T = window.__3dbuild;
      const w = T.state.items.find((i) => i.userData.type === 'wardrobe');
      if (!w) return null;
      return {
        count: T.state.items.length,
        selected: T.state.selected === w,
        x: w.position.x, z: w.position.z,
        halfW: w.userData.halfW, halfD: w.userData.halfD,
        undoDepth: T.undoDepth,
        toast: document.getElementById('toast').textContent,
      };
    });
    check('clicking Wardrobe adds one item (8 -> 9) and selects it',
      !!afterAdd && afterAdd.count === 9 && afterAdd.selected,
      afterAdd ? `count=${afterAdd.count}, selected=${afterAdd.selected}` : 'no wardrobe found');
    check('wardrobe sits inside the room bounds',
      !!afterAdd && Math.abs(afterAdd.x) + afterAdd.halfW <= 3.01 && Math.abs(afterAdd.z) + afterAdd.halfD <= 2.51,
      afterAdd ? `x=${afterAdd.x.toFixed(2)}, z=${afterAdd.z.toFixed(2)}, halfW=${afterAdd.halfW.toFixed(2)}, halfD=${afterAdd.halfD.toFixed(2)}` : 'n/a');
    check('adding the wardrobe pushes one undo step',
      !!afterAdd && afterAdd.undoDepth === 1, afterAdd ? `depth=${afterAdd.undoDepth}` : 'n/a');
    check('toast confirms the wardrobe was added',
      !!afterAdd && /Wardrobe added/.test(afterAdd.toast), afterAdd ? afterAdd.toast : 'n/a');

    // Undo removes the wardrobe; redo brings it back. (Checked here,
    // before recolor/rotate add their own undo steps.)
    await page.evaluate(() => window.__3dbuild.undo());
    await sleep(200);
    const afterUndo = await page.evaluate(() => ({
      count: window.__3dbuild.state.items.length,
      hasWardrobe: window.__3dbuild.state.items.some((i) => i.userData.type === 'wardrobe'),
    }));
    check('undo removes the wardrobe (9 -> 8)',
      afterUndo.count === 8 && !afterUndo.hasWardrobe, `count=${afterUndo.count}`);
    await page.evaluate(() => window.__3dbuild.redo());
    await sleep(200);
    const afterRedo = await page.evaluate(() => ({
      count: window.__3dbuild.state.items.length,
      hasWardrobe: window.__3dbuild.state.items.some((i) => i.userData.type === 'wardrobe'),
    }));
    check('redo brings the wardrobe back (8 -> 9)',
      afterRedo.count === 9 && afterRedo.hasWardrobe, `count=${afterRedo.count}`);

    // Re-select the (restored) wardrobe for the recolor/rotate checks.
    await page.evaluate(() => {
      const T = window.__3dbuild;
      T.select(T.state.items.find((i) => i.userData.type === 'wardrobe'));
    });
    await sleep(200);

    // Recolor via a real swatch click: pick the second swatch (not the default).
    const swatchHex = await page.evaluate(() => {
      const sw = document.querySelectorAll('#item-colors .swatch')[1];
      return sw ? sw.dataset.hex : null;
    });
    const colorBefore = await page.evaluate(() => {
      const w = window.__3dbuild.state.selected;
      return w.userData.colorables[0].color.getHexString();
    });
    await page.locator('#item-colors .swatch').nth(1).click();
    await sleep(200);
    const colorAfter = await page.evaluate(() => {
      const w = window.__3dbuild.state.selected;
      return w.userData.colorables[0].color.getHexString();
    });
    check('recolor swatch changes the wardrobe color',
      !!swatchHex && colorAfter === swatchHex.replace('#', '').toLowerCase() && colorAfter !== colorBefore,
      `${colorBefore} -> ${colorAfter} (swatch ${swatchHex})`);

    // Rotate with the R key (45° step).
    const rotBefore = await page.evaluate(() => window.__3dbuild.state.selected.rotation.y);
    await page.keyboard.press('r');
    await sleep(200);
    const rotAfter = await page.evaluate(() => window.__3dbuild.state.selected.rotation.y);
    check('R key rotates the wardrobe 45°',
      Math.abs(rotAfter - rotBefore - Math.PI / 4) < 0.001,
      `${(rotBefore * 180 / Math.PI).toFixed(0)}° -> ${(rotAfter * 180 / Math.PI).toFixed(0)}°`);

    // Wardrobe survives a serialize round-trip (save/load shape).
    const roundTrip = await page.evaluate(() => {
      const T = window.__3dbuild;
      const json = JSON.stringify(T.serialize());
      const parsed = JSON.parse(json);
      const w = parsed.items.find((i) => i.type === 'wardrobe');
      return !!w && typeof w.x === 'number' && typeof w.z === 'number';
    });
    check('wardrobe serializes for save/load', roundTrip);

    await page.screenshot({ path: SHOT });
    check('desktop screenshot written', true, SHOT);
    check('no console/page/request errors on desktop', problems.length === 0, problems.join(' | '));
    await ctx.close();

    // ---------- Mobile: tap Wardrobe in the catalog ----------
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
    await mpage.waitForFunction(() => window.__3dbuild && document.querySelectorAll('#catalog-grid .catalog-item').length >= 13);
    await sleep(400);
    await mpage.locator('#catalog-grid .catalog-item', { hasText: 'Wardrobe' }).tap();
    await sleep(300);
    const mAdded = await mpage.evaluate(() => {
      const T = window.__3dbuild;
      return {
        count: T.state.items.length,
        hasWardrobe: T.state.items.some((i) => i.userData.type === 'wardrobe'),
      };
    });
    check('mobile: tap Wardrobe adds it (8 -> 9)',
      mAdded.count === 9 && mAdded.hasWardrobe, `count=${mAdded.count}`);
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
