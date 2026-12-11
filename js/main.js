// 3D Build — Room Designer. Static site, Three.js via CDN, no build step.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { FACTORIES, CATALOG } from './furniture.js';
import { PRESETS } from './presets.js';
import { makeWoodTexture, makeTileTexture } from './textures.js';

// Room size presets (width × depth in meters; height stays 2.8 m).
// The room is rebuilt from these dimensions, so walls, floor, window,
// shadow frustum and camera framing all follow the chosen size.
const ROOM_SIZES = [
  { name: 'Small', w: 4, d: 3.5 },
  { name: 'Medium', w: 6, d: 5 },
  { name: 'Large', w: 8, d: 6 },
  { name: 'Extra Large', w: 10, d: 7 },
];
let ROOM = { w: 6, d: 5, h: 2.8 };
const STORAGE_KEY = '3dbuild.layout.v1';

const WALL_COLORS = [
  { name: 'Warm White', hex: '#f5f1e8' },
  { name: 'Sage', hex: '#b7c4a8' },
  { name: 'Sky Blue', hex: '#a9c3d4' },
  { name: 'Terracotta', hex: '#d9a08a' },
  { name: 'Light Gray', hex: '#c9c9c9' },
  { name: 'Blush', hex: '#e8c8c0' },
  { name: 'Mint', hex: '#bcd8c8' },
];

const ITEM_COLORS = ['#5b7fa6', '#9a6b4f', '#b5493a', '#4a8a3f', '#d9a441', '#7a4a9a', '#2f333a', '#e8e4da'];

const LIGHTING = {
  day: { bg: 0xdfeef5, hemi: 0.85, hemiSky: 0xbdd7ea, sun: 0xfff2dd, sunI: 2.4, sunPos: [4, 6, 3], exposure: 1.0, lamps: false },
  sunset: { bg: 0xf6c489, hemi: 0.4, hemiSky: 0xffd9a0, sun: 0xff9a3c, sunI: 1.8, sunPos: [-5, 2.2, 2.5], exposure: 1.0, lamps: false },
  night: { bg: 0x141c2e, hemi: 0.14, hemiSky: 0x2a3a5f, sun: 0x8fb2ff, sunI: 0.3, sunPos: [3, 5, -2], exposure: 0.95, lamps: true },
  // Kiroween: violet moonlight, lamps on for warm candle-like contrast,
  // jack-o'-lantern faces glow (see setPumpkinGlow).
  haunted: { bg: 0x0d0a1e, hemi: 0.16, hemiSky: 0x8a7bff, sun: 0xa78bff, sunI: 0.5, sunPos: [3, 5, -2], exposure: 1.0, lamps: true, pumpkinGlow: true },
};

const state = {
  items: [], selected: null, nextId: 1,
  wallColor: WALL_COLORS[0].hex, floor: 'light-wood',
  lighting: 'day', lampsOn: false, shadows: true,
};

// ---------- Undo / redo ----------
// Snapshot history: each entry is a full layout JSON (serialize()).
// pushHistory() records the state BEFORE a change; undo/redo restore a
// snapshot with applyLayout(). Entries are capped at 50. A change made
// after an undo clears the redo stack. Undo/redo never push history
// themselves, and batch operations (presets, import, load) push once at
// their outer call site instead of once per item.
const HISTORY_LIMIT = 50;
const undoStack = [];
const redoStack = [];
let historySuspended = false;

function updateHistoryButtons() {
  const undoBtn = document.getElementById('btn-undo');
  const redoBtn = document.getElementById('btn-redo');
  if (undoBtn) undoBtn.disabled = undoStack.length === 0;
  if (redoBtn) redoBtn.disabled = redoStack.length === 0;
}

function pushHistory() {
  if (historySuspended) return;
  const snap = JSON.stringify(serialize());
  // A gesture that changed nothing (e.g. a slider clicked but not moved)
  // must not add a useless undo step.
  if (undoStack.length && undoStack[undoStack.length - 1] === snap) return;
  undoStack.push(snap);
  if (undoStack.length > HISTORY_LIMIT) undoStack.shift();
  redoStack.length = 0;
  updateHistoryButtons();
}

function restoreHistory(json) {
  historySuspended = true;
  try {
    applyLayout(JSON.parse(json));
    select(null);
  } catch (e) { /* a snapshot we wrote ourselves should always apply */ }
  historySuspended = false;
  updateHistoryButtons();
}

function undo() {
  if (!undoStack.length) return;
  const cur = JSON.stringify(serialize());
  redoStack.push(cur);
  let snap = undoStack.pop();
  // Skip no-op entries (e.g. a slider clicked but not moved).
  while (snap === cur && undoStack.length) snap = undoStack.pop();
  if (snap === cur) { redoStack.pop(); updateHistoryButtons(); return; }
  restoreHistory(snap);
  showToast('Undid last change');
}

function redo() {
  if (!redoStack.length) return;
  const cur = JSON.stringify(serialize());
  undoStack.push(cur);
  let snap = redoStack.pop();
  while (snap === cur && redoStack.length) snap = redoStack.pop();
  if (snap === cur) { undoStack.pop(); updateHistoryButtons(); return; }
  restoreHistory(snap);
  showToast('Redid last change');
}

// ---------- Renderer / scene / camera ----------
const canvas = document.getElementById('scene-canvas');
const viewport = document.getElementById('viewport');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;

const scene = new THREE.Scene();
scene.background = new THREE.Color(LIGHTING.day.bg);

const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
camera.position.set(5.4, 4.8, 7.0);

function resize() {
  const w = viewport.clientWidth, h = viewport.clientHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

// ---------- Lights ----------
const hemi = new THREE.HemisphereLight(0xbdd7ea, 0x8a7a66, 0.85);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff2dd, 2.4);
sun.position.set(4, 6, 3);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -6; sun.shadow.camera.right = 6;
sun.shadow.camera.top = 6; sun.shadow.camera.bottom = -6;
sun.shadow.camera.near = 0.5; sun.shadow.camera.far = 20;
sun.shadow.bias = -0.0004;
scene.add(sun);

// ---------- Room ----------
// The whole room (walls, window, baseboards, floor) lives in one group so
// a size change can tear it down and rebuild it from the new dimensions.
// Shared materials (wallMat, whiteMat, floorMat) are never disposed here.
const roomGroup = new THREE.Group();
scene.add(roomGroup);

const wallMat = new THREE.MeshStandardMaterial({ color: state.wallColor, roughness: 0.95 });
const whiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 });
const floorTextures = {
  'light-wood': makeWoodTexture('#c8a06a'),
  'dark-wood': makeWoodTexture('#6b4a2f'),
  'tile': makeTileTexture('#dfe3e6'),
};
const floorMat = new THREE.MeshStandardMaterial({ map: floorTextures['light-wood'], roughness: 0.7 });
const SHARED_ROOM_MATS = new Set([wallMat, whiteMat]);

function wallPiece(w, h, d, x, y, z, mat = wallMat) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.receiveShadow = true;
  m.castShadow = true;
  roomGroup.add(m);
  return m;
}

function disposeRoomGroup() {
  roomGroup.traverse((o) => {
    if (!o.isMesh) return;
    o.geometry.dispose();
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    mats.forEach((m) => { if (!SHARED_ROOM_MATS.has(m) && m !== floorMat) m.dispose(); });
  });
  roomGroup.clear();
}

// Orbit target clamp, kept in step with the room size.
const TARGET_MIN = new THREE.Vector3(-4, 0, -4);
const TARGET_MAX = new THREE.Vector3(4, 2, 4);

let floor = null;

// Rebuild the room shell for the current ROOM dimensions. The window stays
// on the back wall, its center scaling with the width (0.8 m at 6 m wide).
// Called once at startup (after OrbitControls exists) and on every size change.
function buildRoom() {
  disposeRoomGroup();
  const { w, d, h } = ROOM;
  const cx = 0.8 * (w / 6);
  const backZ = -d / 2 - 0.075;
  const frameZ = backZ + 0.055;
  // Back wall (z = -d/2) with a window opening: x cx±0.8, y 0.9..2.1
  wallPiece(cx - 0.8 + w / 2, h, 0.15, (-w / 2 + cx - 0.8) / 2, h / 2, backZ);
  wallPiece(w / 2 - (cx + 0.8), h, 0.15, (cx + 0.8 + w / 2) / 2, h / 2, backZ);
  wallPiece(1.6, 0.9, 0.15, cx, 0.45, backZ);
  wallPiece(1.6, h - 2.1, 0.15, cx, 2.1 + (h - 2.1) / 2, backZ);
  // Left wall (x = -w/2)
  wallPiece(0.15, h, d, -w / 2 - 0.075, h / 2, 0);
  // Window frame + glass
  wallPiece(0.07, 1.32, 0.08, cx - 0.835, 1.5, frameZ, whiteMat);
  wallPiece(0.07, 1.32, 0.08, cx + 0.835, 1.5, frameZ, whiteMat);
  wallPiece(1.74, 0.07, 0.08, cx, 2.135, frameZ, whiteMat);
  wallPiece(1.74, 0.07, 0.08, cx, 0.865, frameZ, whiteMat);
  wallPiece(0.05, 1.2, 0.05, cx, 1.5, frameZ, whiteMat);
  wallPiece(1.6, 0.05, 0.05, cx, 1.5, frameZ, whiteMat);
  const glass = new THREE.Mesh(
    new THREE.PlaneGeometry(1.6, 1.2),
    new THREE.MeshStandardMaterial({ color: 0xbfd9e8, transparent: true, opacity: 0.3, roughness: 0.1, metalness: 0.2, side: THREE.DoubleSide }),
  );
  glass.position.set(cx, 1.5, backZ + 0.025);
  roomGroup.add(glass);
  // Baseboards
  wallPiece(w, 0.12, 0.025, 0, 0.06, -d / 2 + 0.01, whiteMat);
  wallPiece(0.025, 0.12, d, -w / 2 + 0.01, 0.06, 0, whiteMat);

  // Floor (material swapped by setFloor)
  floor = new THREE.Mesh(new THREE.BoxGeometry(w + 0.3, 0.1, d + 0.3), floorMat);
  floor.position.y = -0.05;
  floor.receiveShadow = true;
  roomGroup.add(floor);

  // Shadow frustum, orbit limits and camera framing follow the room.
  const ext = Math.max(w, d) / 2 + 1.5;
  sun.shadow.camera.left = -ext; sun.shadow.camera.right = ext;
  sun.shadow.camera.top = ext; sun.shadow.camera.bottom = -ext;
  sun.shadow.camera.updateProjectionMatrix();
  TARGET_MIN.set(-w / 2 - 1, 0, -d / 2 - 1);
  TARGET_MAX.set(w / 2 + 1, 2, d / 2 + 1);
  if (controls) {
    controls.maxDistance = Math.max(14, Math.max(w, d) * 1.8);
    controls.target.set(0, 0.2, -0.2);
    camera.position.set(w * 0.9, 4.8, d * 1.4);
    controls.update();
  }
}

// ---------- Controls ----------
// NOTE: pointer handlers are attached BEFORE OrbitControls is created so that
// a pointerdown on a furniture item can disable orbiting before it starts.
let controls = null;

const raycaster = new THREE.Raycaster();
const pointerNDC = new THREE.Vector2();
const dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
let dragCandidate = null;
let dragging = false;
let dragPointerId = null;
let downX = 0, downY = 0;
const dragOffset = new THREE.Vector3();

// Touch gesture state. See the pointer handlers below for the model:
//  - Move mode (default): one finger on furniture drags it, one finger on
//    empty floor orbits. Two fingers always pinch-zoom / pan.
//  - Orbit mode (touch only, toggled by #btn-orbit-mode): one finger always
//    orbits, even starting on furniture; a tap still selects.
let orbitMode = false;
// Pointers currently down (touch only). A second finger cancels any pending
// furniture drag so OrbitControls can take over for pinch / pan.
const activePointers = new Set();
let tapCandidate = null; // { pointerId, hit, x, y } — orbit-mode tap-to-select

function setOrbitMode(on) {
  orbitMode = on;
  const btn = document.getElementById('btn-orbit-mode');
  if (btn) {
    btn.setAttribute('aria-pressed', String(on));
    btn.classList.toggle('active', on);
    btn.textContent = on ? 'Orbit' : 'Move';
  }
}

// On narrow screens the two side panels become a single bottom panel with
// Catalog / Properties tabs (#mobile-panel-tabs). Desktop is unaffected:
// the tabs are hidden there and both panels stay visible.
function switchMobilePanel(name) {
  document.querySelectorAll('#mobile-panel-tabs .tab-btn').forEach((b) => {
    const on = b.dataset.panel === name;
    b.classList.toggle('active', on);
    b.setAttribute('aria-selected', String(on));
  });
  document.getElementById('catalog-panel').classList.toggle('mobile-active', name === 'catalog');
  document.getElementById('props-panel').classList.toggle('mobile-active', name === 'props');
}

function setPointerFromEvent(e) {
  const r = canvas.getBoundingClientRect();
  pointerNDC.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
}

function pickItem(e) {
  setPointerFromEvent(e);
  return pickAtNDC();
}

function pickAtNDC() {
  raycaster.setFromCamera(pointerNDC, camera);
  const hits = raycaster.intersectObjects(state.items, true);
  if (!hits.length) return null;
  let o = hits[0].object;
  while (o && !o.userData.type) o = o.parent;
  return o;
}

// Debug helper (also exposed on window.__3dbuild): what would a pointer at
// viewport coordinates (clientX, clientY) pick? Returns the item name or null.
function pickAt(clientX, clientY) {
  const r = canvas.getBoundingClientRect();
  pointerNDC.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
  const hit = pickAtNDC();
  return hit ? hit.userData.name : null;
}

function computeDragOffset(hit, e) {
  setPointerFromEvent(e);
  raycaster.setFromCamera(pointerNDC, camera);
  const p = new THREE.Vector3();
  if (raycaster.ray.intersectPlane(dragPlane, p)) dragOffset.copy(hit.position).sub(p);
}

// Cancel a pending / in-progress touch drag (e.g. a second finger went down
// for a pinch). The partial drag, if any, is kept and saved.
function cancelTouchDrag() {
  if (dragging) saveToStorage();
  dragging = false;
  dragCandidate = null;
  dragPointerId = null;
  tapCandidate = null;
  canvas.style.cursor = 'grab';
  if (controls) controls.enableRotate = true;
}

canvas.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'touch') {
    // Second (or later) finger: hand the gesture to OrbitControls for
    // pinch-zoom / two-finger pan. Do not change the selection.
    if (activePointers.size >= 1) {
      cancelTouchDrag();
      activePointers.add(e.pointerId);
      return;
    }
    activePointers.add(e.pointerId);
    if (orbitMode) {
      // Orbit mode: let OrbitControls rotate; a tap selects on pointerup.
      tapCandidate = { pointerId: e.pointerId, hit: pickItem(e), x: e.clientX, y: e.clientY };
      return;
    }
    const hit = pickItem(e);
    if (hit) {
      select(hit);
      dragCandidate = hit;
      dragPointerId = e.pointerId;
      downX = e.clientX; downY = e.clientY;
      computeDragOffset(hit, e);
      // Touch only: keep OrbitControls *enabled* (so it keeps tracking this
      // pointer for a later pinch) but stop it rotating while a furniture
      // drag is pending. Mouse keeps the old controls.enabled = false path.
      if (controls) controls.enableRotate = false;
      // No setPointerCapture here: OrbitControls captures this pointer on
      // its own pointerdown, which runs right after this handler.
    } else {
      select(null);
    }
    return;
  }

  // Mouse: unchanged behaviour — furniture drags, empty floor orbits.
  if (activePointers.size > 0) return;
  const hit = pickItem(e);
  if (hit) {
    select(hit);
    if (controls) controls.enabled = false;
    dragCandidate = hit;
    dragPointerId = e.pointerId;
    downX = e.clientX; downY = e.clientY;
    computeDragOffset(hit, e);
    canvas.setPointerCapture(e.pointerId);
  } else {
    select(null);
  }
});

canvas.addEventListener('pointermove', (e) => {
  if (!dragCandidate || e.pointerId !== dragPointerId) return;
  // Touch needs a bigger threshold than a mouse: a finger tap wobbles.
  const threshold = e.pointerType === 'touch' ? 12 : 6;
  if (!dragging && Math.hypot(e.clientX - downX, e.clientY - downY) > threshold) {
    dragging = true;
    pushHistory(); // record the pre-drag position, once per drag
    canvas.style.cursor = 'move';
  }
  if (dragging) {
    setPointerFromEvent(e);
    raycaster.setFromCamera(pointerNDC, camera);
    const p = new THREE.Vector3();
    if (raycaster.ray.intersectPlane(dragPlane, p)) {
      p.add(dragOffset);
      clampXZ(dragCandidate, p.x, p.z);
      updateSelBox();
      refreshItemPanel();
    }
  }
});

function endDrag(e) {
  // A pointer that is not the drag pointer (e.g. the second finger of a
  // pinch lifting) must not end the drag — just forget it.
  if (e && dragPointerId !== null && e.pointerId !== dragPointerId) {
    activePointers.delete(e.pointerId);
    return;
  }
  if (e) activePointers.delete(e.pointerId);
  if (dragging) {
    dragging = false;
    canvas.style.cursor = 'grab';
    saveToStorage();
  }
  dragCandidate = null;
  dragPointerId = null;
  if (controls) {
    controls.enabled = true;
    controls.enableRotate = true;
  }
}
canvas.addEventListener('pointerup', (e) => {
  if (e.pointerType === 'touch') {
    // Tap-to-select, in both touch modes. In Move mode the tap is the
    // pointerdown's selection already; only switch panels on a real tap
    // (no drag happened). In Orbit mode the tap is what selects at all.
    let tappedItem = null;
    if (orbitMode && tapCandidate && e.pointerId === tapCandidate.pointerId) {
      if (Math.hypot(e.clientX - tapCandidate.x, e.clientY - tapCandidate.y) <= 12) {
        tappedItem = tapCandidate.hit;
        select(tappedItem);
      }
      tapCandidate = null;
    } else if (!dragging && dragCandidate) {
      tappedItem = dragCandidate;
    }
    endDrag(e);
    if (tappedItem && window.innerWidth <= 820) switchMobilePanel('props');
    return;
  }
  endDrag(e);
});
canvas.addEventListener('pointercancel', (e) => {
  if (e.pointerType === 'touch') {
    tapCandidate = null;
    cancelTouchDrag();
    activePointers.delete(e.pointerId);
    return;
  }
  endDrag(e);
});

controls = new OrbitControls(camera, canvas);
controls.target.set(0, 0.2, -0.2);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.maxPolarAngle = Math.PI * 0.49;
controls.minDistance = 3;
controls.maxDistance = 14;
// Explicit touch mapping (the OrbitControls default, stated so a later
// change to it is a deliberate decision): one finger rotates, two fingers
// pinch-zoom + pan.
controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
controls.update();

// Build the room shell now that OrbitControls exists (buildRoom also
// frames the camera for the room size).
buildRoom();

// ---------- Selection ----------
let selBox = null;
function updateSelBox() {
  if (selBox && state.selected) selBox.update();
}
function select(item) {
  state.selected = item;
  if (selBox) { scene.remove(selBox); selBox.dispose(); selBox = null; }
  if (item) {
    selBox = new THREE.BoxHelper(item, 0x2f7bff);
    scene.add(selBox);
  }
  document.getElementById('item-props').classList.toggle('hidden', !item);
  document.getElementById('empty-sel').classList.toggle('hidden', !!item);
  if (item) refreshItemPanel();
}

// ---------- Furniture operations ----------
// World-space extents of an item's footprint relative to its position, for
// its current rotation (rotates the 4 corners of the local floor rectangle).
function footprintOffsets(bounds, rotY) {
  const c = Math.cos(rotY), s = Math.sin(rotY);
  const f = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };
  for (const x of [bounds.minX, bounds.maxX]) {
    for (const z of [bounds.minZ, bounds.maxZ]) {
      const wx = x * c + z * s, wz = -x * s + z * c;
      f.minX = Math.min(f.minX, wx); f.maxX = Math.max(f.maxX, wx);
      f.minZ = Math.min(f.minZ, wz); f.maxZ = Math.max(f.maxZ, wz);
    }
  }
  return f;
}

// Move an item to (x, z), clamped so its whole footprint stays inside the room.
function clampXZ(item, x, z) {
  const f = footprintOffsets(item.userData.bounds, item.rotation.y);
  item.position.x = THREE.MathUtils.clamp(x, -ROOM.w / 2 - f.minX, ROOM.w / 2 - f.maxX);
  item.position.z = THREE.MathUtils.clamp(z, -ROOM.d / 2 - f.minZ, ROOM.d / 2 - f.maxZ);
}

function clampToRoom(item) {
  clampXZ(item, item.position.x, item.position.z);
}

function addItem(type, opts = {}) {
  const factory = FACTORIES[type];
  if (!factory) return null;
  const g = factory();
  g.userData.id = state.nextId++;
  g.position.set(opts.x ?? 0, 0, opts.z ?? 0);
  g.rotation.y = THREE.MathUtils.degToRad(opts.rotation ?? 0);
  if (opts.color) applyColorToGroup(g, opts.color);
  else g.userData.color = null;
  clampToRoom(g);
  applyLampState(g);
  scene.add(g);
  state.items.push(g);
  // A pumpkin added while Haunted Night is active glows right away.
  if (g.userData.pumpkinGlow && state.lighting === 'haunted') setPumpkinGlow(true);
  updateCount();
  saveToStorage();
  return g;
}

function applyColorToGroup(g, hex) {
  g.userData.colorables.forEach((m) => m.color.set(hex));
  g.userData.color = hex;
}

function removeItem(item) {
  scene.remove(item);
  item.traverse((o) => {
    if (o.isMesh) {
      o.geometry.dispose();
      if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose());
      else o.material.dispose();
    }
  });
  state.items = state.items.filter((i) => i !== item);
  if (state.selected === item) select(null);
  updateCount();
  saveToStorage();
}

function findFreeSpot(b) {
  // Grid scan for the first spot whose footprint (local bounds b, spawned at
  // rotation 0) does not overlap existing furniture, using each existing
  // item's rotated footprint. Rugs are not obstacles — furniture sits on top
  // of them. If the room is too full for a clean spot, fall back to the spot
  // with the smallest total overlap area instead of the room center.
  const step = 0.2, gap = 0.05;
  const rects = state.items.filter((it) => it.userData.type !== 'rug').map((it) => {
    const f = footprintOffsets(it.userData.bounds, it.rotation.y);
    return { minX: it.position.x + f.minX, maxX: it.position.x + f.maxX, minZ: it.position.z + f.minZ, maxZ: it.position.z + f.maxZ };
  });
  let best = null, bestScore = Infinity;
  for (let z = -ROOM.d / 2 - b.minZ; z <= ROOM.d / 2 - b.maxZ + 0.01; z += step) {
    for (let x = -ROOM.w / 2 - b.minX; x <= ROOM.w / 2 - b.maxX + 0.01; x += step) {
      let score = 0;
      for (const r of rects) {
        const ox = Math.min(x + b.maxX, r.maxX) - Math.max(x + b.minX, r.minX) + gap;
        const oz = Math.min(z + b.maxZ, r.maxZ) - Math.max(z + b.minZ, r.minZ) + gap;
        if (ox > 0 && oz > 0) score += ox * oz;
      }
      if (score === 0) return { x: +x.toFixed(2), z: +z.toFixed(2) };
      if (score < bestScore) { bestScore = score; best = { x: +x.toFixed(2), z: +z.toFixed(2) }; }
    }
  }
  return best || { x: 0, z: 0 };
}

function rotateSelected() {
  if (!state.selected) return;
  pushHistory();
  state.selected.rotation.y += Math.PI / 4;
  state.selected.rotation.y = Math.round(state.selected.rotation.y / (Math.PI / 4)) * (Math.PI / 4);
  clampToRoom(state.selected); // a rotated footprint may reach further
  updateSelBox();
  refreshItemPanel();
  saveToStorage();
}

function duplicateSelected() {
  const s = state.selected;
  if (!s) return;
  pushHistory();
  const deg = THREE.MathUtils.radToDeg(s.rotation.y);
  const copy = addItem(s.userData.type, {
    x: s.position.x + 0.45, z: s.position.z + 0.45,
    rotation: deg, color: s.userData.color,
  });
  if (copy) { select(copy); showToast('Duplicated ' + s.userData.name); }
}

function clearAll(silent = false) {
  [...state.items].forEach((it) => removeItem(it));
  select(null);
  updateCount();
  if (!silent) showToast('Room cleared');
  saveToStorage();
}

function updateCount() {
  document.getElementById('item-count').textContent = 'Items: ' + state.items.length;
}

// ---------- Room customization ----------
function setWallColor(hex, silent = false) {
  state.wallColor = hex;
  wallMat.color.set(hex);
  document.querySelectorAll('#wall-colors .swatch').forEach((el) => {
    const on = el.dataset.hex === hex;
    el.classList.toggle('active', on);
    el.setAttribute('aria-pressed', String(on));
  });
  if (!silent) saveToStorage();
}

function setFloor(key, silent = false) {
  state.floor = key;
  if (key === 'carpet') {
    floorMat.map = null;
    floorMat.color.set('#9a8f8a');
    floorMat.roughness = 1.0;
  } else {
    floorMat.map = floorTextures[key];
    floorMat.color.set('#ffffff');
    floorMat.roughness = key === 'tile' ? 0.35 : 0.7;
  }
  floorMat.needsUpdate = true;
  document.querySelectorAll('#floor-options .btn').forEach((el) => {
    const on = el.dataset.floor === key;
    el.classList.toggle('active', on);
    el.setAttribute('aria-pressed', String(on));
  });
  if (!silent) saveToStorage();
}

// Resize the room to one of the ROOM_SIZES presets. The shell is rebuilt,
// every piece of furniture is clamped inside the new walls (nothing is
// deleted), the position sliders follow the new bounds, and the camera
// reframes. Returns false when the size is unknown or already active.
// Callers push history before calling, and must skip the call entirely
// when the size is already active so no no-op undo step appears.
function setRoomSize(w, d, silent = false) {
  if (!ROOM_SIZES.some((s) => s.w === w && s.d === d)) return false;
  if (ROOM.w === w && ROOM.d === d) return false;
  ROOM = { w, d, h: ROOM.h };
  buildRoom();
  state.items.forEach(clampToRoom);
  updateSelBox();
  updateRoomSizeUI();
  refreshItemPanel();
  if (!silent) saveToStorage();
  return true;
}

function updateRoomSizeUI() {
  document.querySelectorAll('#room-size-options .btn').forEach((el) => {
    const on = parseFloat(el.dataset.w) === ROOM.w && parseFloat(el.dataset.d) === ROOM.d;
    el.classList.toggle('active', on);
    el.setAttribute('aria-pressed', String(on));
  });
}

// Match one item's lamp (if it has one) to state.lampsOn. Also called for
// every newly added item, so lamps added later follow the current setting.
function applyLampState(it) {
  if (!it.userData.lampLight) return;
  const on = state.lampsOn;
  it.userData.lampLight.visible = on;
  it.userData.lampLight.intensity = on ? 14 : 0;
  if (it.userData.shadeMat) it.userData.shadeMat.emissiveIntensity = on ? 0.9 : 0;
}

function setLamps(on, silent = false) {
  state.lampsOn = on;
  state.items.forEach(applyLampState);
  document.getElementById('toggle-lamps').checked = on;
  if (!silent) saveToStorage();
}

function setPumpkinGlow(on) {
  state.items.forEach((it) => {
    if (it.userData.pumpkinGlow) {
      it.userData.pumpkinGlow.visible = on;
      it.userData.pumpkinGlow.intensity = on ? 3 : 0;
      if (it.userData.faceMat) it.userData.faceMat.emissiveIntensity = on ? 1.8 : 0;
    }
  });
}

function setShadows(on, silent = false) {
  state.shadows = on;
  renderer.shadowMap.enabled = on;
  sun.castShadow = on;
  scene.traverse((o) => { if (o.isMesh) o.material.needsUpdate = true; });
  document.getElementById('toggle-shadows').checked = on;
  if (!silent) saveToStorage();
}

function setLighting(key, silent = false) {
  const p = LIGHTING[key];
  if (!p) return;
  state.lighting = key;
  scene.background.set(p.bg);
  hemi.intensity = p.hemi;
  hemi.color.set(p.hemiSky);
  sun.color.set(p.sun);
  sun.intensity = p.sunI;
  sun.position.set(...p.sunPos);
  renderer.toneMappingExposure = p.exposure;
  document.querySelectorAll('#lighting-options .btn').forEach((el) => {
    const on = el.dataset.light === key;
    el.classList.toggle('active', on);
    el.setAttribute('aria-pressed', String(on));
  });
  setLamps(p.lamps, true);
  setPumpkinGlow(!!p.pumpkinGlow);
  if (!silent) saveToStorage();
}

// ---------- Presets ----------
function applyPreset(name, silent = false) {
  const layout = PRESETS[name];
  if (!layout) return;
  clearAll(true);
  layout.forEach((it) => addItem(it.type, it));
  if (!silent) showToast(name[0].toUpperCase() + name.slice(1) + ' layout applied');
  saveToStorage();
}

// ---------- Persistence ----------
function serialize() {
  return {
    version: 1,
    roomSize: { w: ROOM.w, d: ROOM.d },
    wallColor: state.wallColor,
    floor: state.floor,
    lighting: state.lighting,
    lampsOn: state.lampsOn,
    shadows: state.shadows,
    items: state.items.map((it) => ({
      type: it.userData.type,
      x: +it.position.x.toFixed(2),
      z: +it.position.z.toFixed(2),
      rotation: Math.round(THREE.MathUtils.radToDeg(it.rotation.y)),
      color: it.userData.color || null,
    })),
  };
}

const HEX_COLOR = /^#[0-9a-f]{6}$/i;
const FLOOR_KEYS = ['light-wood', 'dark-wood', 'tile', 'carpet'];

// Throws an Error with a user-facing reason if the layout is not valid.
// Runs before anything in the room is touched, so a bad file changes nothing.
function validateLayout(data) {
  const fail = (why) => { throw new Error(why); };
  const isHex = (v) => typeof v === 'string' && HEX_COLOR.test(v);
  if (!data || typeof data !== 'object' || Array.isArray(data)) fail('not a layout object');
  if (!Array.isArray(data.items)) fail('missing "items" list');
  data.items.forEach((it, i) => {
    const n = 'item ' + (i + 1);
    if (!it || typeof it !== 'object') fail(n + ' is not an object');
    if (typeof it.type !== 'string' || !Object.hasOwn(FACTORIES, it.type)) fail(n + ' has an unknown type');
    if (!Number.isFinite(it.x) || !Number.isFinite(it.z)) fail(n + ' has an invalid x/z position');
    if (it.rotation != null && !Number.isFinite(it.rotation)) fail(n + ' has an invalid rotation');
    if (it.color != null && !isHex(it.color)) fail(n + ' has an invalid color');
  });
  if (data.wallColor != null && !isHex(data.wallColor)) fail('invalid wall color');
  if (data.roomSize != null && (typeof data.roomSize !== 'object' ||
      !ROOM_SIZES.some((s) => s.w === data.roomSize.w && s.d === data.roomSize.d))) fail('unknown room size');
  if (data.floor != null && !FLOOR_KEYS.includes(data.floor)) fail('unknown floor type');
  if (data.lighting != null && !Object.hasOwn(LIGHTING, data.lighting)) fail('unknown lighting preset');
  if (data.lampsOn != null && typeof data.lampsOn !== 'boolean') fail('invalid lampsOn value');
  if (data.shadows != null && typeof data.shadows !== 'boolean') fail('invalid shadows value');
}

function applyLayout(data) {
  validateLayout(data);
  clearAll(true);
  if (data.roomSize) setRoomSize(data.roomSize.w, data.roomSize.d, true);
  if (data.wallColor) setWallColor(data.wallColor, true);
  if (data.floor) setFloor(data.floor, true);
  if (data.lighting) setLighting(data.lighting, true);
  if (typeof data.lampsOn === 'boolean') setLamps(data.lampsOn, true);
  if (typeof data.shadows === 'boolean') setShadows(data.shadows, true);
  data.items.forEach((it) => {
    addItem(it.type, { x: it.x, z: it.z, rotation: it.rotation || 0, color: it.color || undefined });
  });
  saveToStorage();
}

function saveToStorage() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(serialize())); } catch (e) { /* storage full/blocked */ }
}

function loadFromStorage() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (e) { return null; }
}

function exportJSON() {
  const blob = new Blob([JSON.stringify(serialize(), null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = '3d-room-layout.json';
  a.click();
  URL.revokeObjectURL(a.href);
  showToast('Layout exported as JSON');
}

// Export a PNG screenshot of the 3D room (canvas only — no page UI).
// Renders synchronously and reads the drawing buffer in the same task, so
// it works without preserveDrawingBuffer. The selection outline is hidden
// for the shot and restored right after, so the room is unchanged.
function exportPNG() {
  const wasVisible = selBox ? selBox.visible : false;
  try {
    if (selBox) selBox.visible = false;
    renderer.render(scene, camera);
    const url = renderer.domElement.toDataURL('image/png');
    if (selBox) selBox.visible = wasVisible;
    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;
    const filename = `3d-room-${stamp}.png`;
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    showToast('Room image saved as PNG');
    return { dataUrl: url, filename };
  } catch (err) {
    if (selBox) selBox.visible = wasVisible;
    showToast('Could not export PNG: ' + err.message);
    return null;
  }
}

// ---------- Toast ----------
let toastTimer = null;
function showToast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), 2400);
}

// ---------- Properties panel ----------
function refreshItemPanel() {
  const s = state.selected;
  if (!s) return;
  document.getElementById('sel-name').textContent = s.userData.name;
  const px = document.getElementById('pos-x');
  const pz = document.getElementById('pos-z');
  const rot = document.getElementById('rot-slider');
  // Slider ranges follow the room size so an item can reach every wall.
  px.min = -ROOM.w / 2; px.max = ROOM.w / 2;
  pz.min = -ROOM.d / 2; pz.max = ROOM.d / 2;
  px.value = s.position.x.toFixed(2);
  pz.value = s.position.z.toFixed(2);
  const deg = ((Math.round(THREE.MathUtils.radToDeg(s.rotation.y)) % 360) + 360) % 360;
  rot.value = deg;
  document.getElementById('pos-x-val').textContent = s.position.x.toFixed(2);
  document.getElementById('pos-z-val').textContent = s.position.z.toFixed(2);
  document.getElementById('rot-val').textContent = deg + '°';
  document.querySelectorAll('#item-colors .swatch').forEach((el) => {
    const on = s.userData.color === el.dataset.hex;
    el.classList.toggle('active', on);
    el.setAttribute('aria-pressed', String(on));
  });
}

// colors: [{ hex, label }] — label is what a screen reader announces
// (a bare hex code says nothing about which color it is).
function buildSwatches(containerId, colors, onPick) {
  const c = document.getElementById(containerId);
  colors.forEach(({ hex, label }) => {
    const b = document.createElement('button');
    b.className = 'swatch';
    b.style.background = hex;
    b.dataset.hex = hex;
    b.title = label;
    b.setAttribute('aria-label', label);
    b.setAttribute('aria-pressed', 'false');
    b.addEventListener('click', () => onPick(hex, b));
    c.appendChild(b);
  });
}

buildSwatches('wall-colors',
  WALL_COLORS.map((w) => ({ hex: w.hex, label: 'Wall color ' + w.name })),
  (hex) => { pushHistory(); setWallColor(hex); });
buildSwatches('item-colors',
  ITEM_COLORS.map((hex) => ({ hex, label: 'Item color ' + hex })),
  (hex) => {
  if (!state.selected) return;
  pushHistory();
  applyColorToGroup(state.selected, hex);
  refreshItemPanel();
  saveToStorage();
});

// ---------- Catalog UI ----------
const catalogGrid = document.getElementById('catalog-grid');
CATALOG.forEach((entry) => {
  const btn = document.createElement('button');
  btn.className = 'catalog-item';
  btn.setAttribute('aria-label', `Add ${entry.name} (${entry.dims}) to the room`);
  btn.innerHTML = `<span class="thumb" aria-hidden="true" style="background:${entry.color}">${entry.name[0]}</span>
    <span class="name">${entry.name}</span><br><span class="dims">${entry.dims}</span>`;
  btn.addEventListener('click', () => {
    const factory = FACTORIES[entry.type];
    const probe = factory();
    const bounds = probe.userData.bounds;
    probe.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose()); else if (o.material) o.material.dispose(); } });
    const spot = findFreeSpot(bounds);
    pushHistory();
    const item = addItem(entry.type, { x: spot.x, z: spot.z, rotation: 0 });
    if (item) { select(item); showToast(entry.name + ' added'); }
  });
  catalogGrid.appendChild(btn);
});

// ---------- Help overlay ----------
// Modal dialog listing shortcuts and gestures. Opening moves focus to the
// Close button, Tab is trapped inside, Esc / backdrop click / "?" close it,
// and focus returns to the Help button. While it is open the room shortcuts
// (R, Delete, undo…) are suspended so nothing changes behind the dialog.
let helpOpen = false;
let helpReturnFocus = null;

function openHelp() {
  if (helpOpen) return;
  helpOpen = true;
  helpReturnFocus = document.activeElement;
  document.getElementById('help-overlay').classList.remove('hidden');
  document.getElementById('btn-help').setAttribute('aria-expanded', 'true');
  document.getElementById('btn-help-close').focus();
}

function closeHelp() {
  if (!helpOpen) return;
  helpOpen = false;
  document.getElementById('help-overlay').classList.add('hidden');
  document.getElementById('btn-help').setAttribute('aria-expanded', 'false');
  const back = (helpReturnFocus && document.contains(helpReturnFocus))
    ? helpReturnFocus : document.getElementById('btn-help');
  helpReturnFocus = null;
  back.focus();
}

document.getElementById('btn-help').addEventListener('click', openHelp);
document.getElementById('btn-help-close').addEventListener('click', closeHelp);
document.getElementById('help-overlay').addEventListener('click', (e) => {
  if (e.target === e.currentTarget) closeHelp(); // backdrop only, not the dialog
});
document.getElementById('help-overlay').addEventListener('keydown', (e) => {
  if (e.key !== 'Tab') return;
  const focusables = [...e.currentTarget.querySelectorAll('button:not([disabled])')];
  if (!focusables.length) return;
  const first = focusables[0], last = focusables[focusables.length - 1];
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
});

// ---------- Toolbar wiring ----------
document.getElementById('btn-orbit-mode').addEventListener('click', () => {
  setOrbitMode(!orbitMode);
  showToast(orbitMode
    ? 'Orbit mode: one finger orbits, tap selects'
    : 'Move mode: one finger drags furniture');
});
document.querySelectorAll('#mobile-panel-tabs .tab-btn').forEach((btn) =>
  btn.addEventListener('click', () => switchMobilePanel(btn.dataset.panel)));

document.getElementById('btn-undo').addEventListener('click', undo);
document.getElementById('btn-redo').addEventListener('click', redo);

document.querySelectorAll('#preset-group [data-preset]').forEach((btn) =>
  btn.addEventListener('click', () => { pushHistory(); applyPreset(btn.dataset.preset); }));

document.getElementById('btn-save').addEventListener('click', () => { saveToStorage(); showToast('Layout saved in this browser'); });
document.getElementById('btn-load').addEventListener('click', () => {
  const data = loadFromStorage();
  if (!data) { showToast('No saved layout found'); return; }
  try { validateLayout(data); pushHistory(); applyLayout(data); showToast('Saved layout loaded'); }
  catch (err) { showToast('Saved layout is invalid: ' + err.message); }
});
document.getElementById('btn-export').addEventListener('click', exportJSON);
document.getElementById('btn-export-png').addEventListener('click', exportPNG);
document.getElementById('btn-import').addEventListener('click', () => document.getElementById('import-file').click());
document.getElementById('import-file').addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    let data;
    try { data = JSON.parse(reader.result); }
    catch (err) { showToast('Could not import: file is not valid JSON'); return; }
    try {
      // Validate before pushing history: a bad file must not add an entry.
      validateLayout(data);
      pushHistory();
      applyLayout(data);
      showToast('Layout imported: ' + file.name);
    }
    catch (err) { showToast('Could not import: ' + err.message); }
  };
  reader.readAsText(file);
  e.target.value = '';
});
document.getElementById('btn-clear').addEventListener('click', () => {
  if (state.items.length && !window.confirm('Remove all furniture from the room?')) return;
  pushHistory();
  clearAll();
});

document.querySelectorAll('#room-size-options .btn').forEach((btn) =>
  btn.addEventListener('click', () => {
    const w = parseFloat(btn.dataset.w), d = parseFloat(btn.dataset.d);
    if (ROOM.w === w && ROOM.d === d) return; // already this size: no history, no toast
    pushHistory();
    if (setRoomSize(w, d)) showToast(`Room resized to ${w} × ${d} m`);
  }));
document.querySelectorAll('#floor-options .btn').forEach((btn) =>
  btn.addEventListener('click', () => { pushHistory(); setFloor(btn.dataset.floor); }));
document.querySelectorAll('#lighting-options .btn').forEach((btn) =>
  btn.addEventListener('click', () => { pushHistory(); setLighting(btn.dataset.light); }));
document.getElementById('toggle-lamps').addEventListener('change', (e) => { pushHistory(); setLamps(e.target.checked); });
document.getElementById('toggle-shadows').addEventListener('change', (e) => { pushHistory(); setShadows(e.target.checked); });

document.getElementById('btn-rotate').addEventListener('click', rotateSelected);
document.getElementById('btn-duplicate').addEventListener('click', duplicateSelected);
document.getElementById('btn-delete').addEventListener('click', () => {
  if (state.selected) { const n = state.selected.userData.name; pushHistory(); removeItem(state.selected); showToast(n + ' deleted'); }
});
document.getElementById('pos-x').addEventListener('input', (e) => {
  if (!state.selected) return;
  clampXZ(state.selected, parseFloat(e.target.value), state.selected.position.z);
  updateSelBox(); refreshItemPanel();
});
document.getElementById('pos-x').addEventListener('change', saveToStorage);
document.getElementById('pos-z').addEventListener('input', (e) => {
  if (!state.selected) return;
  clampXZ(state.selected, state.selected.position.x, parseFloat(e.target.value));
  updateSelBox(); refreshItemPanel();
});
document.getElementById('pos-z').addEventListener('change', saveToStorage);
document.getElementById('rot-slider').addEventListener('input', (e) => {
  if (!state.selected) return;
  state.selected.rotation.y = THREE.MathUtils.degToRad(parseInt(e.target.value, 10));
  clampToRoom(state.selected);
  updateSelBox(); refreshItemPanel();
});
document.getElementById('rot-slider').addEventListener('change', saveToStorage);

// Record the pre-change state once per slider gesture: a pointer drag or
// a run of arrow keys is one undo step. pushHistory() dedupes, so a click
// that moves nothing adds no visible undo step.
['pos-x', 'pos-z', 'rot-slider'].forEach((id) => {
  const el = document.getElementById(id);
  ['pointerdown', 'keydown'].forEach((ev) =>
    el.addEventListener(ev, () => { if (state.selected) pushHistory(); }));
});

window.addEventListener('keydown', (e) => {
  // Skip shortcuts only while typing text; sliders and checkboxes keep focus
  // after use and must not swallow R / Delete / Esc.
  const t = e.target;
  const typing = t && (t.tagName === 'TEXTAREA' || t.isContentEditable ||
    (t.tagName === 'INPUT' && !['range', 'checkbox', 'file', 'button'].includes(t.type)));
  if (typing) return;
  if (e.key === '?' && !e.ctrlKey && !e.metaKey && !e.altKey) {
    e.preventDefault();
    if (helpOpen) closeHelp(); else openHelp();
    return;
  }
  if (helpOpen) {
    // Modal: Esc closes the dialog instead of deselecting; every other
    // room shortcut waits until the dialog is gone.
    if (e.key === 'Escape') closeHelp();
    return;
  }
  if ((e.ctrlKey || e.metaKey) && !e.altKey) {
    const k = e.key.toLowerCase();
    if (k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); return; }
    if ((k === 'z' && e.shiftKey) || k === 'y') { e.preventDefault(); redo(); return; }
  }
  if ((e.key === 'r' || e.key === 'R') && state.selected) rotateSelected();
  if ((e.key === 'Delete' || e.key === 'Backspace') && state.selected) {
    const n = state.selected.userData.name;
    pushHistory();
    removeItem(state.selected);
    showToast(n + ' deleted');
  }
  if (e.key === 'Escape') select(null);
});

// ---------- Init ----------
setWallColor(state.wallColor, true);
setFloor(state.floor, true);
setLighting(state.lighting, true);
updateRoomSizeUI();
// The living-room preset is only for a first visit; a saved empty room stays empty.
const saved = loadFromStorage();
if (saved) {
  try { applyLayout(saved); } catch (e) { applyPreset('living', true); }
} else {
  applyPreset('living', true);
}
updateCount();
updateHistoryButtons();
select(null);

// Debug / verification handle (used by automated checks, not a UI feature).
window.__3dbuild = { state, addItem, applyPreset, applyLayout, setLighting, setWallColor, setFloor, setLamps, setRoomSize, ROOM_SIZES, select, serialize, pickAt, exportPNG, scene, camera, renderer, controls, setOrbitMode, switchMobilePanel, undo, redo, openHelp, closeHelp, get helpOpen() { return helpOpen; }, get roomSize() { return { w: ROOM.w, d: ROOM.d }; }, get undoDepth() { return undoStack.length; }, get redoDepth() { return redoStack.length; }, get orbitMode() { return orbitMode; } };

// ---------- Render loop ----------
// Panning moves the orbit target; keep it near the room and never below the
// floor. With maxPolarAngle < 90° this keeps the camera above y = 0 too.
const panFix = new THREE.Vector3();

renderer.setAnimationLoop(() => {
  controls.update();
  panFix.copy(controls.target).clamp(TARGET_MIN, TARGET_MAX).sub(controls.target);
  if (panFix.lengthSq() > 0) {
    controls.target.add(panFix);
    camera.position.add(panFix);
  }
  renderer.render(scene, camera);
});
