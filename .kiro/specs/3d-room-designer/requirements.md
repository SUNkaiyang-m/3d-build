# 3D Room Designer — Requirements

## Overview
"3D Build" is a browser-based 3D room designer. A user furnishes a 6 m x 5 m
room with procedural 3D furniture, moves and rotates pieces, changes wall
colors, floor materials and lighting, and saves or shares the layout as JSON.
The app is a static site (no backend, no build step) so it can be hosted on
GitHub Pages and recorded for a demo video.

## Requirements

### 1. Room model
- **REQ-1.1** The room shall be 6 m wide (x) by 5 m deep (z) with 2.8 m high
  walls on the back and left sides (dollhouse view), a floor, baseboards, and
  a framed window on the back wall.
- **REQ-1.2** The camera shall orbit, zoom and pan via OrbitControls and
  shall never go below the floor plane.
- **Acceptance:** Room renders with correct proportions; camera controls work
  in all directions; no view from underneath the floor.

### 2. Furniture catalog
- **REQ-2.1** The catalog shall offer at least 10 items: sofa, armchair,
  coffee table, rug, floor lamp, bookshelf, TV + stand, dining table + 4
  chairs, bed, desk + office chair, potted plant.
- **REQ-2.2** Every item shall be built from Three.js primitives only (no
  external model files) and shall be sensibly proportioned in meters.
- **REQ-2.3** Clicking a catalog item shall add it to the room at a free
  spot and select it.
- **Acceptance:** All 11 catalog items add correctly, look like the named
  object, and sit on the floor (y = 0).

### 3. Selection, move, rotate, edit
- **REQ-3.1** Clicking a furniture item shall select it and show a visible
  highlight (selection box) plus its properties.
- **REQ-3.2** Dragging a selected item on the floor plane shall move it;
  OrbitControls shall be disabled while dragging; the item shall stay inside
  the room (clamped by its footprint).
- **REQ-3.3** A rotate control and the `R` key shall rotate the selected item
  in 45° steps.
- **REQ-3.4** Duplicate and Delete controls shall copy / remove the selected
  item. `Delete` / `Backspace` keys delete; `Esc` deselects.
- **REQ-3.5** The properties panel shall show position X/Z sliders, a
  rotation slider, and color swatches that recolor the selected item.
- **Acceptance:** Each interaction updates the 3D view and the panel
  immediately; dragging never moves an item outside the room.

### 4. Room customization
- **REQ-4.1** Wall color shall be changeable from at least 6 swatches.
- **REQ-4.2** Floor material shall be switchable between light wood, dark
  wood, tile and carpet (procedural textures, no external images).
- **REQ-4.3** Lighting presets Day / Sunset / Night shall change sky color,
  sun color/angle/intensity and ambient light; Night shall turn floor lamps on.
- **REQ-4.4** A floor-lamp toggle shall switch all floor-lamp point lights
  (and shade glow) on or off; a shadows toggle shall enable/disable soft
  shadows.
- **Acceptance:** Every control visibly changes the scene; Night + lamps on
  is visibly brighter around lamps than Night + lamps off.

### 5. Layouts and persistence
- **REQ-5.1** One-click presets "Living room", "Bedroom" and "Office" shall
  clear the room and populate a sensible furnished layout.
- **REQ-5.2** Save shall store the layout in localStorage; Load shall restore
  it; the app shall auto-save after every change.
- **REQ-5.3** Export shall download the layout as a JSON file; Import shall
  load a layout JSON file and rebuild the room (invalid files rejected with a
  message, room unchanged).
- **REQ-5.4** Clear All shall remove all furniture (with confirmation).
- **REQ-5.5** The toolbar shall show the current furniture item count.
- **Acceptance:** Save → reload page → layout identical; export → clear →
  import → layout identical; invalid JSON shows an error and keeps the room.

### 6. UI and language
- **REQ-6.1** The UI shall have a top toolbar (title, presets, save/load,
  export/import, clear, item count), a left catalog panel, a right properties
  panel, and a help hint.
- **REQ-6.2** All UI text shall be in English.
- **Acceptance:** Layout is usable at 1280x800; every button does what its
  label says; no placeholder text or dead controls.

### 7. Technical constraints
- **REQ-7.1** The app shall be plain static files (`index.html`, `css/`,
  `js/` ES modules) with no npm build step and no backend.
- **REQ-7.2** Three.js r160 shall load from the jsDelivr CDN via an import
  map; OrbitControls from `three/addons/`.
- **REQ-7.3** The page shall load with zero console errors and zero failed
  network requests on a normal connection.
- **REQ-7.4** The repo shall contain this `.kiro` spec directory and a README.
- **Acceptance:** `python3 -m http.server` serves the app; it runs in Chrome
  with no console errors; all files are committed to a public GitHub repo
  with `/.kiro` at the root.
