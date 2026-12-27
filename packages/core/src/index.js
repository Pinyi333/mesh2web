/**
 * @mesh2web/core — environment-agnostic entry. Works in Node and browsers.
 * For file-system helpers (read/write/optimize files) import `@mesh2web/core/node`.
 */
export { inspectDocument } from './inspect.js';
export {
  optimizeDocument, optimizeWithLods, createLods, resolveOptions, addSmoothNormals, lodTextureSize, MIN_FIT_TEXTURE_SIZE,
} from './pipeline.js';
export {
  createReport, renderHtmlReport, checkBudget, estimateLoadTime,
  formatBytes, formatMs, NETWORK_PROFILES,
} from './report.js';
export { objToDocument } from './obj.js';
export { createEmbedSnippet } from './embed.js';
export { ktx2Textures, ktx2Settings, ktx2Size, estimateGpuBytes, textureSlots } from './ktx2.js';
export { optimizePresets, lightingPresets } from '@mesh2web/presets';
