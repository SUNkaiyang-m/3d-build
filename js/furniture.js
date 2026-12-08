// Furniture catalog: every item is a THREE.Group built from primitives.
// Each factory returns a group whose userData holds:
//   type, name, colorables (materials recolored by the color swatches),
//   lampLight (PointLight, only for the floor lamp), bounds (local floor
//   footprint, used to keep the item inside the room).
import * as THREE from 'three';

function std(color, roughness = 0.85, metalness = 0) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}

function box(w, h, d, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function cyl(rt, rb, h, mat, x = 0, y = 0, z = 0, seg = 24) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function sphere(r, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 16), mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function finish(group, type, name, colorables, extra = {}) {
  group.userData = { type, name, colorables, radius: 0.6, ...extra };
  group.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  // True AABB half extents (unrotated) for placement / overlap checks.
  // Clamping to the room uses `bounds` rotated by the item's angle (main.js).
  const bb = new THREE.Box3().setFromObject(group);
  // Local footprint on the floor (not always centered on the origin, e.g. desk + chair).
  group.userData.bounds = { minX: bb.min.x, maxX: bb.max.x, minZ: bb.min.z, maxZ: bb.max.z };
  group.userData.halfW = (bb.max.x - bb.min.x) / 2;
  group.userData.halfD = (bb.max.z - bb.min.z) / 2;
  group.userData.radius = Math.max(group.userData.halfW, group.userData.halfD);
  return group;
}

// ---- Sofa: 2.0 x 0.9, seat height 0.45, back 0.85 ----
function makeSofa() {
  const g = new THREE.Group();
  const fabric = std(0x5b7fa6, 0.95);
  const cushionMat = std(0x6b8db5, 0.95);
  const dark = std(0x3d3d3d, 0.9);
  g.add(box(2.0, 0.35, 0.9, fabric, 0, 0.28, 0));            // seat base
  g.add(box(2.0, 0.5, 0.22, fabric, 0, 0.6, -0.34));         // backrest
  g.add(box(0.22, 0.3, 0.9, fabric, -0.89, 0.6, 0));         // left arm
  g.add(box(0.22, 0.3, 0.9, fabric, 0.89, 0.6, 0));          // right arm
  g.add(box(0.82, 0.14, 0.72, cushionMat, -0.42, 0.52, 0.04)); // cushion L
  g.add(box(0.82, 0.14, 0.72, cushionMat, 0.42, 0.52, 0.04));  // cushion R
  g.add(box(0.82, 0.32, 0.14, cushionMat, -0.42, 0.68, -0.22)); // back cushion L
  g.add(box(0.82, 0.32, 0.14, cushionMat, 0.42, 0.68, -0.22));  // back cushion R
  [[-0.9, -0.38], [0.9, -0.38], [-0.9, 0.38], [0.9, 0.38]].forEach(([x, z]) =>
    g.add(cyl(0.03, 0.03, 0.12, dark, x, 0.06, z)));
  return finish(g, 'sofa', 'Sofa', [fabric, cushionMat], { radius: 1.1 });
}

// ---- Armchair: 0.95 x 0.9 ----
function makeArmchair() {
  const g = new THREE.Group();
  const fabric = std(0x9a6b4f, 0.95);
  const cushionMat = std(0xab7d5e, 0.95);
  g.add(box(0.95, 0.35, 0.9, fabric, 0, 0.28, 0));
  g.add(box(0.95, 0.5, 0.22, fabric, 0, 0.6, -0.34));
  g.add(box(0.2, 0.28, 0.9, fabric, -0.38, 0.6, 0));
  g.add(box(0.2, 0.28, 0.9, fabric, 0.38, 0.6, 0));
  g.add(box(0.6, 0.13, 0.68, cushionMat, 0, 0.52, 0.04));
  // legs: the seat base starts at y = 0.105, so the legs carry it down to the floor
  const dark = std(0x3d3d3d, 0.9);
  [[-0.42, -0.38], [0.42, -0.38], [-0.42, 0.38], [0.42, 0.38]].forEach(([x, z]) =>
    g.add(cyl(0.03, 0.03, 0.105, dark, x, 0.0525, z)));
  return finish(g, 'armchair', 'Armchair', [fabric, cushionMat], { radius: 0.65 });
}

// ---- Coffee table: 1.1 x 0.55, height 0.45 ----
function makeCoffeeTable() {
  const g = new THREE.Group();
  const wood = std(0x8a5a33, 0.7);
  const dark = std(0x4a3220, 0.7);
  g.add(box(1.1, 0.05, 0.55, wood, 0, 0.43, 0));
  g.add(box(0.95, 0.04, 0.45, dark, 0, 0.14, 0));
  [[-0.48, -0.2], [0.48, -0.2], [-0.48, 0.2], [0.48, 0.2]].forEach(([x, z]) =>
    g.add(box(0.06, 0.42, 0.06, dark, x, 0.21, z)));
  return finish(g, 'coffee-table', 'Coffee Table', [wood], { radius: 0.65 });
}

// ---- Rug: 2.4 x 1.6, flat ----
function makeRug() {
  const g = new THREE.Group();
  const fabric = std(0xc4b49a, 1.0);
  const rug = box(2.4, 0.02, 1.6, fabric, 0, 0.011, 0);
  rug.castShadow = false;
  g.add(rug);
  g.add(box(2.2, 0.022, 1.4, std(0xa89478, 1.0), 0, 0.012, 0));
  return finish(g, 'rug', 'Rug', [fabric], { radius: 1.4 });
}

// ---- Floor lamp: 1.55 m tall, with a real PointLight ----
function makeFloorLamp() {
  const g = new THREE.Group();
  const metal = std(0x2f333a, 0.4, 0.6);
  const shadeMat = new THREE.MeshStandardMaterial({
    color: 0xf5e6c8, roughness: 0.9, emissive: 0xffc978, emissiveIntensity: 0,
  });
  g.add(cyl(0.16, 0.18, 0.03, metal, 0, 0.015, 0));          // base
  g.add(cyl(0.02, 0.02, 1.5, metal, 0, 0.78, 0));            // pole
  const shade = cyl(0.16, 0.22, 0.3, shadeMat, 0, 1.55, 0, 24);
  shade.material.side = THREE.DoubleSide;
  g.add(shade);
  g.add(sphere(0.045, std(0xfff2cc, 0.3), 0, 1.47, 0));      // bulb
  const light = new THREE.PointLight(0xffc978, 0, 5, 1.8);
  light.position.set(0, 1.45, 0);
  light.visible = false;
  g.add(light);
  return finish(g, 'floor-lamp', 'Floor Lamp', [shadeMat], { radius: 0.3, lampLight: light, shadeMat });
}

// ---- Bookshelf: 1.0 x 0.3, height 1.8, 4 shelves with books ----
function makeBookshelf() {
  const g = new THREE.Group();
  const wood = std(0x7a4f2a, 0.7);
  g.add(box(1.0, 1.8, 0.3, std(0x6b4423, 0.75), 0, 0.9, -0.13)); // back panel
  g.add(box(0.05, 1.8, 0.3, wood, -0.475, 0.9, 0));              // left side
  g.add(box(0.05, 1.8, 0.3, wood, 0.475, 0.9, 0));               // right side
  g.add(box(1.0, 0.05, 0.3, wood, 0, 1.775, 0));                 // top
  g.add(box(1.0, 0.05, 0.3, wood, 0, 0.025, 0));                 // bottom
  const bookColors = [0xb5493a, 0x3a6bb5, 0x4a9a5b, 0xd9a441, 0x7a4a9a, 0x2f7f8f, 0xc46a3a];
  [0.45, 0.88, 1.31].forEach((shelfY) => {
    g.add(box(0.9, 0.04, 0.28, wood, 0, shelfY, 0));
    let x = -0.42;
    let i = 0;
    while (x < 0.42) {
      const bw = 0.04 + ((i * 37) % 3) * 0.02;
      const bh = 0.24 + ((i * 53) % 4) * 0.03;
      const lean = (i % 7 === 6) ? 0.18 : 0;
      const book = box(bw, bh, 0.2, std(bookColors[i % bookColors.length], 0.9), x + bw / 2, shelfY + 0.02 + bh / 2, 0);
      book.rotation.z = lean;
      g.add(book);
      x += bw + 0.008;
      i++;
    }
  });
  return finish(g, 'bookshelf', 'Bookshelf', [wood], { radius: 0.6 });
}

// ---- Wardrobe: 1.6 x 0.6, height 2.0, double doors with handles ----
function makeWardrobe() {
  const g = new THREE.Group();
  const wood = std(0x7d5a38, 0.7);
  const doorMat = std(0x8a6844, 0.7);
  const dark = std(0x4a3520, 0.75);
  const metal = std(0x8a8f96, 0.35, 0.7);
  g.add(box(1.6, 0.08, 0.58, dark, 0, 0.04, 0));              // plinth
  g.add(box(1.6, 1.84, 0.58, wood, 0, 1.0, 0));               // carcass
  g.add(box(1.66, 0.06, 0.64, dark, 0, 1.95, 0));             // top cornice
  g.add(box(0.76, 1.7, 0.03, doorMat, -0.395, 1.0, 0.30));    // left door
  g.add(box(0.76, 1.7, 0.03, doorMat, 0.395, 1.0, 0.30));     // right door
  g.add(cyl(0.018, 0.018, 0.22, metal, -0.07, 1.0, 0.335, 12)); // left handle
  g.add(cyl(0.018, 0.018, 0.22, metal, 0.07, 1.0, 0.335, 12));  // right handle
  return finish(g, 'wardrobe', 'Wardrobe', [wood, doorMat], { radius: 0.9 });
}

// ---- TV + stand: stand 1.6 x 0.45, TV 1.35 x 0.8 ----
function makeTvStand() {
  const g = new THREE.Group();
  const wood = std(0x5c4632, 0.7);
  g.add(box(1.6, 0.45, 0.45, wood, 0, 0.225, 0));
  g.add(box(1.5, 0.02, 0.4, std(0x6e563d, 0.7), 0, 0.46, 0));
  const screenMat = new THREE.MeshStandardMaterial({ color: 0x0a0f16, roughness: 0.25, metalness: 0.4, emissive: 0x0d2438, emissiveIntensity: 0.55 });
  g.add(box(1.35, 0.8, 0.05, std(0x111111, 0.4, 0.5), 0, 0.95, -0.05));
  const screen = box(1.28, 0.72, 0.012, screenMat, 0, 0.95, -0.02);
  screen.castShadow = false;
  g.add(screen);
  return finish(g, 'tv-stand', 'TV + Stand', [wood], { radius: 0.9 });
}

// ---- Dining table + 4 chairs: 1.5 x 0.9 ----
function makeDiningSet() {
  const g = new THREE.Group();
  const wood = std(0x9c6b3f, 0.65);
  const chairMat = std(0x4a5a6a, 0.9);
  g.add(box(1.5, 0.06, 0.9, wood, 0, 0.74, 0));
  [[-0.68, -0.38], [0.68, -0.38], [-0.68, 0.38], [0.68, 0.38]].forEach(([x, z]) =>
    g.add(box(0.08, 0.72, 0.08, std(0x6e4a26, 0.7), x, 0.36, z)));
  function chair(x, z, ry) {
    const c = new THREE.Group();
    c.add(box(0.45, 0.05, 0.45, chairMat, 0, 0.45, 0));
    c.add(box(0.45, 0.5, 0.05, chairMat, 0, 0.72, -0.2));
    [[-0.19, -0.19], [0.19, -0.19], [-0.19, 0.19], [0.19, 0.19]].forEach(([lx, lz]) =>
      c.add(box(0.05, 0.45, 0.05, chairMat, lx, 0.225, lz)));
    c.position.set(x, 0, z);
    c.rotation.y = ry;
    return c;
  }
  g.add(chair(-0.4, -0.85, 0));
  g.add(chair(0.4, -0.85, 0));
  g.add(chair(-0.4, 0.85, Math.PI));
  g.add(chair(0.4, 0.85, Math.PI));
  return finish(g, 'dining-set', 'Dining Table + Chairs', [wood], { radius: 1.15 });
}

// ---- Bed: 1.6 x 2.1, headboard 1.0 ----
function makeBed() {
  const g = new THREE.Group();
  const wood = std(0x6e4a26, 0.7);
  const linen = std(0xe8e4da, 0.95);
  const blanket = std(0x7a8ba8, 0.95);
  g.add(box(1.6, 0.3, 2.1, wood, 0, 0.15, 0));                // frame
  g.add(box(1.5, 0.22, 2.0, linen, 0, 0.41, 0));              // mattress
  g.add(box(1.52, 0.08, 1.2, blanket, 0, 0.55, 0.4));         // blanket
  g.add(box(1.6, 1.0, 0.08, wood, 0, 0.65, -1.02));           // headboard
  g.add(box(0.6, 0.12, 0.35, std(0xffffff, 0.95), -0.38, 0.58, -0.75)); // pillow L
  g.add(box(0.6, 0.12, 0.35, std(0xffffff, 0.95), 0.38, 0.58, -0.75));  // pillow R
  return finish(g, 'bed', 'Bed', [blanket], { radius: 1.25 });
}

// ---- Desk + office chair: 1.4 x 0.7 ----
function makeDeskSet() {
  const g = new THREE.Group();
  const wood = std(0x8a6a45, 0.65);
  const chairMat = std(0x2f333a, 0.85);
  g.add(box(1.4, 0.05, 0.7, wood, 0, 0.73, 0));
  g.add(box(0.05, 0.72, 0.65, std(0x6e563d, 0.7), -0.65, 0.36, 0));
  g.add(box(0.05, 0.72, 0.65, std(0x6e563d, 0.7), 0.65, 0.36, 0));
  g.add(box(0.45, 0.05, 0.3, std(0x4a4a4a, 0.6), -0.4, 0.78, -0.1)); // laptop-ish slab
  // office chair, facing the desk (rotated to face -z -> desk front)
  const c = new THREE.Group();
  c.add(box(0.5, 0.06, 0.5, chairMat, 0, 0.48, 0));
  c.add(box(0.48, 0.55, 0.06, chairMat, 0, 0.78, -0.22));
  c.add(cyl(0.03, 0.03, 0.4, std(0x555555, 0.4, 0.6), 0, 0.25, 0));
  c.add(cyl(0.3, 0.3, 0.04, chairMat, 0, 0.04, 0));
  c.position.set(0, 0, 0.85);
  c.rotation.y = Math.PI;
  g.add(c);
  return finish(g, 'desk-set', 'Desk + Office Chair', [wood], { radius: 1.0 });
}

// ---- Potted plant ----
function makePlant() {
  const g = new THREE.Group();
  const potMat = std(0xb5493a, 0.85);
  g.add(cyl(0.16, 0.12, 0.28, potMat, 0, 0.14, 0));
  g.add(cyl(0.02, 0.02, 0.55, std(0x4a6b2f, 0.9), 0, 0.55, 0));
  const leaf = std(0x4a8a3f, 0.9);
  g.add(sphere(0.26, leaf, 0, 0.95, 0));
  g.add(sphere(0.2, std(0x5a9a4a, 0.9), 0.16, 0.8, 0.08));
  g.add(sphere(0.18, std(0x3d7a35, 0.9), -0.15, 0.82, -0.06));
  g.add(sphere(0.15, leaf, 0.02, 1.12, -0.05));
  return finish(g, 'plant', 'Potted Plant', [potMat], { radius: 0.35 });
}

// ---- Jack-o'-lantern: squashed ridged sphere, carved face that glows ----
function makePumpkin() {
  const g = new THREE.Group();
  const skinMat = std(0xe07b1f, 0.8);
  // Ridged body: sphere radius modulated into 10 lobes, then squashed.
  const geo = new THREE.SphereGeometry(0.28, 48, 32);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const theta = Math.atan2(v.z, v.x);
    const r = 1 + 0.05 * Math.cos(theta * 10);
    v.x *= r; v.z *= r;
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  const body = new THREE.Mesh(geo, skinMat);
  body.scale.y = 0.78;
  body.position.y = 0.22;
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);
  // Stem: short tapered cylinder, slightly tilted
  const stem = cyl(0.02, 0.045, 0.12, std(0x5a7a33, 0.9), 0.02, 0.47, 0, 12);
  stem.rotation.z = -0.25;
  g.add(stem);
  // Carved face: triangle eyes + jagged grin. Emissive orange; the face
  // glows when the Haunted Night lighting preset is on (see setPumpkinGlow
  // in main.js). Face pieces sit just proud of the ridged surface.
  const faceMat = new THREE.MeshStandardMaterial({
    color: 0x1a0d00, roughness: 0.9, emissive: 0xff8c1a, emissiveIntensity: 0,
  });
  function tri(w, h) {
    const s = new THREE.Shape();
    s.moveTo(-w / 2, h / 2); s.lineTo(w / 2, h / 2); s.lineTo(0, -h / 2); s.closePath();
    return new THREE.ShapeGeometry(s);
  }
  const eyeL = new THREE.Mesh(tri(0.075, 0.07), faceMat);
  eyeL.position.set(-0.11, 0.3, 0.28);
  eyeL.rotation.y = -0.3;
  g.add(eyeL);
  const eyeR = new THREE.Mesh(tri(0.075, 0.07), faceMat);
  eyeR.position.set(0.11, 0.3, 0.28);
  eyeR.rotation.y = 0.3;
  g.add(eyeR);
  // Jagged grin
  const mouth = new THREE.Shape();
  mouth.moveTo(-0.13, 0.03);
  mouth.lineTo(-0.08, -0.04); mouth.lineTo(-0.03, 0.01); mouth.lineTo(0.02, -0.04);
  mouth.lineTo(0.07, 0.01); mouth.lineTo(0.13, 0.03); mouth.lineTo(0.10, 0.055);
  mouth.lineTo(0.05, 0.02); mouth.lineTo(0, 0.055); mouth.lineTo(-0.05, 0.02);
  mouth.lineTo(-0.10, 0.055);
  mouth.closePath();
  const mouthMesh = new THREE.Mesh(new THREE.ShapeGeometry(mouth), faceMat);
  mouthMesh.position.set(0, 0.19, 0.29);
  g.add(mouthMesh);
  // Warm glow spilling out of the carved face
  const glow = new THREE.PointLight(0xff8c1a, 0, 2.5, 1.6);
  glow.position.set(0, 0.25, 0.2);
  glow.visible = false;
  g.add(glow);
  return finish(g, 'pumpkin', "Jack-o'-Lantern", [skinMat], { radius: 0.35, pumpkinGlow: glow, faceMat });
}

export const FACTORIES = {
  'sofa': makeSofa,
  'armchair': makeArmchair,
  'coffee-table': makeCoffeeTable,
  'rug': makeRug,
  'floor-lamp': makeFloorLamp,
  'bookshelf': makeBookshelf,
  'wardrobe': makeWardrobe,
  'tv-stand': makeTvStand,
  'dining-set': makeDiningSet,
  'bed': makeBed,
  'desk-set': makeDeskSet,
  'plant': makePlant,
  'pumpkin': makePumpkin,
};

// Catalog metadata used to render the left panel (accent color is the button thumb).
export const CATALOG = [
  { type: 'sofa', name: 'Sofa', dims: '2.0 × 0.9 m', color: '#5b7fa6' },
  { type: 'armchair', name: 'Armchair', dims: '0.95 × 0.9 m', color: '#9a6b4f' },
  { type: 'coffee-table', name: 'Coffee Table', dims: '1.1 × 0.55 m', color: '#8a5a33' },
  { type: 'rug', name: 'Rug', dims: '2.4 × 1.6 m', color: '#c4b49a' },
  { type: 'floor-lamp', name: 'Floor Lamp', dims: '1.55 m tall', color: '#f5e6c8' },
  { type: 'bookshelf', name: 'Bookshelf', dims: '1.0 × 1.8 m', color: '#7a4f2a' },
  { type: 'wardrobe', name: 'Wardrobe', dims: '1.6 × 2.0 m', color: '#7d5a38' },
  { type: 'tv-stand', name: 'TV + Stand', dims: '1.6 × 0.45 m', color: '#5c4632' },
  { type: 'dining-set', name: 'Dining Set', dims: '1.5 × 0.9 m', color: '#9c6b3f' },
  { type: 'bed', name: 'Bed', dims: '1.6 × 2.1 m', color: '#7a8ba8' },
  { type: 'desk-set', name: 'Desk + Chair', dims: '1.4 × 0.7 m', color: '#8a6a45' },
  { type: 'plant', name: 'Potted Plant', dims: '0.35 m wide', color: '#4a8a3f' },
  { type: 'pumpkin', name: "Jack-o'-Lantern", dims: '0.55 m wide', color: '#e07b1f' },
];
