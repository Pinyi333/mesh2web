import { describe, expect, it } from 'vitest';
import { Document } from '@gltf-transform/core';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { createReport, lodTextureSize } from '../src/index.js';
import { createIO, optimizeFile, readModel, sourceSize } from '../src/node.js';

/** A quad with a noise texture (noise does not compress, so it dominates the file). */
async function noiseQuad(size) {
  const data = Buffer.alloc(size * size * 3);
  for (let i = 0; i < data.length; i++) data[i] = (i * 2654435761) % 251;
  const png = await sharp(data, { raw: { width: size, height: size, channels: 3 } }).png().toBuffer();
  const doc = new Document();
  const buffer = doc.createBuffer();
  const acc = (type, arr) => doc.createAccessor().setType(type).setArray(arr).setBuffer(buffer);
  const texture = doc.createTexture('noise').setImage(new Uint8Array(png)).setMimeType('image/png');
  const prim = doc.createPrimitive()
    .setAttribute('POSITION', acc('VEC3', new Float32Array([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1])))
    .setAttribute('NORMAL', acc('VEC3', new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0])))
    .setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array([0, 0, 1, 0, 1, 1, 0, 1])))
    .setIndices(acc('SCALAR', new Uint16Array([0, 2, 1, 0, 3, 2])))
    .setMaterial(doc.createMaterial('noise').setBaseColorTexture(texture));
  doc.createScene().addChild(doc.createNode('quad').setMesh(doc.createMesh('quad').addPrimitive(prim)));
  return doc;
}

describe('lodTextureSize', () => {
  it('shrinks textures with the LOD ratio, never below 256 px', () => {
    expect(lodTextureSize(2048, 0.5)).toBe(1024);
    expect(lodTextureSize(2048, 0.2)).toBe(512);
    expect(lodTextureSize(512, 0.2)).toBe(256);
    expect(lodTextureSize(1024, 1)).toBe(1024);
  });
});

describe('optimizeFile', () => {
  it('normalBits stores finer normals than the 8-bit default', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'mesh2web-normals-'));
    const io = await createIO();
    const doc = await noiseQuad(8);
    const normal = [Math.sin(0.3), Math.cos(0.3), 0];
    doc.getRoot().listMeshes()[0].listPrimitives()[0].getAttribute('NORMAL')
      .setArray(new Float32Array([...normal, ...normal, ...normal, ...normal]));
    const file = path.join(dir, 'quad.glb');
    await writeFile(file, await io.writeBinary(doc));
    const error = async (normalBits) => {
      const outDir = path.join(dir, String(normalBits));
      const { files } = await optimizeFile(file, { outDir, optimize: { normalBits, simplify: false, lod: [1] } });
      const out = await io.readBinary(new Uint8Array(await readFile(files[0])));
      const n = out.getRoot().listMeshes()[0].listPrimitives()[0].getAttribute('NORMAL').getElement(0, []);
      const length = Math.hypot(n[0], n[1], n[2]);
      return Math.hypot(...normal.map((v, i) => v - n[i] / length));
    };
    const coarse = await error(undefined);
    const fine = await error(12);
    expect(fine).toBeLessThan(0.0006);
    expect(fine).toBeLessThan(coarse);
  });

  it('never overwrites the source model', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'mesh2web-safe-'));
    const input = path.join(dir, 'quad.glb');
    await writeFile(input, await (await createIO()).writeBinary(await noiseQuad(64)));
    const original = await readFile(input);
    const { files, name } = await optimizeFile(input, { optimize: { lod: [1] } });
    expect(name).toBe('quad.min');
    expect(files[0]).toBe(path.join(dir, 'quad.min.glb'));
    expect(Buffer.compare(await readFile(input), original)).toBe(0);
  });

  it('steps textures down to meet the size budget and gives LODs smaller textures', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'mesh2web-fit-'));
    const input = path.join(dir, 'noise.glb');
    await writeFile(input, await (await createIO()).writeBinary(await noiseQuad(1024)));
    const { report, files } = await optimizeFile(input, {
      outDir: path.join(dir, 'out'),
      optimize: { simplify: false, lod: [1, 0.5], textures: { format: 'webp', maxSize: 2048, quality: 90 }, budget: { maxSizeKB: 400 } },
    });
    expect(report.adjustments).toEqual([{ kind: 'texture-size', from: 1024, to: 512, reason: 'size' }]);
    expect(report.after.stats.textures[0].width).toBe(512);
    const lod = inspectSize(await readModel(files[1]));
    expect(lod).toBe(256);

    // --no-fit keeps the textures and explains what to change instead.
    const kept = await optimizeFile(input, {
      outDir: path.join(dir, 'kept'),
      optimize: { simplify: false, lod: [1], fitBudget: false, textures: { format: 'webp', maxSize: 2048, quality: 90 }, budget: { maxSizeKB: 400 } },
    });
    expect(kept.report.adjustments).toEqual([]);
    expect(kept.report.budget.ok).toBe(false);
    expect(kept.report.budget.violations[0].hint).toMatch(/--texture-size 512/);
  });

  it('counts .bin and image files in the size of a .gltf source', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'mesh2web-gltf-'));
    const io = await createIO();
    const doc = await noiseQuad(64);
    doc.getRoot().listBuffers()[0].setURI('quad.bin');
    doc.getRoot().listTextures()[0].setURI('noise.png');
    const input = path.join(dir, 'quad.gltf');
    await io.write(input, doc);
    const json = (await readFile(input)).byteLength;
    const bin = (await readFile(path.join(dir, 'quad.bin'))).byteLength;
    const png = (await readFile(path.join(dir, 'noise.png'))).byteLength;
    expect(await sourceSize(input)).toBe(json + bin + png);
  });

  it('says which file is missing', async () => {
    await expect(optimizeFile(path.join(tmpdir(), 'does-not-exist.glb'))).rejects.toThrow(/File not found: .*does-not-exist\.glb/);
  });
});

describe('createReport hints', () => {
  const stats = (textureBytes) => ({ triangles: 10, drawCalls: 1, textureBytes, textureGpuBytes: 0, textures: [{ width: 2048, height: 2048 }] });
  it('points at textures or geometry, whichever is heavier', () => {
    const tex = createReport({ name: 'a', preset: 'product', before: { bytes: 4000, stats: stats(3000) }, after: { bytes: 3000, stats: stats(2500) }, budget: { maxSizeKB: 1 } });
    expect(tex.budget.violations[0].hint).toMatch(/Textures are 83%.*--texture-size 1024/);
    const geo = createReport({ name: 'a', preset: 'product', before: { bytes: 4000, stats: stats(100) }, after: { bytes: 3000, stats: stats(100) }, budget: { maxSizeKB: 1 } });
    expect(geo.budget.violations[0].hint).toMatch(/Geometry is 97%.*--ratio/);
  });
});

/** Largest texture edge of a document. */
function inspectSize(doc) {
  return Math.max(...doc.getRoot().listTextures().map((t) => Math.max(...t.getSize())));
}
