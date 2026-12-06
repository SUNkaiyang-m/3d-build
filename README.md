# 3D Build

Furnish a room in the browser. Drag procedural furniture around a 6 m × 5 m
room, change the light, and hand someone the layout as a link or a JSON file.
No account, no install, no 3D model files.

**[Open the live demo](https://sunkaiyang-m.github.io/3d-build/)** · [Demo video](https://youtu.be/KKRhHFy8QXg) · [Devpost](https://devpost.com/software/3d-build-tq156k)

The page opens on a living room. Wide, Eye, and Plan (top left of the room) move the camera. The view through the window follows the lighting preset.

![Living room preset in the dollhouse view. Daylight, hills, and clouds show through the window.](docs/images/wide-day.png)

![Eye-level view with Haunted Night lighting. A jack-o'-lantern from the catalog sits by the TV, and the window shows a moon.](docs/images/eye-haunted.png)

![Top-down Plan view of that same Haunted Night room.](docs/images/plan.png)

Built for **Kiroween 2026** (Kiro hackathon) as a solo entry. The demo video walks through presets, dragging, recoloring, lighting, and JSON export. Wide / Eye / Plan and Share were added after that recording.

## What you can do

- **12 pieces of furniture**, built from Three.js primitives: sofa, armchair, coffee table, rug, floor lamp, bookshelf, TV and stand, dining table with four chairs, bed, desk and office chair, potted plant, jack-o'-lantern.
- **Drag to move.** Click a piece and drag it across the floor. It stays inside the room. Orbit is paused while you drag.
- **Rotate, duplicate, delete.** 45° steps, `R` to rotate, `Delete` to remove, `Esc` to deselect. Sliders for position and rotation, and color swatches for the piece you selected.
- **The room.** 7 wall colors, 4 floors (light wood, dark wood, tile, carpet), and Day / Sunset / Night / Haunted Night. Floor lamps and soft shadows can be toggled. Haunted Night turns on the lamps and makes jack-o'-lantern faces glow.
- **The window** looks onto a sky that changes with the lighting preset: sun and clouds, sunset, or a moon.
- **Three cameras.** Wide is the dollhouse view the page opens on. Eye stands in the room, looking toward the window. Plan looks straight down.
- **One-click layouts:** Living Room, Bedroom, Office.
- **Save, load, export, import.** Edits are stored in this browser. Export downloads JSON. Import rejects a file that is not a layout and leaves the room as it was.
- **Share** copies a link with the layout in the URL hash (`#room=`). Opening it rebuilds the room. Nothing is uploaded.

## Stack

- [Three.js](https://threejs.org/) r160 from a CDN import map (`three@0.160.0`, `OrbitControls` from `three/addons/`)
- Vanilla ES modules — no framework, no bundler, no backend
- Wood and tile floors are canvas textures generated in the page
- Static hosting. The live demo is GitHub Pages, published from the `main` branch root

## Run it locally

From the project root:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000.

## Phone

On a narrow screen the room fills the page and Catalog / Properties become one bottom panel. One finger on furniture drags it. One finger on empty floor orbits. Two fingers pinch to zoom and pan. Move / Orbit (top right of the room) makes one finger orbit even when it starts on furniture. Targets are at least 44 px on touch screens.

`node scripts/mobile-touch.mjs` checks those gestures in a 390×844 touch browser, and checks that a desktop mouse drag still moves furniture. See [CONTRIBUTING.md](CONTRIBUTING.md).

## Project layout

```
index.html
css/styles.css
js/
  main.js        scene, room, camera, selection, drag, UI, save/load
  furniture.js   procedural furniture and the catalog
  presets.js     living room, bedroom, office
  textures.js    wood and tile floors
  exterior.js    the view through the window
  share.js       layout ↔ URL hash
docs/            README screenshots and the social-preview image
.kiro/           hackathon spec and steering notes
```

## Kiro

The app was built with Kiro from the spec in `.kiro/specs/3d-room-designer/` (`requirements.md`, `design.md`, `tasks.md`) and the notes in `.kiro/steering/product.md`. That directory is part of the repo.

## License

MIT. See [LICENSE](LICENSE).
