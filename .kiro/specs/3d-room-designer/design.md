# 3D Room Designer — Design

## Architecture
Static single-page app. No framework, no bundler, no backend.

```
index.html            # layout shell + import map (three@0.160.0 via jsDelivr)
css/styles.css        # dark panels, light canvas, responsive flex layout
js/main.js            # scene, room, lights, selection/drag, UI wiring, persistence
js/furniture.js       # procedural furniture factories + catalog metadata
js/presets.js         # living / bedroom / office layout data
js/textures.js        # procedural canvas textures (wood planks, tile)
```

## Modules

### main.js
- **Scene setup:** `WebGLRenderer` (antialias, PCFSoft shadows, ACES tone
  mapping, sRGB), `PerspectiveCamera` (45°, start (5.4, 4.8, 7.0)),
  `OrbitControls` (damping, polar clamp, distance 3–14).
- **Room:** floor box (6.3 x 0.1 x 5.3, top at y=0), back wall built from
  4 segments around a window opening (x 0–1.6 m, y 0.9–2.1 m), left wall,
  white frame + mullions + transparent glass, white baseboards. One shared
  `wallMat` so wall color changes in one place.
- **Lights:** `HemisphereLight` + shadow-casting `DirectionalLight`
  (2048 shadow map, ±6 m ortho frustum). Lighting presets mutate sun color /
  intensity / position, hemisphere intensity, background color and exposure.
- **Selection:** `THREE.BoxHelper` (blue) attached to the selected group;
  raycast against `state.items` (recursive) and walk up to the group with
  `userData.type`.
- **Dragging:** pointerdown on an item selects it and disables OrbitControls
  (handler registered before OrbitControls is constructed, so it runs first);
  after a 6 px threshold, pointermove raycasts to the y=0 plane and moves the
  item, clamped by `userData.radius`. pointerup re-enables controls and
  auto-saves.
- **State:** single `state` object (items, selected, wallColor, floor,
  lighting, lampsOn, shadows). Every mutation calls `saveToStorage()`.

### furniture.js
- One factory per catalog item. Each returns a `THREE.Group` of primitives
  (Box/Cylinder/Sphere) with `userData = { type, name, colorables,
  radius, lampLight?, shadeMat? }`.
- `colorables` are the materials recolored by the item color swatches
  (shared material instances per item, so one recolor covers the whole item).
- Floor lamp carries a `PointLight` (intensity 0, hidden by default) and an
  emissive shade material.
- `CATALOG` metadata drives the left panel (name, dimensions, thumb color).

### presets.js
- Plain data: arrays of `{ type, x, z, rotation }` per layout. No logic.

### textures.js
- `makeWoodTexture(baseHex)`: 512 px canvas, 6 planks with shade variance,
  grain streaks, gaps and staggered joints.
- `makeTileTexture(baseHex)`: 512 px canvas, 4x4 tiles with grout lines.
- Both return `THREE.CanvasTexture` with repeat wrapping.

## Data model
Layout JSON (v1), used for localStorage, export and import:
```json
{
  "version": 1,
  "wallColor": "#f5f1e8",
  "floor": "light-wood",
  "lighting": "day",
  "lampsOn": false,
  "shadows": true,
  "items": [
    { "type": "sofa", "x": -0.4, "z": 1.4, "rotation": 180, "color": "#5b7fa6" }
  ]
}
```
Rotation is stored in degrees. Import validates: object with an `items`
array, each entry with a known `type` and finite `x`/`z`; invalid input is
rejected with a toast and leaves the room unchanged.

## UI layout
- **Top bar:** brand "3D Build", layout presets, Save / Load / Export JSON /
  Import JSON / Clear All, item-count badge.
- **Left panel:** catalog grid (2 columns), tips list.
- **Right panel:** selected-item properties (rotate/duplicate/delete,
  X/Z sliders, rotation slider, color swatches) + room settings (wall
  swatches, floor buttons, lighting buttons, lamp/shadow toggles).
- **Canvas:** center; toast messages overlay bottom-center.
- **Footer:** one-line help hint.

## Key decisions
- **No external assets:** all furniture is procedural geometry and all floor
  textures are canvas-generated, so the app works offline after the Three.js
  CDN loads and deploys anywhere as static files.
- **Drag vs. orbit conflict:** the item pointerdown handler is registered
  before OrbitControls exists, so it can disable orbiting before OrbitControls
  sees the event; dragging only starts after a 6 px move threshold, so a
  plain click still selects without moving.
- **Clamping by radius:** each item stores a bounding radius; positions are
  clamped to the room minus that radius, which keeps every footprint inside
  the walls even after rotation.
- **Auto-save:** every mutation writes localStorage, so a refresh never loses
  work; explicit Save is kept for user confidence.
