# Contributing

3D Build is a static site. The browser loads `index.html` and the ES modules
under `js/` directly. There is no bundler and no backend.

## Run it

From the project root:

```bash
python3 -m http.server 8000
```

Open http://localhost:8000. Any other static file server works the same way.

## Checks

Syntax and the share-link roundtrip, no browser required:

```bash
npm run check
```

The gesture script needs Playwright's Chromium. It serves a throwaway copy
of the repo, vendors Three.js r160 into that copy, and checks touch and
mouse behavior:

```bash
npm ci
npx playwright install chromium
node scripts/mobile-touch.mjs
```

`node scripts/capture-readme.mjs` regenerates the images under `docs/`.

## Keep these true

- The committed files are the site. GitHub Pages publishes the `main` branch
  root, so a change that needs a build step will not show up on the live demo.
- Furniture stays procedural: Three.js primitives, no model files.
- Export JSON and a Share link are the same layout. A link the app cannot
  read should leave the current room alone.
- UI text stays in English.

## License

MIT. See `LICENSE`.
