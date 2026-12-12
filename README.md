# 3D Build — Room Designer

A browser-based 3D room designer. Furnish a room with procedural
3D furniture, drag pieces around, change wall colors, floors and lighting,
and save or share your layout as JSON.

**▶ Live demo: https://sunkaiyang-m.github.io/3d-build/**

![3D Build — the Living Room layout in a Medium (6 × 5 m) room](docs/screenshot.png)

Built for **Kiroween 2026** (Kiro hackathon, Devpost) as a solo entry.

## Features

- **13-piece furniture catalog** — sofa, armchair, coffee table, rug, floor
  lamp, bookshelf, wardrobe, TV + stand, dining table + 4 chairs, bed, desk + office
  chair, potted plant, jack-o'-lantern. All built from Three.js primitives
  (no model files).
- **Drag to move** — click any item to select it, drag it across the floor
  (clamped inside the room, orbit disabled while dragging).
- **Rotate / duplicate / delete** — 45° steps, `R` key rotates,
  `Delete` removes, `Esc` deselects.
- **Undo / redo** — toolbar buttons or `Ctrl+Z` / `Ctrl+Shift+Z` / `Ctrl+Y`
  (⌘ works too), up to 50 steps. Covers adding, deleting, duplicating,
  dragging, rotating, sliders, colors, wall/floor/lighting changes, room
  size, presets, Clear All, Load and Import; a new change clears the redo
  stack, and gestures that change nothing don't create an undo step.
- **Properties panel** — position X/Z sliders, rotation slider, color
  swatches for the selected item.
- **Room customization** — 4 room sizes (Small 4 × 3.5 m, Medium 6 × 5 m,
  Large 8 × 6 m, XL 10 × 7 m; walls, floor, window and camera reframe,
  furniture is clamped inside the new walls, undoable and saved), 7 wall
  colors, 4 floor materials (light wood,
  dark wood, tile, carpet), Day / Sunset / Night / Haunted Night lighting
  presets, floor lamp on/off, soft shadows toggle. The Haunted Night preset
  (violet moonlight + warm lamp glow) makes jack-o'-lantern faces glow.
- **One-click layouts** — Living Room, Bedroom, Office, Dining Room presets.
- **Persistence** — auto-save to localStorage, explicit Save/Load, export
  layout as JSON, import a layout JSON file, Clear All.
- **Export PNG** — download a screenshot of the room as a PNG image
  (`3d-room-YYYYMMDD-HHmm.png`); the selection outline is hidden for the
  shot and the room is left untouched.
- **Live item counter** in the toolbar.
- **Help overlay & accessibility** — the Help button (or `?`) opens a modal
  listing every keyboard shortcut and mouse/touch gesture (`Esc`, backdrop
  click or `?` closes it, focus is trapped inside and returned on close).
  Option buttons and color swatches expose `aria-pressed`, catalog items and
  swatches have descriptive labels, sliders have real `<label>`s, toasts are
  announced via an `aria-live` region, keyboard focus is always visible, and
  `prefers-reduced-motion` disables transitions.

## Keyboard & mouse

| Input | Action |
|---|---|
| Click furniture / drag | Select / move it across the floor |
| Click empty space | Deselect |
| Left-drag empty space | Orbit the camera |
| Scroll wheel | Zoom |
| Right-drag | Pan |
| `R` | Rotate selected item 45° |
| `Delete` / `Backspace` | Delete selected item |
| `Esc` | Deselect (or close the Help overlay) |
| `Ctrl+Z` / `Ctrl+Shift+Z` / `Ctrl+Y` | Undo / redo (⌘ works too) |
| `?` | Open / close the Help overlay |

## Mobile touch

On a phone the room fills the screen and the Catalog / Properties panels
become a bottom panel switched by tabs. Touch gestures:

- **One finger on furniture** — drags it (Move mode, the default).
- **One finger on empty floor** — orbits the camera.
- **Move / Orbit button** (top right of the room) — in Orbit mode one
  finger always orbits, even starting on furniture; a tap still selects.
- **Two fingers** — pinch to zoom, two-finger drag to pan. A second
  finger always wins over a furniture drag, so a pinch works even if the
  first finger landed on furniture.
- **Tap** — selects an item (and opens its Properties panel on a phone);
  tap empty floor to deselect.
- All buttons, swatches and sliders are at least 44 px on touch screens.

## Tech stack

- [Three.js](https://threejs.org/) r160 via CDN import map
  (`three@0.160.0`, `OrbitControls` from `three/addons/`)
- Vanilla ES modules — no framework, no bundler, no backend
- Procedural canvas textures for wood and tile floors

## Run locally

Any static file server works. From the project root:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000 in Chrome (or any modern browser).

## Deploy

It is plain static files — copy the whole folder to GitHub Pages, Netlify,
Vercel, or any static host. No build step, no environment variables.
(The live demo above is GitHub Pages serving this repo's `main` branch.)

## Verification

Playwright checks drive the real UI in desktop and mobile-touch contexts,
print PASS/FAIL per check, exit non-zero on any failure, and write
screenshots to `verify/` (gitignored). They need `npm install` once
(Playwright is the only dev dependency; the app itself has no build step).

```bash
node scripts/mobile-touch.mjs        # touch drag, pinch zoom, tap select
node scripts/undo-redo.mjs           # buttons + shortcuts, desktop + mobile
node scripts/export-png.mjs          # real download, validates the PNG
node scripts/new-furniture.mjs       # Wardrobe: add, recolor, rotate, undo
node scripts/new-layout-preset.mjs   # Dining Room preset, undo/redo
node scripts/room-size.mjs           # 4 sizes, clamping, save/load, invalid
node scripts/help-accessibility.mjs  # Help overlay, focus trap, aria wiring
```

## Kiro usage

This project was built with **Kiro**:

- **Specs** (`.kiro/specs/3d-room-designer/`): `requirements.md` (numbered
  requirements with acceptance criteria), `design.md` (architecture,
  modules, data model), `tasks.md` (implementation checklist) — the app was
  built by working through the spec, task by task.
- **Steering** (`.kiro/steering/product.md`): product overview, principles
  and out-of-scope boundaries that guided feature decisions (e.g. "every
  control must work, no placeholders").
- The `/.kiro` directory is part of the repo, as required by the hackathon.

## Project structure

```
index.html
css/styles.css
js/
  main.js        # scene, room, lights, selection/drag, UI, persistence
  furniture.js   # procedural furniture factories + catalog metadata
  presets.js     # living / bedroom / office / dining layouts
  textures.js    # procedural wood + tile canvas textures
docs/
  screenshot.png # README hero image
scripts/         # Playwright verification checks (see above)
demo-video/      # demo recording + Playwright recorder script
.kiro/
  specs/3d-room-designer/  # requirements.md, design.md, tasks.md
  steering/product.md
```

## License

MIT — see `LICENSE`.
