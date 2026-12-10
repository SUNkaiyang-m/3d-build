// Room size customization verification for 3D Build.
//
//   node scripts/room-size.mjs
//
// Serves a throwaway copy of the repo on 127.0.0.1:8128, opens it in a
// desktop context and a mobile touch context, and drives the real UI:
// the Properties panel offers 4 room sizes (Small 4×3.5, Medium 6×5,
// Large 8×6, XL 10×7); picking one rebuilds the room shell (walls,
// floor, window, shadow frustum, camera framing), clamps every piece of
// furniture inside the new walls without deleting anything, updates the
// position sliders, pushes one undo step, and persists the size in the
// serialized layout. Writes verify/room-size.png (desktop screenshot of
// the XL room). Exits non-zero on any failure; prints PASS/FAIL per check.
//
// Same CDN note as scripts/new-layout-preset.mjs: the app loads Three.js
// from jsdelivr, which headless Chromium here cannot reach, so the test
// copy vendors the exact same Three.js r160 files and rewrites only the
// import map in the copy — the repo itself stays CDN-only.
import { chromium } from 'playwright';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const TEST_COPY = '/tmp/3dbuild-test-copy-roomsize';
const PORT = 8128;
const URL = `http://127.0.0.1:${PORT}/`;
const SHOT = path.join(ROOT, 'verify/room-size.png');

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

// Axis-aligned footprint of every item, from its rotated local bounds.
function roomState() {
  const T = window.__3dbuild;
  const items = T.state.items.map((i) => {
    const f = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };
    const c = Math.cos(i.rotation.y), s = Math.sin(i.rotation.y);
    const b = i.userData.bounds;
    for (const x of [b.minX, b.maxX]) {
      for (const z of [b.minZ, b.maxZ]) {
        const wx = x * c + z * s, wz = -x * s + z * c;
        f.minX = Math.min(f.minX, wx); f.maxX = Math.max(f.maxX, wx);
        f.minZ = Math.min(f.minZ, wz); f.maxZ = Math.max(f.maxZ, wz);
      }
    }
    return { type: i.userData.type, x: +i.position.x.toFixed(2), z: +i.position.z.toFixed(2), f };
  });
  return {
    room: T.roomSize,
    count: T.state.items.length,
    items,
    undoDepth: T.undoDepth,
    redoDepth: T.redoDepth,
    toast: document.getElementById('toast').textContent,
    serialized: JSON.parse(JSON.stringify(T.serialize())),
    posX: { min: +document.getElementById('pos-x').min, max: +document.getElementById('pos-x').max },
    posZ: { min: +document.getElementById('pos-z').min, max: +document.getElementById('pos-z').max },
    activeSize: document.querySelector('#room-size-options .btn.active')?.textContent || '',
    cameraPos: T.camera.position.toArray().map((v) => +v.toFixed(1)),
    maxDistance: T.controls.maxDistance,
  };
}

function insideRoom(st, eps = 0.02) {
  return st.items.every((it) =>
    it.x + it.f.minX >= -st.room.w / 2 - eps && it.x + it.f.maxX <= st.room.w / 2 + eps &&
    it.z + it.f.minZ >= -st.room.d / 2 - eps && it.z + it.f.maxZ <= st.room.d / 2 + eps);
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

    const sizes = await page.evaluate(() =>
      [...document.querySelectorAll('#room-size-options .btn')].map((el) => `${el.dataset.w}×${el.dataset.d}`));
    check('Properties panel offers 4 room sizes',
      sizes.length === 4 && sizes.join(',') === '4×3.5,6×5,8×6,10×7', sizes.join(', '));

    const initial = await page.evaluate(roomState);
    check('fresh load defaults to the 6×5 Medium room',
      initial.room.w === 6 && initial.room.d === 5 && initial.count === 8,
      `${initial.room.w}×${initial.room.d}, ${initial.count} items`);
    check('fresh load: every living-room piece is inside the room', insideRoom(initial));
    check('Medium size button is active on load', /Medium/.test(initial.activeSize), initial.activeSize);
    // The living-room bookshelf preset says x=-2.75, but its rotated
    // footprint is clamped to -2.72 on placement; undo must restore that
    // actual position, not the literal preset value.
    const initialBookshelfX = initial.items.find((it) => it.type === 'bookshelf')?.x;

    // Shrink to Small: furniture must be clamped in, none deleted.
    await page.locator('#room-size-options [data-w="4"]').click();
    await sleep(400);
    const small = await page.evaluate(roomState);
    check('clicking Small resizes the room to 4×3.5',
      small.room.w === 4 && small.room.d === 3.5, `${small.room.w}×${small.room.d}`);
    check('shrinking keeps all 8 items (nothing deleted)', small.count === 8, `count=${small.count}`);
    check('after shrinking, every piece is clamped inside the new walls',
      insideRoom(small), small.items.map((it) => `${it.type}@(${it.x},${it.z})`).join(' '));
    check('toast confirms the resize', /Room resized to 4 × 3\.5 m/.test(small.toast), small.toast);
    check('Small size button is now active', /Small/.test(small.activeSize), small.activeSize);
    check('resize pushes one undo step', small.undoDepth === 1, `depth=${small.undoDepth}`);
    check('serialized layout carries the new room size',
      small.serialized.roomSize?.w === 4 && small.serialized.roomSize?.d === 3.5,
      JSON.stringify(small.serialized.roomSize));

    // Undo restores Medium; redo returns to Small.
    await page.evaluate(() => window.__3dbuild.undo());
    await sleep(200);
    const afterUndo = await page.evaluate(roomState);
    check('undo restores the 6×5 room',
      afterUndo.room.w === 6 && afterUndo.room.d === 5 && afterUndo.count === 8,
      `${afterUndo.room.w}×${afterUndo.room.d}`);
    check('undo restores the pre-shrink positions (bookshelf back at the wall)',
      afterUndo.items.some((it) => it.type === 'bookshelf' && Math.abs(it.x - initialBookshelfX) < 0.01),
      afterUndo.items.filter((it) => it.type === 'bookshelf').map((it) => `(${it.x},${it.z})`).join(' '));
    await page.evaluate(() => window.__3dbuild.redo());
    await sleep(200);
    const afterRedo = await page.evaluate(roomState);
    check('redo returns to the 4×3.5 room',
      afterRedo.room.w === 4 && afterRedo.room.d === 3.5, `${afterRedo.room.w}×${afterRedo.room.d}`);

    // Position sliders follow the room: select the sofa and check ranges.
    await page.evaluate(() => {
      const T = window.__3dbuild;
      T.select(T.state.items.find((i) => i.userData.type === 'sofa'));
    });
    await sleep(200);
    const sliderSmall = await page.evaluate(roomState);
    check('position sliders span the small room (±2 / ±1.75)',
      sliderSmall.posX.min === -2 && sliderSmall.posX.max === 2 &&
      sliderSmall.posZ.min === -1.75 && sliderSmall.posZ.max === 1.75,
      `x[${sliderSmall.posX.min},${sliderSmall.posX.max}] z[${sliderSmall.posZ.min},${sliderSmall.posZ.max}]`);

    // Grow to XL: camera reframes and nothing leaves the room.
    await page.locator('#room-size-options [data-w="10"]').click();
    await sleep(400);
    const xl = await page.evaluate(roomState);
    check('clicking XL resizes the room to 10×7',
      xl.room.w === 10 && xl.room.d === 7, `${xl.room.w}×${xl.room.d}`);
    check('growing keeps all items inside the room', insideRoom(xl));
    check('camera reframes for the XL room (further back than Medium)',
      xl.cameraPos[2] > 7 && xl.maxDistance >= 14,
      `cam z=${xl.cameraPos[2]}, maxDistance=${xl.maxDistance}`);
    const sliderXL = await page.evaluate(roomState);
    check('position sliders span the XL room (±5 / ±3.5)',
      sliderXL.posX.min === -5 && sliderXL.posX.max === 5 &&
      sliderXL.posZ.min === -3.5 && sliderXL.posZ.max === 3.5,
      `x[${sliderXL.posX.min},${sliderXL.posX.max}] z[${sliderXL.posZ.min},${sliderXL.posZ.max}]`);

    // Clicking the active size adds no undo step.
    const depthBefore = xl.undoDepth;
    await page.locator('#room-size-options [data-w="10"]').click();
    await sleep(200);
    const depthAfter = await page.evaluate(() => window.__3dbuild.undoDepth);
    check('clicking the already-active size adds no undo step',
      depthAfter === depthBefore, `depth ${depthBefore} -> ${depthAfter}`);

    // A saved layout round-trips the room size (serialize -> applyLayout,
    // the same path Load and Import use).
    const roundTrip = await page.evaluate(() => {
      const T = window.__3dbuild;
      const snap = JSON.parse(JSON.stringify(T.serialize())); // XL room, 8 items
      T.applyPreset('living'); // still XL room, different items
      T.applyLayout(JSON.parse(JSON.stringify(snap)));
      return {
        room: T.roomSize,
        count: T.state.items.length,
        snapRoom: snap.roomSize,
      };
    });
    check('applyLayout restores the saved XL room size and items',
      roundTrip.room.w === 10 && roundTrip.room.d === 7 && roundTrip.count === 8,
      `${roundTrip.room.w}×${roundTrip.room.d}, ${roundTrip.count} items`);

    // Invalid room size is rejected by validation (bad import changes nothing).
    const invalidRejected = await page.evaluate(() => {
      const T = window.__3dbuild;
      const before = { room: { ...T.roomSize }, count: T.state.items.length };
      let threw = false;
      try {
        T.applyLayout({ version: 1, roomSize: { w: 9, d: 9 }, items: [] });
      } catch { threw = true; }
      const setOk = T.setRoomSize(9, 9);
      return threw && !setOk &&
        T.roomSize.w === before.room.w && T.roomSize.d === before.room.d &&
        T.state.items.length === before.count;
    });
    check('unknown room size (9×9) is rejected by both paths, room unchanged', invalidRejected);

    await page.screenshot({ path: SHOT });
    check('desktop screenshot written', true, SHOT);
    check('no console/page/request errors on desktop', problems.length === 0, problems.join(' | '));
    await ctx.close();

    // ---------- Mobile: tap Large ----------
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
    // Properties panel is behind the bottom tab on mobile.
    await mpage.locator('#mobile-panel-tabs [data-panel="props"]').tap();
    await sleep(200);
    await mpage.locator('#room-size-options [data-w="8"]').tap();
    await sleep(400);
    const mLarge = await mpage.evaluate(roomState);
    check('mobile: tap Large resizes the room to 8×6',
      mLarge.room.w === 8 && mLarge.room.d === 6, `${mLarge.room.w}×${mLarge.room.d}`);
    check('mobile: all items stay inside the 8×6 room', insideRoom(mLarge));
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
