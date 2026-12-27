import {
  cloneDocument, dedup, draco, flatten, join, meshopt,
  prune, quantize, simplify, weld,
} from '@gltf-transform/functions';
import { inspectDocument } from './inspect.js';
import { optimizePresets, DEFAULT_OPTIMIZE_PRESET } from '@mesh2web/presets';

/**
 * @typedef {import('@gltf-transform/core').Document} Document
 * @typedef {import('@gltf-transform/core').Transform} Transform
 *
 * @typedef {Object} OptimizeOptions
 * @property {string} [preset]  `hero` | `product` | `ambient`
 * @property {{ ratio?: number, error?: number } | false} [simplify]
 * @property {'meshopt' | 'draco' | 'none'} [geometry]
 * @property {number} [normalBits]  Precision of compressed vertex normals, 8–16 (default 8).
 *           Raise it (12) for mirror-like materials, where 8-bit normals make reflection
 *           edges look jagged. Meshopt files grow by about half.
 * @property {{ format?: 'webp' | 'png' | 'jpeg' | 'ktx2' | 'keep', maxSize?: number, quality?: number, mode?: 'auto' | 'etc1s' | 'uastc' } | false} [textures]
 *           `ktx2` keeps textures compressed on the GPU (Basis Universal); `mode` picks
 *           ETC1S/UASTC per texture (`auto`) or forces one.
 * @property {number[]} [lod]   Ratios relative to the optimized model, e.g. [1, 0.5, 0.2].
 * @property {{ maxSizeKB?: number, maxTriangles?: number, maxTextureMemoryMB?: number }} [budget]
 * @property {boolean} [fitBudget]  Meet the budget automatically: keep simplifying
 *           (with a looser error bound) until the triangle budget is met, and step
 *           textures down (to no less than 512 px) until the size and texture-memory
 *           budgets are met. Default true.
 *
 * @typedef {Object} PipelineDeps
 * @property {any} [simplifier]   MeshoptSimplifier (from `meshoptimizer`).
 * @property {any} [encoder]      MeshoptEncoder (from `meshoptimizer`).
 * @property {(opts: NonNullable<OptimizeOptions['textures']>) => Transform | null} [textureTransform]
 *           Environment-specific texture step (sharp in Node, canvas in the browser).
 * @property {(opts: NonNullable<OptimizeOptions['textures']>) => Transform | null} [ktx2Transform]
 *           Environment-specific KTX2 step, used when `textures.format` is `ktx2`.
 * @property {(doc: Document) => void | Promise<void>} [beforeTextures]
 *           Called with the cleaned, simplified document right before the texture
 *           step (used to fork the AR variant, which needs PNG/JPEG textures).
 * @property {(doc: Document) => Promise<number>} [measure]
 *           Serialized size of a document in bytes (e.g. `io.writeBinary(doc).byteLength`).
 *           Lets the pipeline shrink textures to meet `budget.maxSizeKB`.
 * @property {(step: string) => void} [onStep]
 */

/**
 * Merge a named preset with explicit overrides. Unknown preset names throw.
 * @param {OptimizeOptions} [options]
 * @returns {Required<Omit<OptimizeOptions, 'preset'>> & { preset: string }}
 */
export function resolveOptions(options = {}) {
  const name = options.preset || DEFAULT_OPTIMIZE_PRESET;
  const preset = optimizePresets[name];
  if (!preset) {
    throw new Error(`Unknown preset "${name}". Available: ${Object.keys(optimizePresets).join(', ')}`);
  }
  const pick = (key) => (options[key] === undefined ? preset[key] : options[key]);
  const mergeObject = (key) => {
    const value = options[key];
    if (value === false) return false;
    return { ...preset[key], ...(value || {}) };
  };
  return {
    preset: name,
    simplify: mergeObject('simplify'),
    geometry: pick('geometry'),
    normalBits: options.normalBits ?? null,
    textures: mergeObject('textures'),
    lod: pick('lod'),
    budget: { ...preset.budget, ...(options.budget || {}) },
    fitBudget: options.fitBudget ?? true,
  };
}

/** @param {Document} doc */
function countTriangles(doc) {
  return inspectDocument(doc).triangles;
}

/**
 * Generate smooth, area-weighted normals for indexed triangle primitives that
 * have none. (glTF-Transform's `normals()` unwelds to make flat normals, which
 * would undo `weld` and defeat simplification.) Existing normals are kept.
 * @param {Document} doc
 * @returns {number} Number of primitives that received normals.
 */
export function addSmoothNormals(doc) {
  let count = 0;
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const position = prim.getAttribute('POSITION');
      const indices = prim.getIndices();
      if (prim.getMode() !== 4 || prim.getAttribute('NORMAL') || !position) continue;
      const vertexCount = position.getCount();
      const n = new Float32Array(vertexCount * 3);
      const a = [0, 0, 0]; const b = [0, 0, 0]; const c = [0, 0, 0];
      const triCount = (indices ? indices.getCount() : vertexCount) / 3;
      for (let t = 0; t < triCount; t++) {
        const i0 = indices ? indices.getScalar(t * 3) : t * 3;
        const i1 = indices ? indices.getScalar(t * 3 + 1) : t * 3 + 1;
        const i2 = indices ? indices.getScalar(t * 3 + 2) : t * 3 + 2;
        position.getElement(i0, a); position.getElement(i1, b); position.getElement(i2, c);
        const e1x = b[0] - a[0], e1y = b[1] - a[1], e1z = b[2] - a[2];
        const e2x = c[0] - a[0], e2y = c[1] - a[1], e2z = c[2] - a[2];
        // Unnormalized cross product = area-weighted face normal.
        const nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
        for (const i of [i0, i1, i2]) { n[i * 3] += nx; n[i * 3 + 1] += ny; n[i * 3 + 2] += nz; }
      }
      for (let i = 0; i < n.length; i += 3) {
        const len = Math.hypot(n[i], n[i + 1], n[i + 2]);
        if (len > 0) { n[i] /= len; n[i + 1] /= len; n[i + 2] /= len; } else { n[i + 1] = 1; }
      }
      prim.setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(n).setBuffer(position.getBuffer()));
      count++;
    }
  }
  return count;
}

/**
 * Structural clean-up shared by every preset: drop duplicates and unused data,
 * merge identical vertices, add missing normals, flatten the hierarchy where
 * safe and join meshes that share a material so the result needs fewer draw calls.
 * Returns the number of primitives that received generated normals.
 * @param {Document} doc
 */
async function clean(doc) {
  await doc.transform(dedup(), flatten(), weld());
  // Normals must exist before `join`: primitives only merge when their vertex
  // attributes match, so a mesh missing normals would stay a separate draw call.
  const generated = addSmoothNormals(doc);
  await doc.transform(
    join({ keepNamed: false }),
    prune({ keepAttributes: false, keepLeaves: false }),
  );
  return generated;
}

/**
 * Run the optimization pipeline on a document **in place**.
 * Order: clean → normals → simplify → textures → compress.
 *
 * Geometry compression is applied last because it quantizes vertex data.
 * @param {Document} doc
 * @param {OptimizeOptions} [options]
 * @param {PipelineDeps} [deps]
 */
export async function optimizeDocument(doc, options = {}, deps = {}) {
  const opts = resolveOptions(options);
  const step = deps.onStep || (() => {});

  step('clean');
  if (await clean(doc)) step('normals');

  if (opts.simplify && deps.simplifier) {
    step('simplify');
    await deps.simplifier.ready;
    await doc.transform(
      simplify({ simplifier: deps.simplifier, ratio: opts.simplify.ratio ?? 0.5, error: opts.simplify.error ?? 0.001, lockBorder: false }),
      prune(),
    );
  }

  const maxTriangles = opts.budget?.maxTriangles;
  if (opts.fitBudget && maxTriangles && deps.simplifier) {
    // The error bound above protects quality; if that leaves the model over
    // budget, trade a little accuracy for meeting it (up to 3 passes).
    for (let pass = 0; pass < 3; pass++) {
      const triangles = countTriangles(doc);
      if (triangles <= maxTriangles) break;
      step('fit-budget');
      await doc.transform(
        simplify({ simplifier: deps.simplifier, ratio: (maxTriangles / triangles) * 0.97, error: 0.01 * (pass + 1) }),
        prune(),
      );
    }
  }

  await deps.beforeTextures?.(doc);

  await encodeTextures(doc, opts.textures, deps, () => step(opts.textures.format === 'ktx2' ? 'textures:ktx2' : 'textures'));

  await compressGeometry(doc, opts, deps, step);
  return opts;
}

/**
 * @param {Document} doc
 * @param {Pick<OptimizeOptions, 'geometry' | 'normalBits'>} opts
 * @param {PipelineDeps} deps
 * @param {(s: string) => void} step
 */
async function compressGeometry(doc, { geometry: method, normalBits }, deps, step) {
  const precision = normalBits ? { quantizeNormal: normalBits } : {};
  if (method === 'meshopt' && deps.encoder) {
    step('compress:meshopt');
    await deps.encoder.ready;
    // The 'high' level stores normals with an 8-bit octahedral filter. Finer
    // normals need 'medium', which quantizes without that filter.
    const level = normalBits > 8 ? 'medium' : 'high';
    await doc.transform(meshopt({ encoder: deps.encoder, level, ...precision }));
  } else if (method === 'draco') {
    // Draco is encoded at write time; the IO must have `draco3d.encoder` registered.
    step('compress:draco');
    await doc.transform(draco({ method: 'edgebreaker', ...precision }));
  } else if (method !== 'none') {
    // No encoder available: quantize only, still a sizeable win.
    step('compress:quantize');
    await doc.transform(quantize(precision));
  }
}

/** Largest power of two that is <= n. */
const floorPow2 = (n) => 2 ** Math.floor(Math.log2(Math.max(1, n)));

/** Smallest texture size the size budget may push textures down to. */
export const MIN_FIT_TEXTURE_SIZE = 512;

/**
 * Texture size for a LOD: textures shrink with the geometry, so a LOD that is
 * shown small (or on a weak device) does not carry full-resolution images.
 * `sqrt(ratio)` keeps texel density roughly in step with the triangle count:
 * 2048 px → 1024 px at ratio 0.5, → 512 px at ratio 0.2. Never below 256 px.
 * @param {number} maxSize
 * @param {number} ratio
 */
export function lodTextureSize(maxSize, ratio) {
  return Math.max(256, Math.min(maxSize, floorPow2(maxSize * Math.sqrt(ratio))));
}

/**
 * Run the environment-specific texture step (WebP/JPEG/PNG or KTX2).
 * @param {Document} doc
 * @param {ReturnType<typeof resolveOptions>['textures']} textures
 * @param {PipelineDeps} deps
 * @param {() => void} [onStart]  Called when a texture step is about to run.
 * @returns {Promise<boolean>} Whether a texture step ran.
 */
async function encodeTextures(doc, textures, deps, onStart) {
  if (!textures || textures.format === 'keep') return false;
  const factory = textures.format === 'ktx2' ? deps.ktx2Transform : deps.textureTransform;
  const transform = factory?.(textures);
  if (!transform) return false;
  onStart?.();
  await doc.transform(transform);
  return true;
}

/** Sum of encoded texture bytes. @param {Document} doc */
const textureBytes = (doc) => doc.getRoot().listTextures().reduce((sum, t) => sum + (t.getImage()?.byteLength ?? 0), 0);

/**
 * Produce LOD variants from an **unquantized, cleaned** document. Each ratio < 1
 * yields a simplified copy. Ratio 1 is the main model and is skipped.
 *
 * Pass the document as it was *before* the texture step to get LODs whose
 * textures shrink with them (see {@link lodTextureSize}); `optimizeWithLods`
 * does this. A document whose textures are already encoded keeps them as-is.
 * @param {Document} source  Document after `clean`/`simplify`, before compression.
 * @param {number[]} ratios
 * @param {OptimizeOptions} options
 * @param {PipelineDeps} deps
 * @param {{ textures?: boolean }} [lodOpts]  `textures: true` runs the texture
 *        step on each LOD at {@link lodTextureSize}.
 * @returns {Promise<{ ratio: number, doc: Document }[]>}
 */
export async function createLods(source, ratios, options, deps, { textures = false } = {}) {
  if (!deps.simplifier) return [];
  const opts = resolveOptions(options);
  const results = [];
  for (const ratio of ratios.filter((r) => r > 0 && r < 1)) {
    const doc = cloneDocument(source);
    await deps.simplifier.ready;
    await doc.transform(
      // A generous error bound: low LODs are seen small or on weak devices.
      simplify({ simplifier: deps.simplifier, ratio, error: 0.02 }),
      prune(),
    );
    if (textures && opts.textures) {
      const maxSize = lodTextureSize(opts.textures.maxSize || 2048, ratio);
      await encodeTextures(doc, { ...opts.textures, maxSize }, deps);
    }
    await compressGeometry(doc, opts, deps, () => {});
    results.push({ ratio, doc });
  }
  return results;
}

/**
 * When the model is over its size (or texture-memory) budget and textures are a
 * large part of it, step the texture size down (2048 → 1024 → 512) until it fits.
 * Geometry is untouched, so only the texture images are re-encoded from the
 * pre-texture copy and swapped in.
 * @param {Document} doc       Finished main document (textures encoded, geometry compressed).
 * @param {Document} preTex    Copy of `doc` taken right before the texture step.
 * @param {ReturnType<typeof resolveOptions>} opts
 * @param {PipelineDeps} deps
 * @returns {Promise<{ from: number, to: number, reason: 'size' | 'texture-memory' } | null>}
 */
async function fitTexturesToBudget(doc, preTex, opts, deps) {
  const { maxSizeKB, maxTextureMemoryMB } = opts.budget || {};
  if (!opts.fitBudget || !opts.textures || opts.textures.format === 'keep') return null;
  if (!(maxSizeKB && deps.measure) && !maxTextureMemoryMB) return null;
  const targets = doc.getRoot().listTextures();
  if (!targets.length || targets.length !== preTex.getRoot().listTextures().length) return null;

  const total = await deps.measure?.(doc);
  const overSize = () => maxSizeKB && total != null && total > maxSizeKB * 1024;
  const overMemory = (d) => maxTextureMemoryMB && (inspectDocument(d).textureGpuBytes ?? 0) > maxTextureMemoryMB * 1048576;
  if (!overSize() && !overMemory(doc)) return null;
  const reason = overMemory(doc) ? 'texture-memory' : 'size';
  // Only worth it when textures carry real weight; otherwise geometry is the problem.
  const currentTex = textureBytes(doc);
  if (reason === 'size' && currentTex < (total - maxSizeKB * 1024) * 0.5) return null;

  const largest = Math.max(...targets.map((t) => Math.max(...(t.getSize() || [0]))));
  const from = Math.min(opts.textures.maxSize || largest, largest);
  let size = from;
  let best = null;
  while (size > MIN_FIT_TEXTURE_SIZE) {
    size = floorPow2(size - 1);
    const work = cloneDocument(preTex);
    if (!(await encodeTextures(work, { ...opts.textures, maxSize: size }, deps))) return null;
    best = { work, size };
    const estimate = total - currentTex + textureBytes(work);
    const sizeOk = !maxSizeKB || total == null || estimate <= maxSizeKB * 1024;
    if (sizeOk && !overMemory(work)) break;
  }
  if (!best) return null;
  const sources = best.work.getRoot().listTextures();
  targets.forEach((texture, i) => {
    texture.setImage(sources[i].getImage()).setMimeType(sources[i].getMimeType());
    if (sources[i].getURI()) texture.setURI(sources[i].getURI());
  });
  return { from, to: best.size, reason };
}

/**
 * Run the pipeline and also build LODs, sharing the clean step.
 *
 * - LODs are simplified from the clean, *pre-texture* model, and their
 *   textures shrink with them, so a LOD is actually lighter to download.
 * - With `fitBudget` (default) and a size or texture-memory budget, textures
 *   are stepped down until the main model fits (needs `deps.measure` for size).
 * @param {Document} doc
 * @param {OptimizeOptions} [options]
 * @param {PipelineDeps} [deps]
 * @returns {Promise<{ options: ReturnType<typeof resolveOptions>, lods: { ratio: number, doc: Document }[],
 *   textureFit: { from: number, to: number, reason: string } | null }>}
 */
export async function optimizeWithLods(doc, options = {}, deps = {}) {
  const opts = resolveOptions(options);
  const step = deps.onStep || (() => {});
  /** @type {Document | null} */
  let preTex = null;
  const result = await optimizeDocument(doc, { ...options, geometry: 'none' }, {
    ...deps,
    beforeTextures: async (d) => {
      preTex = cloneDocument(d);
      await deps.beforeTextures?.(d);
    },
  });
  await compressGeometry(doc, opts, deps, step);

  const textureFit = preTex ? await fitTexturesToBudget(doc, preTex, opts, deps) : null;
  if (textureFit) step('fit-textures');

  let lods = [];
  if (opts.lod?.length > 1 && preTex) {
    step('lod');
    const fitted = textureFit && opts.textures ? { ...options, textures: { ...opts.textures, maxSize: textureFit.to } } : options;
    lods = await createLods(preTex, opts.lod, fitted, deps, { textures: true });
  }
  return { options: result, lods, textureFit };
}
