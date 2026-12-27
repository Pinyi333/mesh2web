# Changelog

All notable changes are documented here. This project follows
[Semantic Versioning](https://semver.org).

## Unreleased

- **@mesh2web/element**: new `environment` attribute/property loads an
  equirectangular map (`.hdr`, JPG, PNG, WebP) for reflections instead of the
  lighting preset's room environment, so chrome and other mirror-like metals
  get crisp, high-contrast reflections. The HDR decoder is a separate lazy
  chunk, fetched only for `.hdr` files. New `tone-mapping` attribute
  (`aces` · `agx` · `neutral` · `none`) overrides the preset. A broken
  environment fires `error` with `code: 'environment-failed'` and falls back to
  the preset without blocking the model.
- **Precise normals for mirror-like materials**: `--normal-bits <8-16>` (and
  `normalBits` in the config and API). Meshopt compression stores normals with
  8 bits, which makes reflection edges on chrome look jagged; 12 bits keeps them
  smooth. On the hero model at the same triangle count (79k): 304 KB → 449 KB.
  The default is unchanged.
- **Site**: the hero model is a twisted liquid-chrome form
  (`models/chrome.glb`, 373 KB, 66k tris, 1 draw call; the full-resolution
  source is 6.03 MB, 263k tris, 1 draw call; LOD1 is 196 KB, 33k tris) lit by a
  self-made greyscale studio environment (`models/studio-chrome.hdr`, 2048×512,
  367 KB). It opens on its front and sways around it instead of spinning;
  dragging is still free, and it eases back to the front after a pause. The
  sculpture used further down the page is unchanged.
- **Never overwrites your model**: `mesh2web optimize model.glb` used to write
  the result over `model.glb`. When the output would replace the source it is
  now written as `model.min.glb` (LODs, report and embed follow). `build`
  refuses an `output` folder equal to `input`, and skips an `output` folder
  nested inside `input` (no more re-optimizing its own results in `--watch`).
- **Characters and instanced models are framed correctly**: `<web-model>`
  measured raw vertex data, ignoring skinning, morph targets and
  `EXT_mesh_gpu_instancing`. Rigged characters showed up tiny or cropped, and
  differently before and after optimization (quantization changes the raw
  data). It now measures the posed mesh and every instance. Posters too.
- **LODs carry smaller textures**: LOD textures shrink with the geometry
  (2048 → 1024 px at ratio 0.5, → 512 px at 0.2). On DamagedHelmet the LODs
  were 2.10 MB and 2.07 MB (same textures as the main model); now 303 KB and 138 KB.
- **Fits the size budget with textures, not just triangles**: when a model is
  over `maxSizeKB` / `maxTextureMemoryMB` and textures are most of it, they are
  stepped down to no less than 512 px; the report lists the change
  (`adjustments`). `--no-fit` keeps them. Over-budget results include a `hint`
  that names what to change.
- **Correct source size for `.gltf`**: the "before" size counts the `.bin` and
  image files, not only the JSON (`4.8 KB → 35.9 KB −0%` became `120 KB → 36 KB −70%`).
- **Cleaner CLI output**: glTF-Transform warnings are explained in plain
  language, shown once, after the progress line; a missing file says
  `File not found: …`.
- **KTX2 textures**: `--texture-format ktx2` (and `textures.format: "ktx2"`)
  encodes textures with Basis Universal in Node and in the browser (ETC1S for
  color, UASTC for normal maps, `--texture-mode` to force one). Reports and
  `inspect` show texture GPU memory; `--max-texture-memory` /
  `budget.maxTextureMemoryMB` fails CI with exit code 2. `<web-model>` loads
  the KTX2 transcoder only for models that use it (`ktx2-transcoder-path`).
- **AR**: `<web-model ar>` opens Android Scene Viewer or iOS AR Quick Look
  (`ar-src`, `ios-src`, `ar-placement`, `ar-scale`, `activateAR()`,
  `exportUSDZ()`, `ar-status` event). `mesh2web optimize --ar` / `"ar": true`
  writes `name.ar.glb` (Draco + PNG/JPEG) and `name.usdz`.
- **Studio**: texture format (WebP / KTX2) and "AR files" options; the zip
  then includes `name.ar.glb` and `name.usdz`, and the stats show GPU memory.

## 0.1.0 (2026-11-27)

First public version.

- **@mesh2web/core**: inspect (health check with fixes), clean (dedup, flatten,
  weld, smooth normals, join, prune), meshoptimizer simplification with
  budget fitting, WebP texture resize, LOD generation, Meshopt/Draco
  compression, JSON + HTML reports, OBJ import, embed snippets. Node and
  browser entries.
- **@mesh2web/cli**: `inspect`, `optimize`, `build [--watch]`, `init`,
  `presets` (including `--json` for complete preset definitions); budgets with exit code 2; posters via headless Chromium.
- **@mesh2web/element**: `<web-model>` with poster-first lazy loading
  (`lazy` / `eager` / `interaction`), adaptive quality and LOD selection,
  on-demand rendering, off-screen pause, five lighting presets, page-first
  gestures, keyboard control, reduced-motion support, tweenable `camera`,
  `animation` and `exposure`, and an optional GSAP ScrollTrigger bridge.
- **Studio**: in-browser optimization in a Web Worker, split before/after
  compare, zip export.
- **Docs**: 30-second start, comparison table, CDN usage (jsDelivr / unpkg)
  and integration guides for Three.js, Webflow, Framer and WordPress, in
  English and Traditional Chinese. `npm run media` renders the README
  before/after GIF and the social preview image.
