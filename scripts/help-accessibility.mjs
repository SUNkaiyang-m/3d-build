// Help overlay + accessibility verification for 3D Build.
//
//   node scripts/help-accessibility.mjs
//
// Serves a throwaway copy of the repo on 127.0.0.1:8129, opens it in a
// desktop context and a mobile touch context, and drives the real UI:
// the Help button (and the "?" key) opens a modal dialog listing every
// shortcut and gesture; Esc, "?", the Close button and a backdrop click
// close it; focus moves into the dialog, Tab is trapped, and focus
// returns to the Help button on close; room shortcuts (R, Delete,
// Ctrl+Z) are suspended while it is open. Also checks the accessibility
// wiring: aria-pressed on floor/lighting/room-size/swatch options,
// aria-selected on the mobile tabs, descriptive catalog/swatch labels,
// slider <label>s, the aria-live toast and the canvas label. Writes
// verify/help-overlay.png (desktop, dialog open). Exits non-zero on any
// failure; prints PASS/FAIL per check.
//
// Same CDN note as scripts/room-size.mjs: the app loads Three.js from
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
const TEST_COPY = '/tmp/3dbuild-test-copy-help';
const PORT = 8129;
const URL = `http://127.0.0.1:${PORT}/`;
const SHOT = path.join(ROOT, 'verify/help-overlay.png');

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

function helpState() {
  const T = window.__3dbuild;
  const overlay = document.getElementById('help-overlay');
  const dialog = overlay.querySelector('.help-dialog');
  return {
    open: T.helpOpen,
    overlayHidden: overlay.classList.contains('hidden'),
    expanded: document.getElementById('btn-help').getAttribute('aria-expanded'),
    activeId: document.activeElement?.id || document.activeElement?.tagName,
    role: dialog.getAttribute('role'),
    modal: dialog.getAttribute('aria-modal'),
    labelledby: dialog.getAttribute('aria-labelledby'),
    text: dialog.textContent.replace(/\s+/g, ' '),
    count: T.state.items.length,
    undoDepth: T.undoDepth,
    selectedName: T.state.selected?.userData.name || null,
    selectedRot: T.state.selected ? +T.state.selected.rotation.y.toFixed(3) : null,
  };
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

    const initial = await page.evaluate(helpState);
    check('help overlay starts closed, Help button aria-expanded=false',
      !initial.open && initial.overlayHidden && initial.expanded === 'false');

    // Make one undoable change with a selection, so the modal-suspension
    // checks below have something to (not) change.
    await page.locator('#catalog-grid .catalog-item').first().click();
    await sleep(300);
    const before = await page.evaluate(helpState);
    check('catalog click added and selected an item (setup)',
      before.count === 9 && !!before.selectedName && before.undoDepth === 1,
      `${before.count} items, selected=${before.selectedName}, depth=${before.undoDepth}`);

    // Open via the Help button.
    await page.locator('#btn-help').click();
    await sleep(200);
    const opened = await page.evaluate(helpState);
    check('Help button opens the overlay (aria-expanded=true)',
      opened.open && !opened.overlayHidden && opened.expanded === 'true');
    check('dialog is a labelled modal (role/aria-modal/aria-labelledby)',
      opened.role === 'dialog' && opened.modal === 'true' && opened.labelledby === 'help-title',
      `${opened.role}/${opened.modal}/${opened.labelledby}`);
    check('dialog lists keyboard, mouse and touch help',
      /Rotate the selected item/.test(opened.text) && /Undo the last change/.test(opened.text) &&
      /right-drag to pan/.test(opened.text) && /pinch to zoom/.test(opened.text));
    check('focus moves to the Close button on open', opened.activeId === 'btn-help-close', opened.activeId);

    await page.screenshot({ path: SHOT });
    check('desktop screenshot written', true, SHOT);

    // Tab is trapped inside the dialog.
    await page.keyboard.press('Tab');
    await sleep(100);
    const tabbed = await page.evaluate(helpState);
    await page.keyboard.press('Shift+Tab');
    await sleep(100);
    const shiftTabbed = await page.evaluate(helpState);
    check('Tab / Shift+Tab stay trapped in the dialog',
      tabbed.activeId === 'btn-help-close' && shiftTabbed.activeId === 'btn-help-close',
      `${tabbed.activeId} / ${shiftTabbed.activeId}`);

    // Room shortcuts are suspended while the modal is open.
    await page.keyboard.press('r');
    await page.keyboard.press('Delete');
    await page.keyboard.press('Control+z');
    await sleep(200);
    const suspended = await page.evaluate(helpState);
    check('R / Delete / Ctrl+Z do nothing while help is open',
      suspended.open && suspended.count === before.count &&
      suspended.undoDepth === before.undoDepth &&
      suspended.selectedRot === before.selectedRot,
      `count=${suspended.count}, depth=${suspended.undoDepth}, rot=${suspended.selectedRot}`);

    // Esc closes the dialog, keeps the selection, returns focus.
    await page.keyboard.press('Escape');
    await sleep(200);
    const escClosed = await page.evaluate(helpState);
    check('Esc closes help without deselecting, focus back on Help button',
      !escClosed.open && escClosed.overlayHidden && escClosed.expanded === 'false' &&
      escClosed.selectedName === before.selectedName && escClosed.activeId === 'btn-help',
      `selected=${escClosed.selectedName}, focus=${escClosed.activeId}`);

    // "?" toggles both ways.
    await page.keyboard.press('?');
    await sleep(200);
    const qOpen = await page.evaluate(helpState);
    await page.keyboard.press('?');
    await sleep(200);
    const qClosed = await page.evaluate(helpState);
    check('"?" opens and closes the help overlay', qOpen.open && !qClosed.open);

    // Backdrop click closes; dialog click does not.
    await page.locator('#btn-help').click();
    await sleep(200);
    await page.locator('.help-dialog h3').first().click();
    await sleep(150);
    const dialogClicked = await page.evaluate(helpState);
    await page.mouse.click(8, 8);
    await sleep(200);
    const backdropClosed = await page.evaluate(helpState);
    check('clicking the dialog keeps it open, backdrop click closes it',
      dialogClicked.open && !backdropClosed.open);

    // Close button closes.
    await page.locator('#btn-help').click();
    await sleep(150);
    await page.locator('#btn-help-close').click();
    await sleep(150);
    const btnClosed = await page.evaluate(helpState);
    check('Close button closes the overlay', !btnClosed.open && btnClosed.activeId === 'btn-help');

    // ---------- Accessibility wiring ----------
    const a11y = await page.evaluate(() => {
      const pressed = (sel) => [...document.querySelectorAll(sel)]
        .map((el) => `${el.textContent.trim() || el.getAttribute('aria-label')}=${el.getAttribute('aria-pressed')}`);
      return {
        catalogLabels: [...document.querySelectorAll('#catalog-grid .catalog-item')]
          .map((el) => el.getAttribute('aria-label')),
        wallLabels: [...document.querySelectorAll('#wall-colors .swatch')]
          .map((el) => el.getAttribute('aria-label')),
        floorPressed: pressed('#floor-options .btn'),
        lightingPressed: pressed('#lighting-options .btn'),
        sizePressed: pressed('#room-size-options .btn'),
        sliderLabels: ['pos-x', 'pos-z', 'rot-slider']
          .map((id) => !!document.querySelector(`label[for="${id}"]`)),
        toastRole: document.getElementById('toast').getAttribute('role'),
        toastLive: document.getElementById('toast').getAttribute('aria-live'),
        canvasLabel: document.getElementById('scene-canvas').getAttribute('aria-label') || '',
      };
    });
    check('all 13 catalog items have "Add … to the room" labels',
      a11y.catalogLabels.length === 13 &&
      a11y.catalogLabels.every((l) => /^Add .+ to the room$/.test(l || '')),
      a11y.catalogLabels[0]);
    check('wall swatches announce color names, not hex codes',
      a11y.wallLabels.length === 7 && a11y.wallLabels[0] === 'Wall color Warm White' &&
      a11y.wallLabels.includes('Wall color Sage'), a11y.wallLabels.join(', '));
    check('floor/lighting/room-size options expose aria-pressed with one active each',
      a11y.floorPressed.filter((p) => p.endsWith('=true')).length === 1 &&
      a11y.lightingPressed.filter((p) => p.endsWith('=true')).length === 1 &&
      a11y.sizePressed.filter((p) => p.endsWith('=true')).length === 1,
      [...a11y.floorPressed, ...a11y.lightingPressed, ...a11y.sizePressed].join(' '));
    check('sliders have <label for>, toast is aria-live, canvas is labelled',
      a11y.sliderLabels.every(Boolean) && a11y.toastRole === 'status' &&
      a11y.toastLive === 'polite' && a11y.canvasLabel.length > 20);

    // aria-pressed follows real clicks.
    await page.locator('#floor-options [data-floor="tile"]').click();
    await page.locator('#lighting-options [data-light="night"]').click();
    await page.locator('#wall-colors .swatch').nth(1).click(); // Sage
    await sleep(250);
    const afterClicks = await page.evaluate(() => ({
      tile: document.querySelector('#floor-options [data-floor="tile"]').getAttribute('aria-pressed'),
      lightWood: document.querySelector('#floor-options [data-floor="light-wood"]').getAttribute('aria-pressed'),
      night: document.querySelector('#lighting-options [data-light="night"]').getAttribute('aria-pressed'),
      sage: document.querySelectorAll('#wall-colors .swatch')[1].getAttribute('aria-pressed'),
      warmWhite: document.querySelectorAll('#wall-colors .swatch')[0].getAttribute('aria-pressed'),
    }));
    check('aria-pressed follows floor/lighting/wall-color clicks',
      afterClicks.tile === 'true' && afterClicks.lightWood === 'false' &&
      afterClicks.night === 'true' && afterClicks.sage === 'true' && afterClicks.warmWhite === 'false',
      JSON.stringify(afterClicks));

    check('no console/page/request errors on desktop', problems.length === 0, problems.join(' | '));
    await ctx.close();

    // ---------- Mobile ----------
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

    // Mobile tabs keep aria-selected in sync.
    await mpage.locator('#mobile-panel-tabs [data-panel="props"]').tap();
    await sleep(200);
    const tabs = await mpage.evaluate(() => ({
      catalog: document.querySelector('#mobile-panel-tabs [data-panel="catalog"]').getAttribute('aria-selected'),
      props: document.querySelector('#mobile-panel-tabs [data-panel="props"]').getAttribute('aria-selected'),
    }));
    check('mobile tabs sync aria-selected', tabs.catalog === 'false' && tabs.props === 'true',
      JSON.stringify(tabs));

    // Tap Help (end of the scrollable toolbar row), dialog fits the phone.
    await mpage.locator('#btn-help').tap();
    await sleep(250);
    const mOpen = await mpage.evaluate(() => {
      const d = document.querySelector('.help-dialog').getBoundingClientRect();
      return { open: window.__3dbuild.helpOpen, w: Math.round(d.width), left: Math.round(d.left) };
    });
    check('mobile: tap Help opens a dialog that fits the 390px screen',
      mOpen.open && mOpen.w <= 390 && mOpen.left >= 0, `w=${mOpen.w}, left=${mOpen.left}`);
    await mpage.locator('#btn-help-close').tap();
    await sleep(200);
    const mClosed = await mpage.evaluate(() => window.__3dbuild.helpOpen);
    check('mobile: tap Close closes the overlay', mClosed === false);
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
