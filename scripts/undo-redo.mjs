// Undo/redo verification for 3D Build.
//
//   node scripts/undo-redo.mjs
//
// Serves a throwaway copy of the repo on 127.0.0.1:8124, opens it in a
// desktop context and drives the real UI: add, undo, redo, keyboard
// shortcuts, drag-undo, rotate-undo, preset-undo, redo cleared by a new
// change, wall-color-undo, plus a mobile tap-undo check. Writes
// verify/undo-redo.png. Exits non-zero on any failure; prints PASS/FAIL
// per check.
//
// Same CDN note as scripts/mobile-touch.mjs: the app loads Three.js from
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
const TEST_COPY = '/tmp/3dbuild-test-copy-undo';
const PORT = 8124;
const URL = `http://127.0.0.1:${PORT}/`;
const SHOT = path.join(ROOT, 'verify/undo-redo.png');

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

// Screen point on an item that actually picks it, plus the screen delta
// that moves it to (tx, tz) on the floor (null target = no move).
const locateItem = (page, id, tx, tz) => page.evaluate(([id, tx, tz]) => {
  const T = window.__3dbuild;
  const it = T.state.items.find((i) => i.userData.id === id);
  if (!it) return null;
  it.updateMatrixWorld(true);
  const rect = T.renderer.domElement.getBoundingClientRect();
  const toScreen = (v) => { v.project(T.camera); return [rect.left + (v.x + 1) / 2 * rect.width, rect.top + (1 - v.y) / 2 * rect.height]; };
  const b = it.userData.bounds;
  const cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2;
  const hw = (b.maxX - b.minX) / 2, hd = (b.maxZ - b.minZ) / 2;
  let grab = null;
  for (const [fx, fz] of [[0, 0], [0.3, 0], [-0.3, 0], [0, 0.3], [0, -0.3]]) {
    for (const y of [0.35, 0.5, 0.2, 0.8]) {
      const p = toScreen(it.localToWorld(it.position.clone().set(cx + fx * hw, y, cz + fz * hd)));
      if (T.pickAt(p[0], p[1]) === it.userData.name) { grab = p; break; }
    }
    if (grab) break;
  }
  if (!grab) return null;
  const from = toScreen(it.position.clone().setY(0));
  const to = tx == null ? from : toScreen(it.position.clone().set(tx, 0, tz));
  return { grab, dx: to[0] - from[0], dy: to[1] - from[1] };
}, [id, tx ?? null, tz ?? null]);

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

    const count = () => page.evaluate(() => window.__3dbuild.state.items.length);
    const serialize = () => page.evaluate(() => JSON.stringify(window.__3dbuild.serialize()));
    const depths = () => page.evaluate(() => [window.__3dbuild.undoDepth, window.__3dbuild.redoDepth]);
    const btnState = () => page.evaluate(() => [
      document.getElementById('btn-undo').disabled,
      document.getElementById('btn-redo').disabled,
    ]);
    const itemByType = (type) => page.evaluate((type) => {
      const it = window.__3dbuild.state.items.find((i) => i.userData.type === type);
      return it ? { id: it.userData.id, x: +it.position.x.toFixed(2), z: +it.position.z.toFixed(2), rot: Math.round(it.rotation.y * 180 / Math.PI) } : null;
    }, type);

    const s0 = await serialize();
    check('fresh load has living-room preset (8 items)', (await count()) === 8, `${await count()} items`);
    check('undo/redo buttons start disabled', JSON.stringify(await btnState()) === '[true,true]', JSON.stringify(await btnState()));

    // 1. Add via catalog, undo/redo buttons.
    await page.click('#catalog-grid .catalog-item >> nth=0');
    await sleep(300);
    check('adding a catalog item makes 9 items', (await count()) === 9, `${await count()} items`);
    check('undo enabled after a change, redo disabled', JSON.stringify(await btnState()) === '[false,true]', JSON.stringify(await btnState()));
    check('undo depth is 1 after one change', (await depths())[0] === 1, `depths=${await depths()}`);

    await page.click('#btn-undo');
    await sleep(300);
    check('Undo button removes the added item', (await count()) === 8, `${await count()} items`);
    check('undone state equals the fresh state', (await serialize()) === s0);
    check('redo enabled after undo', JSON.stringify(await btnState()) === '[true,false]', JSON.stringify(await btnState()));

    await page.click('#btn-redo');
    await sleep(300);
    check('Redo button restores the added item', (await count()) === 9, `${await count()} items`);
    check('redo disabled after redo, undo enabled', JSON.stringify(await btnState()) === '[false,true]', JSON.stringify(await btnState()));

    // 2. Keyboard shortcuts: Ctrl+Z, Ctrl+Shift+Z, Ctrl+Y.
    await page.keyboard.press('Control+z');
    await sleep(300);
    check('Ctrl+Z undoes', (await count()) === 8, `${await count()} items`);
    await page.keyboard.press('Control+Shift+z');
    await sleep(300);
    check('Ctrl+Shift+Z redoes', (await count()) === 9, `${await count()} items`);
    await page.keyboard.press('Control+z');
    await sleep(300);
    await page.keyboard.press('Control+y');
    await sleep(300);
    check('Ctrl+Y redoes', (await count()) === 9, `${await count()} items`);

    // 3. Drag undo: mouse-drag the sofa, Ctrl+Z puts it back.
    const sofa = await itemByType('sofa');
    if (!sofa) throw new Error('no sofa in the living-room preset');
    const dloc = await locateItem(page, sofa.id, 1.5, 1);
    if (!dloc?.grab) throw new Error('no grabbable point for sofa');
    await page.mouse.move(dloc.grab[0], dloc.grab[1]);
    await page.mouse.down();
    await page.mouse.move(dloc.grab[0] + dloc.dx, dloc.grab[1] + dloc.dy, { steps: 20 });
    await page.mouse.up();
    await sleep(500);
    const sofaMoved = await itemByType('sofa');
    const moved = Math.hypot(sofaMoved.x - sofa.x, sofaMoved.z - sofa.z);
    check('mouse drag moves the sofa', moved > 0.3, `(${sofa.x},${sofa.z}) -> (${sofaMoved.x},${sofaMoved.z})`);
    await page.keyboard.press('Control+z');
    await sleep(300);
    const sofaBack = await itemByType('sofa');
    check('Ctrl+Z after a drag restores the position', Math.hypot(sofaBack.x - sofa.x, sofaBack.z - sofa.z) < 0.05, `-> (${sofaBack.x},${sofaBack.z}) want (${sofa.x},${sofa.z})`);

    // 4. Rotate undo: click the sofa to select, press R, undo.
    // Note: undo rebuilds items via applyLayout, so ids change — re-fetch.
    const sofa2 = await itemByType('sofa');
    const grab = await locateItem(page, sofa2.id);
    await page.mouse.click(grab.grab[0], grab.grab[1]);
    await sleep(300);
    const rotBefore = (await itemByType('sofa')).rot; // living preset sofa starts at 180°
    await page.keyboard.press('r');
    await sleep(300);
    const sofaRot = await itemByType('sofa');
    check('R rotates the selected sofa 45°', sofaRot.rot === (rotBefore + 45) % 360, `rot=${sofaRot.rot} (was ${rotBefore})`);
    await page.keyboard.press('Control+z');
    await sleep(300);
    const sofaRotBack = await itemByType('sofa');
    check('Ctrl+Z after R restores the original rotation', sofaRotBack.rot === rotBefore, `rot=${sofaRotBack.rot} (was ${rotBefore})`);

    // 5. Preset undo: bedroom preset, then undo restores the exact state.
    const beforePreset = await serialize();
    await page.click('[data-preset="bedroom"]');
    await sleep(400);
    const afterPreset = await serialize();
    check('bedroom preset changes the layout', afterPreset !== beforePreset, `${JSON.parse(afterPreset).items.length} items`);
    await page.click('#btn-undo');
    await sleep(300);
    check('undo after a preset restores the exact prior layout', (await serialize()) === beforePreset);

    // 6. A new change clears the redo stack.
    check('redo available after preset undo', (await depths())[1] === 1, `depths=${await depths()}`);
    await page.click('#catalog-grid .catalog-item >> nth=1');
    await sleep(300);
    check('new change clears redo', JSON.stringify(await btnState()) === '[false,true]', JSON.stringify(await btnState()));

    // 7. Wall-color undo.
    const wallBefore = await page.evaluate(() => window.__3dbuild.state.wallColor);
    await page.click('#wall-colors .swatch >> nth=1'); // Sage, not the default
    await sleep(300);
    const wallAfter = await page.evaluate(() => window.__3dbuild.state.wallColor);
    check('wall swatch changes the wall color', wallAfter !== wallBefore, `${wallBefore} -> ${wallAfter}`);
    await page.click('#btn-undo');
    await sleep(300);
    check('undo restores the wall color', (await page.evaluate(() => window.__3dbuild.state.wallColor)) === wallBefore);

    await page.screenshot({ path: SHOT });
    check('desktop screenshot written', true, SHOT);
    check('no console/page/request errors on desktop', problems.length === 0, problems.join(' | '));
    await ctx.close();

    // ---------- Mobile: tap undo ----------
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
    const mcount = () => mpage.evaluate(() => window.__3dbuild.state.items.length);
    const m0 = await mcount();
    await mpage.tap('#catalog-grid .catalog-item >> nth=0');
    await sleep(300);
    check('mobile: tap adds an item', (await mcount()) === m0 + 1, `${m0} -> ${await mcount()}`);
    await mpage.tap('#btn-undo');
    await sleep(300);
    check('mobile: tap Undo removes it', (await mcount()) === m0, `${await mcount()} items`);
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
