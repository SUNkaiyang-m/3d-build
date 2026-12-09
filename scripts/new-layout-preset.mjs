// Dining Room layout preset verification for 3D Build.
//
//   node scripts/new-layout-preset.mjs
//
// Serves a throwaway copy of the repo on 127.0.0.1:8127, opens it in a
// desktop context and a mobile touch context, and drives the real UI:
// the top bar now offers 4 layout buttons including Dining Room; clicking
// it furnishes the room with exactly the 7 dining pieces (rug, dining set,
// wardrobe, bookshelf, floor lamp, plant, armchair), all inside the room
// with no overlapping footprints, undo restores the previous layout and
// redo brings the dining room back, and the mobile tap applies it too.
// Writes verify/dining-room.png (desktop screenshot of the dining room).
// Exits non-zero on any failure; prints PASS/FAIL per check.
//
// Same CDN note as scripts/new-furniture.mjs: the app loads Three.js from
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
const TEST_COPY = '/tmp/3dbuild-test-copy-dining';
const PORT = 8127;
const URL = `http://127.0.0.1:${PORT}/`;
const SHOT = path.join(ROOT, 'verify/dining-room.png');

const DINING_TYPES = ['rug', 'dining-set', 'wardrobe', 'bookshelf', 'floor-lamp', 'plant', 'armchair'];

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
    const presetNames = await page.evaluate(() =>
      [...document.querySelectorAll('#preset-group [data-preset]')].map((el) => el.dataset.preset));
    check('top bar offers 4 layouts including dining',
      presetNames.length === 4 && presetNames.includes('dining'),
      presetNames.join(', '));

    // Click the Dining Room preset button (real UI click).
    await page.locator('#preset-group [data-preset="dining"]').click();
    await sleep(400);
    const afterApply = await page.evaluate(() => {
      const T = window.__3dbuild;
      return {
        count: T.state.items.length,
        types: T.state.items.map((i) => i.userData.type).sort(),
        items: T.state.items.map((i) => {
          // Effective footprint after rotation: axis-aligned box extents.
          const c = Math.abs(Math.cos(i.rotation.y));
          const s = Math.abs(Math.sin(i.rotation.y));
          return {
            type: i.userData.type,
            x: +i.position.x.toFixed(2), z: +i.position.z.toFixed(2),
            halfW: +(c * i.userData.halfW + s * i.userData.halfD).toFixed(2),
            halfD: +(s * i.userData.halfW + c * i.userData.halfD).toFixed(2),
          };
        }),
        undoDepth: T.undoDepth,
        toast: document.getElementById('toast').textContent,
        itemCountLabel: document.getElementById('item-count').textContent,
      };
    });
    check('clicking Dining Room furnishes exactly the 7 dining pieces',
      afterApply.count === 7 && JSON.stringify(afterApply.types) === JSON.stringify([...DINING_TYPES].sort()),
      `count=${afterApply.count}, types=${afterApply.types.join(', ')}`);
    check('item counter shows 7 items', /7/.test(afterApply.itemCountLabel), afterApply.itemCountLabel);
    check('toast confirms the dining layout',
      /Dining layout applied/.test(afterApply.toast), afterApply.toast);
    const inBounds = afterApply.items.every((it) =>
      Math.abs(it.x) + it.halfW <= 3.01 && Math.abs(it.z) + it.halfD <= 2.51);
    check('every dining piece sits inside the room bounds',
      inBounds, afterApply.items.map((it) => `${it.type}@(${it.x},${it.z})`).join(' '));
    // No two solid pieces overlap (rug is flat floor decor, so it is
    // excluded: the dining set is meant to stand on it).
    const solid = afterApply.items.filter((it) => it.type !== 'rug');
    let overlap = null;
    for (let a = 0; a < solid.length && !overlap; a++) {
      for (let b = a + 1; b < solid.length && !overlap; b++) {
        const A = solid[a], B = solid[b];
        const ox = (A.halfW + B.halfW) - Math.abs(A.x - B.x);
        const oz = (A.halfD + B.halfD) - Math.abs(A.z - B.z);
        if (ox > 0.02 && oz > 0.02) overlap = `${A.type} x ${B.type}`;
      }
    }
    check('no two solid pieces overlap', !overlap, overlap || 'clearances ok');
    const rug = afterApply.items.find((it) => it.type === 'rug');
    const table = afterApply.items.find((it) => it.type === 'dining-set');
    check('dining set stands on the rug',
      !!rug && !!table && rug.x === table.x && rug.z === table.z,
      rug && table ? `rug@(${rug.x},${rug.z}) table@(${table.x},${table.z})` : 'missing piece');
    check('applying the preset pushes one undo step',
      afterApply.undoDepth === 1, `depth=${afterApply.undoDepth}`);

    // Undo restores the living room; redo brings the dining room back.
    await page.evaluate(() => window.__3dbuild.undo());
    await sleep(200);
    const afterUndo = await page.evaluate(() => ({
      count: window.__3dbuild.state.items.length,
      types: window.__3dbuild.state.items.map((i) => i.userData.type).sort(),
    }));
    check('undo restores the living room (7 -> 8)',
      afterUndo.count === 8 && afterUndo.types.includes('sofa') && afterUndo.types.includes('tv-stand'),
      `count=${afterUndo.count}`);
    await page.evaluate(() => window.__3dbuild.redo());
    await sleep(200);
    const afterRedo = await page.evaluate(() => ({
      count: window.__3dbuild.state.items.length,
      hasDiningSet: window.__3dbuild.state.items.some((i) => i.userData.type === 'dining-set'),
    }));
    check('redo brings the dining room back (8 -> 7)',
      afterRedo.count === 7 && afterRedo.hasDiningSet, `count=${afterRedo.count}`);

    // Dining pieces survive a serialize round-trip (save/load shape).
    const expectedTypes = [...DINING_TYPES].sort();
    const roundTrip = await page.evaluate((expected) => {
      const T = window.__3dbuild;
      const parsed = JSON.parse(JSON.stringify(T.serialize()));
      const types = parsed.items.map((i) => i.type).sort();
      return JSON.stringify(types) === JSON.stringify(expected);
    }, expectedTypes);
    check('dining layout serializes for save/load', roundTrip);

    await page.screenshot({ path: SHOT });
    check('desktop screenshot written', true, SHOT);
    check('no console/page/request errors on desktop', problems.length === 0, problems.join(' | '));
    await ctx.close();

    // ---------- Mobile: tap the Dining Room preset button ----------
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
    await mpage.locator('#preset-group [data-preset="dining"]').tap();
    await sleep(400);
    const mApplied = await mpage.evaluate(() => {
      const T = window.__3dbuild;
      return {
        count: T.state.items.length,
        types: T.state.items.map((i) => i.userData.type).sort(),
      };
    });
    check('mobile: tap Dining Room applies the 7-piece layout',
      mApplied.count === 7 && JSON.stringify(mApplied.types) === JSON.stringify([...DINING_TYPES].sort()),
      `count=${mApplied.count}, types=${mApplied.types.join(', ')}`);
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
