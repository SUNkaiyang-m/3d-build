// Screenshots for the README, plus checks for the view switch, the window
// exterior, and share links.
//
//   node scripts/capture-readme.mjs
//
// Writes docs/images/*.png and docs/social-preview.png. Uses a throwaway
// copy with Three.js vendored, same approach as scripts/mobile-touch.mjs,
// so a headless browser does not have to reach the jsDelivr CDN.
import { chromium } from 'playwright';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const TEST_COPY = '/tmp/3dbuild-shot-copy';
const PORT = 8124;
const URL = `http://127.0.0.1:${PORT}/`;
const OUT = path.join(ROOT, 'docs/images');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
}

async function prepareTestCopy() {
  await fs.rm(TEST_COPY, { recursive: true, force: true });
  await fs.cp(ROOT, TEST_COPY, {
    recursive: true,
    filter: (src) => !src.includes('/.git') && !src.includes('/node_modules'),
  });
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
  await fs.mkdir(OUT, { recursive: true });
  let exitCode = 0;
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
  try {
    const ctx = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      permissions: ['clipboard-read', 'clipboard-write'],
    });
    const page = await ctx.newPage();
    const problems = [];
    page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
    page.on('pageerror', (e) => problems.push(e.message));
    await page.goto(URL, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.__3dbuild && document.querySelectorAll('#catalog-grid .catalog-item').length >= 12);
    await sleep(600);

    const boot = await page.evaluate(() => ({
      items: window.__3dbuild.state.items.length,
      topScroll: document.getElementById('topbar').scrollHeight,
      topClient: document.getElementById('topbar').clientHeight,
      sky: window.__3dbuild.exterior.canvas.getContext('2d').getImageData(700, 70, 1, 1).data.slice(0, 3).join(','),
    }));
    check('living room loads with 8 items', boot.items === 8, String(boot.items));
    check('toolbar fits on one row at 1280px', boot.topScroll <= boot.topClient + 1, `scroll ${boot.topScroll} client ${boot.topClient}`);
    await page.screenshot({ path: path.join(OUT, 'wide-day.png') });

    await page.click('#view-switch [data-view="eye"]');
    await sleep(900);
    const eye = await page.evaluate(() => ({
      y: window.__3dbuild.camera.position.y,
      active: document.querySelector('#view-switch [data-view="eye"]').classList.contains('active'),
    }));
    check('Eye view moves the camera inside the room', eye.y > 1.2 && eye.y < 2.2 && eye.active, `y=${eye.y.toFixed(2)} active=${eye.active}`);

    await page.click('#lighting-options [data-light="haunted"]');
    await page.evaluate(() => window.__3dbuild.addItem('pumpkin', { x: 1.15, z: -1.45, rotation: 20 }));
    await sleep(400);
    const haunted = await page.evaluate(() => ({
      lighting: window.__3dbuild.state.lighting,
      sky: window.__3dbuild.exterior.canvas.getContext('2d').getImageData(700, 70, 1, 1).data.slice(0, 3).join(','),
      glow: window.__3dbuild.state.items.some((it) => it.userData.pumpkinGlow && it.userData.pumpkinGlow.intensity > 0),
    }));
    check('Haunted Night repaints the view outside the window', haunted.lighting === 'haunted' && haunted.sky !== boot.sky, `${boot.sky} -> ${haunted.sky}`);
    check('jack-o\'-lantern face light is on', haunted.glow);
    await page.screenshot({ path: path.join(OUT, 'eye-haunted.png') });

    await page.click('#view-switch [data-view="plan"]');
    await sleep(900);
    const plan = await page.evaluate(() => window.__3dbuild.camera.position.y);
    check('Plan view is above the room', plan > 7, `y=${plan.toFixed(2)}`);
    await page.screenshot({ path: path.join(OUT, 'plan.png') });

    // Social card: 1280×640, help bar hidden so the image is not cut mid-sentence.
    await page.setViewportSize({ width: 1280, height: 640 });
    await page.evaluate(() => { document.getElementById('helpbar').style.display = 'none'; });
    await page.click('#view-switch [data-view="eye"]');
    await sleep(900);
    await page.screenshot({ path: path.join(ROOT, 'docs/social-preview.png') });
    await page.evaluate(() => { document.getElementById('helpbar').style.display = ''; });
    await page.setViewportSize({ width: 1280, height: 800 });

    await page.click('#btn-share');
    await sleep(200);
    const toast = await page.locator('#toast').innerText();
    check('Share confirms the link was copied', /Link copied/.test(toast), toast);
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    check('copied URL carries a #room= hash', copied.includes('#room='), copied.slice(0, 80));

    const ctx2 = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page2 = await ctx2.newPage();
    const problems2 = [];
    page2.on('pageerror', (e) => problems2.push(e.message));
    await page2.goto(copied, { waitUntil: 'networkidle' });
    await page2.waitForFunction(() => window.__3dbuild && window.__3dbuild.state.items.length > 0);
    await sleep(400);
    const restored = await page2.evaluate(() => ({
      hash: location.hash,
      lighting: window.__3dbuild.state.lighting,
      count: window.__3dbuild.state.items.length,
      types: window.__3dbuild.state.items.map((it) => it.userData.type).sort(),
    }));
    const original = await page.evaluate(() => ({
      lighting: window.__3dbuild.state.lighting,
      count: window.__3dbuild.state.items.length,
      types: window.__3dbuild.state.items.map((it) => it.userData.type).sort(),
    }));
    check('shared link opens the same room', restored.lighting === original.lighting && restored.count === original.count && restored.types.join() === original.types.join(), `${restored.count} items, ${restored.lighting}, hash="${restored.hash}"`);
    check('hash is cleared after the room loads', restored.hash === '', restored.hash);
    await ctx2.close();

    const ctx3 = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page3 = await ctx3.newPage();
    await page3.goto(URL + '#room=@@@@', { waitUntil: 'networkidle' });
    await page3.waitForFunction(() => window.__3dbuild);
    await sleep(300);
    const bad = await page3.evaluate(() => ({
      toast: document.getElementById('toast').textContent,
      hidden: document.getElementById('toast').classList.contains('hidden'),
      items: window.__3dbuild.state.items.length,
    }));
    check('bad link shows an error and keeps a room', !bad.hidden && /Could not open link/.test(bad.toast) && bad.items === 8, bad.toast);
    await ctx3.close();

    // Mouse drag still moves a sofa after the closer zoom limit.
    await page.click('#view-switch [data-view="wide"]');
    await sleep(900);
    await page.evaluate(() => window.__3dbuild.select(null));
    const drag = await page.evaluate(() => {
      const T = window.__3dbuild;
      const it = T.state.items.find((i) => i.userData.type === 'sofa');
      it.updateMatrixWorld(true);
      const rect = T.renderer.domElement.getBoundingClientRect();
      const toScreen = (v) => {
        v.project(T.camera);
        return [rect.left + (v.x + 1) / 2 * rect.width, rect.top + (1 - v.y) / 2 * rect.height];
      };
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
      const to = toScreen(it.position.clone().set(it.position.x + 0.8, 0, it.position.z));
      return { grab, dx: to[0] - from[0], dy: to[1] - from[1], id: it.userData.id };
    });
    if (!drag?.grab) throw new Error('no grabbable point for sofa');
    const before = await page.evaluate((id) => {
      const it = window.__3dbuild.state.items.find((i) => i.userData.id === id);
      return [it.position.x, it.position.z];
    }, drag.id);
    await page.mouse.move(drag.grab[0], drag.grab[1]);
    await page.mouse.down();
    await page.mouse.move(drag.grab[0] + drag.dx, drag.grab[1] + drag.dy, { steps: 12 });
    await page.mouse.up();
    await sleep(200);
    const after = await page.evaluate((id) => {
      const it = window.__3dbuild.state.items.find((i) => i.userData.id === id);
      return [it.position.x, it.position.z];
    }, drag.id);
    check('mouse drag still moves furniture', Math.hypot(after[0] - before[0], after[1] - before[1]) > 0.25, `${before.map((n) => n.toFixed(2))} -> ${after.map((n) => n.toFixed(2))}`);
    check('no page errors', problems.length === 0 && problems2.length === 0, [...problems, ...problems2].join(' | '));

    await ctx.close();
  } finally {
    await browser.close();
    srv.kill();
  }
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  if (failed.length) exitCode = 1;
  process.exit(exitCode);
}

main().catch((e) => { console.error('FAIL  harness:', e); process.exit(1); });
