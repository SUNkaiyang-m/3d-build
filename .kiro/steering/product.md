# Product Steering — 3D Build

## What it is
3D Build is a browser-based 3D room designer. Anyone can open the page and
furnish a room in seconds: pick furniture from a catalog, drag it around,
change colors, floors and lighting, and save or share the layout.

## Who it is for
- People planning a room makeover who want to see furniture in place before
  buying anything.
- Students, renters and first-time homeowners with no CAD experience.
- Hackathon judges: the whole value is visible in under a minute — add a
  sofa, drag it, switch to Night lighting.

## Core value
Zero setup, zero learning curve. No account, no install, no import of model
files. The room is ready the moment the page loads (a living-room preset is
applied by default), and every control does something visible immediately.

## Product principles
- **Everything must work.** No placeholder buttons, no "coming soon", no
  fake controls. If it is on screen, it functions.
- **Instant feedback.** Dragging, recoloring and lighting changes update the
  3D view in the same frame — no apply buttons.
- **Real proportions.** The room is 6 m x 5 m and every item is modeled in
  meters, so a layout that looks right here would look right in a real room.
- **Portable layouts.** A room is plain JSON: save it in the browser,
  download it, send it to a friend, import it back.
- **Honest scope.** One room, one camera, eleven furniture types. Depth
  over breadth: dragging, rotation, colors and lighting all work properly
  instead of many half-finished features.

## Out of scope (deliberately)
- Multiple rooms, walls editing, or custom room dimensions.
- User-uploaded 3D models (all furniture is procedural by design).
- Accounts, cloud sync, or any backend.
- AR / VR modes.

## Success criteria for the hackathon demo
- Page loads with zero console errors on a fresh browser.
- A first-time user furnishes a room, moves a sofa, changes the wall color
  and switches to Night lighting within 60 seconds, unprompted.
- The demo video (<3 min) shows: preset layouts, drag-to-move, rotation,
  color/floor/lighting changes, and JSON export/import.
