// Mobile touch verification for 3D Build.
//
//   node scripts/mobile-touch.mjs
//
// Serves a throwaway copy of the repo on 127.0.0.1:8123, opens it in a
// 390x844 touch context (iPhone-sized), and checks the touch gestures that
// were broken before the mobile pass, plus a desktop mouse regression.
// Writes verify/mobile-390x844.png (and -props.png). Exits non-zero on
// any failure; prints PASS/FAIL per check. No video, no uploads.
//
// Note: the app loads Three.js from the jsdelivr CDN, which this sandbox's
// headless Chromium cannot reach through its proxy. The test copy therefore
// vendors the exact same Three.js r160 files (downloaded from the CDN) and
// rewrites only the import map in the copy — the repo itself stays CDN-only
// and is untouched by this script.
import { chromium } from 'playwright';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const TEST_COPY = '/tmp/3dbuild-test-copy';
const PORT = 8123;
const URL = `http://127.0.0.1:${PORT}/`;
const SHOT = path.join(ROOT, 'verify/mobile-390x844.png');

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
    // ---------- Mobile context ----------
    const ctx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: 2,
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
    });
    const page = await ctx.newPage();
    const problems = [];
    page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
    page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
    page.on('requestfailed', (r) => problems.push('request failed: ' + r.url()));
    page.on('response', (r) => { if (r.status() >= 400) problems.push(`HTTP ${r.status()}: ${r.url()}`); });

    await page.goto(URL, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.__3dbuild && document.querySelectorAll('#catalog-grid .catalog-item').length >= 12);
    await sleep(500);
    const cdp = await ctx.newCDPSession(page);

    const state = () => page.evaluate(() => window.__3dbuild.serialize());
    const cam = () => page.evaluate(() => ({
      azimuth: window.__3dbuild.controls.getAzimuthalAngle(),
      distance: window.__3dbuild.controls.getDistance(),
    }));
    const itemPos = (id) => page.evaluate((id) => {
      const it = window.__3dbuild.state.items.find((i) => i.userData.id === id);
      return it ? [+it.position.x.toFixed(2), +it.position.z.toFixed(2)] : null;
    }, id);
    const selectedId = () => page.evaluate(() => window.__3dbuild.state.selected?.userData.id ?? null);

    // Screen point on an item, and the screen delta that moves it to (tx, tz).
    const locateItem = (id, tx, tz) => page.evaluate(([id, tx, tz]) => {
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
      const from = toScreen(it.position.clone().setY(0));
      const to = tx == null ? from : toScreen(it.position.clone().set(tx, 0, tz));
      return { grab, dx: to[0] - from[0], dy: to[1] - from[1] };
    }, [id, tx ?? null, tz ?? null]);

    const emptyPoint = () => page.evaluate(() => {
      const T = window.__3dbuild;
      const rect = T.renderer.domElement.getBoundingClientRect();
      for (const fy of [0.12, 0.2, 0.08, 0.3]) {
        for (const fx of [0.5, 0.4, 0.6, 0.3, 0.7]) {
          const x = rect.left + rect.width * fx, y = rect.top + rect.height * fy;
          if (T.pickAt(x, y) === null) return [x, y];
        }
      }
      return null;
    });

    // One-finger touch drag via CDP (Playwright's touchscreen has no drag).
    async function touchDrag(x0, y0, x1, y1, steps = 12) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y: y0, id: 1 }] });
      for (let i = 1; i <= steps; i++) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + (x1 - x0) * i / steps, y: y0 + (y1 - y0) * i / steps, id: 1 }] });
        await sleep(16);
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await sleep(800); // damping settles
    }
    // Two-finger pinch: points start `gap0` apart, end `gap1` apart.
    async function pinch(cx, cy, gap0, gap1, steps = 10) {
      const pts = (gap) => [{ x: cx - gap / 2, y: cy, id: 1 }, { x: cx + gap / 2, y: cy, id: 2 }];
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts(gap0) });
      for (let i = 1; i <= steps; i++) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pts(gap0 + (gap1 - gap0) * i / steps) });
        await sleep(16);
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await sleep(800);
    }

    const fresh = await state();
    check('fresh load has living-room preset (8 items)', fresh.items.length === 8, `${fresh.items.length} items`);

    // 1. Layout fits a 390px phone: no horizontal overflow, canvas visible.
    const layout = await page.evaluate(() => {
      const c = document.getElementById('scene-canvas').getBoundingClientRect();
      const btn = document.querySelector('#topbar .btn').getBoundingClientRect();
      return { scrollW: document.documentElement.scrollWidth, innerW: window.innerWidth, canvasW: c.width, canvasH: c.height, btnH: btn.height };
    });
    check('no horizontal overflow at 390px', layout.scrollW <= layout.innerW + 1, `scrollWidth ${layout.scrollW} vs ${layout.innerW}`);
    check('canvas is visible on mobile', layout.canvasW >= 300 && layout.canvasH >= 200, `${Math.round(layout.canvasW)}x${Math.round(layout.canvasH)}`);
    check('topbar buttons are thumb-sized (>=44px)', layout.btnH >= 44, `${Math.round(layout.btnH)}px`);

    // Evidence screenshot from the initial camera, before any gestures move it.
    await page.screenshot({ path: SHOT });
    check('mobile screenshot written', true, SHOT);

    // 2. Tap selects an item.
    const firstId = (await page.evaluate(() => window.__3dbuild.state.items[0].userData.id));
    const grab0 = await locateItem(firstId);
    if (!grab0?.grab) throw new Error('no grabbable point for first item');
    await page.touchscreen.tap(grab0.grab[0], grab0.grab[1]);
    await sleep(400);
    check('tap selects the tapped item', (await selectedId()) === firstId, `selected=${await selectedId()} want=${firstId}`);

    // 3. One-finger touch drag moves furniture without orbiting.
    const beforePos = await itemPos(firstId);
    const beforeCam = await cam();
    const locDrag = await locateItem(firstId, beforePos[0] + 1.0, beforePos[1] + 0.5);
    await touchDrag(locDrag.grab[0], locDrag.grab[1], locDrag.grab[0] + locDrag.dx, locDrag.grab[1] + locDrag.dy);
    const afterPos = await itemPos(firstId);
    const afterCam = await cam();
    const moved = Math.hypot(afterPos[0] - beforePos[0], afterPos[1] - beforePos[1]);
    check('touch drag moves furniture', moved > 0.3, `${beforePos} -> ${afterPos}`);
    check('touch drag does not orbit the camera', Math.abs(afterCam.azimuth - beforeCam.azimuth) < 0.05, `azimuth ${beforeCam.azimuth.toFixed(3)} -> ${afterCam.azimuth.toFixed(3)}`);

    // 4. One-finger drag from empty floor orbits.
    const empty = await emptyPoint();
    if (!empty) throw new Error('no empty floor point to orbit from');
    const orb0 = await cam();
    await touchDrag(empty[0], empty[1], empty[0] - 90, empty[1]);
    const orb1 = await cam();
    check('one-finger drag on empty floor orbits', Math.abs(orb1.azimuth - orb0.azimuth) > 0.05, `azimuth ${orb0.azimuth.toFixed(3)} -> ${orb1.azimuth.toFixed(3)}`);

    // 5. Pinch starting ON furniture zooms (the pre-fix bug: it did nothing).
    const grab1 = await locateItem(firstId);
    const pin0 = await cam();
    await pinch(grab1.grab[0], grab1.grab[1], 80, 200);
    const pin1 = await cam();
    check('pinch starting on furniture zooms in', pin1.distance < pin0.distance - 0.3, `distance ${pin0.distance.toFixed(2)} -> ${pin1.distance.toFixed(2)}`);

    // 6. Orbit mode: one finger starting on furniture orbits, item stays put.
    await page.tap('#btn-orbit-mode');
    await sleep(300);
    check('Move/Orbit button switches to Orbit', (await page.evaluate(() => document.getElementById('btn-orbit-mode').textContent)) === 'Orbit');
    const omPos0 = await itemPos(firstId);
    const omCam0 = await cam();
    const grab2 = await locateItem(firstId);
    await touchDrag(grab2.grab[0], grab2.grab[1], grab2.grab[0] - 80, grab2.grab[1]);
    const omPos1 = await itemPos(firstId);
    const omCam1 = await cam();
    check('Orbit mode: drag on furniture orbits', Math.abs(omCam1.azimuth - omCam0.azimuth) > 0.05, `azimuth ${omCam0.azimuth.toFixed(3)} -> ${omCam1.azimuth.toFixed(3)}`);
    check('Orbit mode: furniture does not move', Math.hypot(omPos1[0] - omPos0[0], omPos1[1] - omPos0[1]) < 0.05, `${omPos0} -> ${omPos1}`);
    await page.tap('#btn-orbit-mode');
    await sleep(200);

    // 7. Panel tabs switch on mobile.
    await page.tap('#mobile-panel-tabs [data-panel="props"]');
    await sleep(300);
    const tabs = await page.evaluate(() => ({
      props: getComputedStyle(document.getElementById('props-panel')).display,
      catalog: getComputedStyle(document.getElementById('catalog-panel')).display,
    }));
    check('Properties tab shows props, hides catalog', tabs.props !== 'none' && tabs.catalog === 'none', JSON.stringify(tabs));
    await page.tap('#mobile-panel-tabs [data-panel="catalog"]');
    await sleep(300);

    // 8. Screenshot for the record (item selected, props tab). Reset the
    // camera first: the gestures above orbited it behind the walls.
    await page.evaluate(() => {
      const T = window.__3dbuild;
      T.camera.position.set(5.4, 4.8, 7.0);
      T.controls.target.set(0, 0.2, -0.2);
      T.controls.update();
    });
    await sleep(400);
    const grab3 = await locateItem(firstId);
    await page.touchscreen.tap(grab3.grab[0], grab3.grab[1]);
    await sleep(400);
    await page.tap('#mobile-panel-tabs [data-panel="props"]');
    await sleep(300);
    await page.screenshot({ path: path.join(ROOT, 'verify/mobile-390x844-props.png') });

    check('no console/page/request errors on mobile', problems.length === 0, problems.join(' | '));
    await ctx.close();

    // ---------- Desktop regression (mouse) ----------
    const dctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const dpage = await dctx.newPage();
    const dproblems = [];
    dpage.on('console', (m) => { if (m.type() === 'error') dproblems.push('console: ' + m.text()); });
    dpage.on('pageerror', (e) => dproblems.push('pageerror: ' + e.message));
    await dpage.goto(URL, { waitUntil: 'networkidle' });
    await dpage.waitForFunction(() => window.__3dbuild && document.querySelectorAll('#catalog-grid .catalog-item').length >= 12);
    await sleep(400);
    const did = await dpage.evaluate(() => window.__3dbuild.state.items.find((i) => i.userData.type === 'sofa').userData.id);
    // Same pick-verified grab point as the mobile checks: a point that
    // actually picks this item, plus the screen delta to move it to (1.5, 1).
    const dloc = await dpage.evaluate(([id]) => {
      const T = window.__3dbuild;
      const it = T.state.items.find((i) => i.userData.id === id);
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
      const to = toScreen(it.position.clone().set(1.5, 0, 1));
      return { grab, dx: to[0] - from[0], dy: to[1] - from[1] };
    }, [did]);
    if (!dloc?.grab) throw new Error('no grabbable point for desktop sofa');
    const dpos0 = await dpage.evaluate((id) => { const it = window.__3dbuild.state.items.find((i) => i.userData.id === id); return [it.position.x, it.position.z]; }, did);
    await dpage.mouse.move(dloc.grab[0], dloc.grab[1]);
    await dpage.mouse.down();
    await dpage.mouse.move(dloc.grab[0] + dloc.dx, dloc.grab[1] + dloc.dy, { steps: 20 });
    await dpage.mouse.up();
    await sleep(500);
    const dpos1 = await dpage.evaluate((id) => { const it = window.__3dbuild.state.items.find((i) => i.userData.id === id); return [it.position.x, it.position.z]; }, did);
    check('desktop mouse drag still moves furniture', Math.hypot(dpos1[0] - dpos0[0], dpos1[1] - dpos0[1]) > 0.3, `${dpos0.map((v) => v.toFixed(2))} -> ${dpos1.map((v) => v.toFixed(2))}`);
    check('no console/page errors on desktop', dproblems.length === 0, dproblems.join(' | '));
    await dctx.close();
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
