# 3D Room Designer — Implementation Tasks

- [x] 1. Scaffold static site: `index.html` (import map, three@0.160.0),
      `css/styles.css`, `js/` modules. No build step.
- [x] 2. Scene setup in `js/main.js`: renderer (shadows, ACES, sRGB),
      perspective camera, OrbitControls with polar/distance limits, resize
      handling.
- [x] 3. Room construction: 6x5 m floor, back + left walls (2.8 m),
      window opening with frame/mullions/glass, baseboards.
- [x] 4. Procedural floor textures in `js/textures.js`: wood planks
      (light/dark), ceramic tile; carpet as flat color.
- [x] 5. Furniture factories in `js/furniture.js`: sofa, armchair, coffee
      table, rug, floor lamp (with PointLight), bookshelf with books,
      TV + stand, dining set (table + 4 chairs), bed, desk + office chair,
      potted plant. All primitives, meter-proportioned, with colorables and
      drag radius.
- [x] 6. Catalog panel rendered from `CATALOG` metadata; click adds item at
      a free spot and selects it.
- [x] 7. Selection: raycast pick, blue BoxHelper highlight, properties
      panel show/hide.
- [x] 8. Drag-to-move on floor plane (clamped to room, OrbitControls
      disabled while dragging, 6 px click threshold).
- [x] 9. Rotate (button + `R` key, 45° steps), duplicate, delete (button +
      `Delete`/`Backspace`), `Esc` deselect.
- [x] 10. Properties panel: X/Z sliders, rotation slider, item color
      swatches.
- [x] 11. Room customization: 7 wall colors, 4 floor materials, Day /
      Sunset / Night lighting presets, floor-lamp toggle, shadows toggle.
- [x] 12. Layout presets: Living room, Bedroom, Office (`js/presets.js`).
- [x] 13. Persistence: localStorage save/load + auto-save, export/import
      JSON with validation, Clear All with confirm, item-count badge.
- [x] 14. Kiro structure: `.kiro/specs/3d-room-designer/` (requirements,
      design, tasks), `.kiro/steering/product.md`, README.md.
- [x] 15. Verification: serve with `python3 -m http.server`, screenshot with
      meta-chromium via CDP, zero console errors, exercise add / drag /
      wall color / lighting preset.
- [x] 17. Halloween (Kiroween Costume Contest): "Haunted Night" lighting
      preset (violet moonlight + warm floor-lamp glow, jack-o'-lantern
      faces glow) and a procedural jack-o'-lantern in the catalog (ridged
      squashed sphere, stem, carved emissive face). Behaves like any other
      furniture item: add / drag / rotate / duplicate / delete / recolor,
      saved in JSON layouts.
- [ ] 16. (Parent agent) Push to public GitHub repo with `/.kiro` at root,
      enable GitHub Pages, record <3 min demo video, fill Devpost form.
