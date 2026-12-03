// Records the ~2 minute Kiroween 2026 demo of the live 3D Build site.
//
//   node demo-video/record-demo.mjs
//
// Output: demo-video/3d-build-demo.webm (1280x720). Work files (raw video,
// exported layout JSON, timeline.json) go to demo-video/out/. Both are
// git-ignored. Every step is a real mouse/keyboard action on the page; the
// window.__3dbuild debug handle is only *read* to find where an item is on
// screen and to check results.
//
// Env: DEMO_URL (default: GitHub Pages), HEADED=1 to show the browser.

import { chromium } from 'playwright';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const URL = process.env.DEMO_URL || 'https://sunkaiyang-m.github.io/3d-build/';
const OUT_VIDEO = path.join(HERE, '3d-build-demo.webm');
const WORK = path.join(HERE, 'out');
const VIEW = { width: 1280, height: 720 };

// Storyboard: caption text and the second (video time) each scene must end at.
const SCENES = [
  { end: 10, caption: '3D Build — furnish a room in your browser, no sign-up.' },
  { end: 35, caption: 'Drag to move, rotate in 45° steps.' },
  { end: 55, caption: 'Recolor, change walls, swap floors.' },
  { end: 75, caption: 'Same room, three moods — plus Haunted Night.' },
  { end: 90, caption: 'One-click layouts: bedroom, office.' },
  { end: 110, caption: 'Layouts are portable JSON.' },
  { end: 121, caption: 'Open source, MIT, built with Kiro.' },
];

// Selectors, taken from index.html and js/main.js (catalog buttons are
// generated from CATALOG in js/furniture.js: button.catalog-item > span.name).
const SEL = {
  canvas: '#scene-canvas',
  preset: (key) => `#preset-group [data-preset="${key}"]`, // living | bedroom | office
  save: '#btn-save',
  exportJson: '#btn-export',
  importJson: '#btn-import',
  clearAll: '#btn-clear',
  itemColor: (hex) => `#item-colors .swatch[data-hex="${hex}"]`,
  wallColor: (hex) => `#wall-colors .swatch[data-hex="${hex}"]`,
  floor: (key) => `#floor-options [data-floor="${key}"]`, // light-wood | dark-wood | tile | carpet
  light: (key) => `#lighting-options [data-light="${key}"]`, // day | sunset | night | haunted
  lampsToggle: '#toggle-lamps',
  count: '#item-count',
};
const TERRACOTTA = '#d9a08a'; // WALL_COLORS in main.js
const MUSTARD = '#d9a441'; // ITEM_COLORS in main.js

// ---------- In-page overlay: visible cursor, click ripple, key badge, caption ----------
function installOverlay(firstCaption) {
  const install = () => {
    if (document.getElementById('__demo-cursor')) return;
    const css = document.createElement('style');
    css.textContent = `
      #__demo-cursor { position: fixed; left: 0; top: 0; width: 24px; height: 28px; z-index: 2147483647;
        pointer-events: none; transform: translate(-100px, -100px); }
      #__demo-cursor svg { display: block; transition: transform .08s; transform-origin: 2px 2px; }
      #__demo-cursor.down svg { transform: scale(.85); }
      .__demo-ripple { position: fixed; width: 36px; height: 36px; margin: -18px 0 0 -18px; border-radius: 50%;
        border: 3px solid rgba(79,140,255,.95); z-index: 2147483646; pointer-events: none;
        animation: __demo-ripple .5s ease-out forwards; }
      @keyframes __demo-ripple { from { transform: scale(.3); opacity: 1; } to { transform: scale(1.5); opacity: 0; } }
      #__demo-key { position: fixed; top: 74px; left: 50%; transform: translateX(-50%); z-index: 2147483646;
        pointer-events: none; background: #fff; color: #111; border: 2px solid #111; border-bottom-width: 5px;
        border-radius: 8px; padding: 6px 16px; font: 700 22px "Segoe UI", system-ui, sans-serif; display: none; }
      #__demo-caption { position: fixed; left: 0; right: 0; bottom: 0; height: 44px; z-index: 2147483645;
        display: flex; align-items: center; justify-content: center; background: #000; color: #fff;
        font: 600 20px "Segoe UI", system-ui, sans-serif; letter-spacing: .2px; pointer-events: none; }`;
    document.head.appendChild(css);
    const cursor = document.createElement('div');
    cursor.id = '__demo-cursor';
    cursor.innerHTML = '<svg width="24" height="28" viewBox="0 0 24 28"><path d="M2 2 L2 22 L7.5 16.5 L11.5 25 L15 23.4 L11 15 L18.5 15 Z" fill="#fff" stroke="#000" stroke-width="1.6" stroke-linejoin="round"/></svg>';
    const key = document.createElement('div');
    key.id = '__demo-key';
    const cap = document.createElement('div');
    cap.id = '__demo-caption';
    cap.textContent = firstCaption;
    document.body.append(cursor, key, cap);
    const at = (e) => { cursor.style.transform = `translate(${e.clientX - 2}px, ${e.clientY - 2}px)`; };
    // Capture phase on window still sees events while the canvas holds pointer capture (dragging).
    window.addEventListener('pointermove', at, true);
    window.addEventListener('pointerdown', (e) => {
      at(e); cursor.classList.add('down');
      const r = document.createElement('div');
      r.className = '__demo-ripple';
      r.style.left = e.clientX + 'px'; r.style.top = e.clientY + 'px';
      document.body.appendChild(r);
      setTimeout(() => r.remove(), 600);
    }, true);
    window.addEventListener('pointerup', () => cursor.classList.remove('down'), true);
    let keyTimer = null;
    window.__demoKey = (label) => {
      key.textContent = label; key.style.display = 'block';
      clearTimeout(keyTimer); keyTimer = setTimeout(() => { key.style.display = 'none'; }, 1100);
    };
    window.__demoCaption = (text) => { cap.textContent = text; };
    // Frame counter, to report the render frame rate of the recording.
    window.__demoFrames = 0;
    const tick = () => { window.__demoFrames++; requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', install);
  else install();
}

// ---------- Helpers ----------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const problems = []; // console errors, page errors, failed requests
const timeline = [];
let page;
let t0 = 0;
let mouse = { x: 640, y: 400 };
const now = () => (Date.now() - t0) / 1000;

async function holdUntil(sec) {
  const wait = t0 + sec * 1000 - Date.now();
  if (wait > 0) await sleep(wait);
  else if (wait < -500) console.warn(`  ! scene ran ${(-wait / 1000).toFixed(1)} s past its ${sec} s mark`);
}

// Smooth, visible mouse travel (ease in/out). Time-based, so a slow
// mouse.move round trip shortens the step count instead of the schedule.
async function glide(x, y, ms = 700) {
  const sx = mouse.x, sy = mouse.y;
  const start = Date.now();
  for (;;) {
    const t = Math.min(1, (Date.now() - start) / ms);
    const e = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
    await page.mouse.move(sx + (x - sx) * e, sy + (y - sy) * e);
    if (t >= 1) break;
    await sleep(16);
  }
  mouse = { x, y };
}

async function clickAt(x, y, { travel = 700, after = 900 } = {}) {
  await glide(x, y, travel);
  await sleep(180);
  await page.mouse.down();
  await sleep(90);
  await page.mouse.up();
  await sleep(after);
}

async function clickOn(selectorOrLocator, opts) {
  const loc = typeof selectorOrLocator === 'string' ? page.locator(selectorOrLocator) : selectorOrLocator;
  await loc.waitFor({ state: 'visible' });
  await loc.scrollIntoViewIfNeeded();
  const b = await loc.boundingBox();
  if (!b) throw new Error('Element has no box: ' + selectorOrLocator);
  await clickAt(b.x + b.width / 2, b.y + b.height / 2, opts);
}

async function pressKey(key, label = key) {
  await page.evaluate((l) => window.__demoKey(l), label);
  await sleep(250);
  await page.keyboard.press(key);
  await sleep(1000);
}

function catalogItem(name) {
  const exact = new RegExp('^' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$');
  return page.locator('#catalog-grid .catalog-item', { has: page.locator('.name', { hasText: exact }) });
}

// Click a catalog entry; returns the id of the item it added (the app selects it).
async function addFromCatalog(name) {
  const before = await page.evaluate(() => window.__3dbuild.state.items.length);
  await clickOn(catalogItem(name));
  const r = await page.evaluate(() => {
    const T = window.__3dbuild;
    return { n: T.state.items.length, id: T.state.selected?.userData.id, name: T.state.selected?.userData.name };
  });
  if (r.n !== before + 1 || r.name !== name) throw new Error(`Adding "${name}" from the catalog did not work`);
  return r.id;
}

// Screen point that picks item `id`, plus the screen offset that moves it to (tx, tz).
async function locateItem(id, tx, tz) {
  return page.evaluate(([id, tx, tz]) => {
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
    for (const [fx, fz] of [[0, 0], [0.3, 0], [-0.3, 0], [0, 0.3], [0, -0.3], [0.3, 0.3], [-0.3, 0.3]]) {
      for (const y of [0.35, 0.5, 0.2, 0.8]) {
        const p = toScreen(it.localToWorld(it.position.clone().set(cx + fx * hw, y, cz + fz * hd)));
        if (T.pickAt(p[0], p[1]) === it.userData.name) { grab = p; break; }
      }
      if (grab) break;
    }
    const from = toScreen(it.position.clone().setY(0));
    const to = tx == null ? from : toScreen(it.position.clone().set(tx, 0, tz));
    return { grab, dx: to[0] - from[0], dy: to[1] - from[1], name: it.userData.name };
  }, [id, tx ?? null, tz ?? null]);
}

async function selectedId() {
  return page.evaluate(() => window.__3dbuild.state.selected?.userData.id ?? null);
}

async function clickItem(id) {
  const loc = await locateItem(id);
  if (!loc?.grab) throw new Error('Item ' + id + ' is not clickable on screen');
  await clickAt(loc.grab[0], loc.grab[1]);
  if ((await selectedId()) !== id) throw new Error('Clicking item ' + id + ' did not select it');
}

// Real drag on the canvas: press on the item, move slowly, release.
async function dragItem(id, tx, tz, ms = 1800) {
  const loc = await locateItem(id, tx, tz);
  if (!loc?.grab) throw new Error('Item ' + id + ' is not grabbable on screen');
  await glide(loc.grab[0], loc.grab[1]);
  await sleep(250);
  await page.mouse.down();
  if ((await selectedId()) !== id) { await page.mouse.up(); throw new Error('Press did not grab item ' + id); }
  await sleep(200);
  await glide(loc.grab[0] + loc.dx, loc.grab[1] + loc.dy, ms);
  await sleep(200);
  await page.mouse.up();
  await sleep(700);
  return page.evaluate((id) => {
    const it = window.__3dbuild.state.items.find((i) => i.userData.id === id);
    return [+it.position.x.toFixed(2), +it.position.z.toFixed(2)];
  }, id);
}

// Orbit the camera with a left-drag that starts on a wall (not on furniture).
async function orbit(dx, ms = 1100) {
  const box = await page.locator(SEL.canvas).boundingBox();
  let start = null;
  for (const fy of [0.12, 0.2, 0.08, 0.3]) {
    for (const fx of [0.5, 0.4, 0.6, 0.3]) {
      const x = box.x + box.width * fx, y = box.y + box.height * fy;
      if ((await page.evaluate(([x, y]) => window.__3dbuild.pickAt(x, y), [x, y])) === null) { start = [x, y]; break; }
    }
    if (start) break;
  }
  if (!start) throw new Error('No empty spot to orbit from');
  await glide(start[0], start[1], 600);
  await sleep(200);
  await page.mouse.down();
  await glide(start[0] + dx, start[1], ms);
  await page.mouse.up();
  await sleep(800); // OrbitControls damping settles
}

async function scene(i, run) {
  const s = SCENES[i];
  const start = now();
  await page.evaluate((t) => window.__demoCaption(t), s.caption);
  console.log(`[${start.toFixed(1)}s] scene ${i + 1}: ${s.caption}`);
  await run();
  await holdUntil(s.end);
  timeline.push({ scene: i + 1, caption: s.caption, start: +start.toFixed(2), end: +now().toFixed(2) });
}

const state = () => page.evaluate(() => window.__3dbuild.serialize());

// ---------- Main ----------
await fs.mkdir(WORK, { recursive: true });
const browser = await chromium.launch({ headless: !process.env.HEADED });
const context = await browser.newContext({
  viewport: VIEW,
  deviceScaleFactor: 1,
  acceptDownloads: true,
  recordVideo: { dir: WORK, size: VIEW },
});
await context.addInitScript(installOverlay, SCENES[0].caption);
page = await context.newPage();
t0 = Date.now(); // the video starts with the page

page.on('console', (m) => { if (m.type() === 'error') problems.push('console error: ' + m.text()); });
page.on('pageerror', (e) => problems.push('page error: ' + e.message));
page.on('requestfailed', (r) => problems.push('request failed: ' + r.url() + ' ' + (r.failure()?.errorText || '')));
page.on('response', (r) => { if (r.status() >= 400) problems.push(`HTTP ${r.status()}: ${r.url()}`); });
page.on('dialog', (d) => d.accept()); // Clear All asks "Remove all furniture from the room?"

let exitCode = 0;
try {
  await page.goto(URL, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__3dbuild && document.querySelectorAll('#catalog-grid .catalog-item').length >= 12);
  await page.mouse.move(mouse.x, mouse.y);
  const fresh = await state();
  if (fresh.items.length !== 8) throw new Error('Expected the living-room preset (8 items) on a fresh load, got ' + fresh.items.length);

  // 0:00–0:10 Living-room preset is already in view; a slow orbit shows it is 3D.
  await scene(0, async () => {
    await sleep(1000);
    await orbit(-80);
    await orbit(80);
  });

  // 0:10–0:35 Add sofa + armchair, drag them into place, rotate with R.
  let sofaId, chairId;
  await scene(1, async () => {
    sofaId = await addFromCatalog('Sofa');
    await sleep(1200);
    console.log('  sofa ->', await dragItem(sofaId, 1.55, -1.15));
    await sleep(800);
    chairId = await addFromCatalog('Armchair');
    await sleep(1200);
    console.log('  armchair ->', await dragItem(chairId, -2.15, 1.5));
    await sleep(800);
    await pressKey('r', 'R');
    const deg = (await state()).items.find((it, k, all) => it.type === 'armchair' && k === all.length - 1).rotation;
    if (deg !== 45) throw new Error('R did not rotate the armchair to 45°, got ' + deg);
  });

  // 0:35–0:55 Recolor the sofa, terracotta walls, tile floor.
  await scene(2, async () => {
    await clickItem(sofaId);
    await sleep(600);
    await clickOn(SEL.itemColor(MUSTARD), { after: 1800 });
    await pressKey('Escape', 'Esc');
    await clickOn(SEL.wallColor(TERRACOTTA), { after: 2200 });
    await clickOn(SEL.floor('tile'), { after: 2000 });
    const s = await state();
    if (s.wallColor !== TERRACOTTA || s.floor !== 'tile' || !s.items.some((it) => it.type === 'sofa' && it.color === MUSTARD)) {
      throw new Error('Recolor / wall / floor change did not apply');
    }
  });

  // 0:55–1:15 Day -> Sunset -> Night, lamps on, add a jack-o'-lantern, Haunted Night.
  await scene(3, async () => {
    await clickOn(SEL.light('sunset'), { after: 2200 });
    await clickOn(SEL.light('night'), { after: 1500 });
    // Night switches the floor lamps on; switch them off and on so the change is visible.
    await clickOn(SEL.lampsToggle, { after: 1100 });
    await clickOn(SEL.lampsToggle, { after: 1300 });
    const pumpkinId = await addFromCatalog("Jack-o'-Lantern");
    await sleep(300);
    const p1 = await dragItem(pumpkinId, 0.9, 2.05, 1100);
    console.log('  pumpkin ->', p1);
    if (p1[1] < 1) throw new Error('Pumpkin drag did not reach the front of the room');
    await clickOn(SEL.light('haunted'), { after: 1500 });
    const glow = await page.evaluate(() => window.__3dbuild.state.items
      .filter((i) => i.userData.pumpkinGlow).map((i) => i.userData.pumpkinGlow.intensity));
    if (!glow.length || glow.some((v) => v <= 0)) throw new Error('Jack-o\'-lantern is not glowing in Haunted Night');
    await pressKey('Escape', 'Esc');
  });

  // 1:15–1:30 One-click layouts (back to Day first so the rooms are easy to see).
  await scene(4, async () => {
    await clickOn(SEL.light('day'), { after: 900 });
    await clickOn(SEL.preset('bedroom'), { after: 5200 });
    await clickOn(SEL.preset('office'), { after: 3000 });
  });

  // 1:30–1:50 Save, Export JSON, Clear All, Import JSON -> same room.
  await scene(5, async () => {
    const before = JSON.stringify(await state());
    await clickOn(SEL.save, { after: 2200 });
    const [download] = await Promise.all([page.waitForEvent('download'), clickOn(SEL.exportJson, { after: 2000 })]);
    const layoutPath = path.join(WORK, download.suggestedFilename() || '3d-room-layout.json');
    await download.saveAs(layoutPath);
    await clickOn(SEL.clearAll, { after: 2600 });
    if ((await state()).items.length !== 0) throw new Error('Clear All did not empty the room');
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), clickOn(SEL.importJson, { after: 200 })]);
    await chooser.setFiles(layoutPath);
    await sleep(2500);
    const after = JSON.stringify(await state());
    if (after !== before) throw new Error('Imported layout differs from the exported one');
    console.log('  export -> clear -> import: identical layout, file', layoutPath);
  });

  // 1:50–2:00 Living room + Haunted Night with a glowing jack-o'-lantern.
  await scene(6, async () => {
    await clickOn(SEL.preset('living'), { after: 1000 });
    await clickOn(SEL.light('haunted'), { after: 900 });
    const pumpkinId = await addFromCatalog("Jack-o'-Lantern");
    await sleep(400);
    const p2 = await dragItem(pumpkinId, 0.9, 2.05, 1300);
    console.log('  pumpkin ->', p2);
    if (p2[1] < 1) throw new Error('Pumpkin drag did not reach the front of the room');
    await pressKey('Escape', 'Esc');
    await glide(VIEW.width - 120, 300, 900); // move the cursor out of the way
  });
} catch (err) {
  exitCode = 1;
  console.error('Recording step failed:', err.message);
}

const fps = await page.evaluate(() => window.__demoFrames).catch(() => 0) / Math.max(now(), 1);
const video = page.video();
await context.close();
await video.saveAs(OUT_VIDEO);
await video.delete();
await browser.close();
await fs.writeFile(path.join(WORK, 'timeline.json'), JSON.stringify({ url: URL, fps: +fps.toFixed(1), timeline, problems }, null, 2));

console.log(`\nVideo: ${OUT_VIDEO}`);
console.log(`Recorded ${now().toFixed(1)} s, page frame rate about ${fps.toFixed(1)} fps`);
if (problems.length) { exitCode = 1; console.error('Problems during recording:\n  ' + problems.join('\n  ')); }
else console.log('No console errors, page errors or failed requests.');
process.exit(exitCode);
