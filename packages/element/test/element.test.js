import { describe, expect, it } from 'vitest';
import { OrbitState } from '../src/controls.js';
import { pickSource, lowerTier } from '../src/quality.js';
import { environmentKind, parseToneMapping } from '../src/environment.js';

describe('pickSource', () => {
  it('chooses LODs by tier', () => {
    const lods = ['a.lod1.glb', 'a.lod2.glb'];
    expect(pickSource('a.glb', lods, 'high')).toBe('a.glb');
    expect(pickSource('a.glb', lods, 'medium')).toBe('a.lod1.glb');
    expect(pickSource('a.glb', lods, 'low')).toBe('a.lod2.glb');
    expect(pickSource('a.glb', [], 'low')).toBe('a.glb');
  });
  it('lowers tiers down to null', () => {
    expect(lowerTier('high')).toBe('medium');
    expect(lowerTier('low')).toBe(null);
  });
});

describe('OrbitState', () => {
  it('applies and damps inertia within limits', () => {
    const o = new OrbitState();
    o.vPolar = 500;
    expect(o.step()).toBe(true);
    expect(o.polar).toBe(o.maxPolar);
    let frames = 0;
    while (o.step() && frames < 1000) frames++;
    expect(frames).toBeLessThan(1000);
    expect(o.vPolar).toBe(0);
  });
});

describe('environment helpers', () => {
  it('detects .hdr environments, ignoring query and hash', () => {
    expect(environmentKind('studio.hdr')).toBe('hdr');
    expect(environmentKind('/env/Studio.HDR?v=2#x')).toBe('hdr');
    expect(environmentKind('studio.jpg')).toBe('image');
    expect(environmentKind('https://cdn.example/hdr/studio.webp')).toBe('image');
    expect(environmentKind('')).toBe(null);
    expect(environmentKind(null)).toBe(null);
  });
  it('accepts only known tone mappings', () => {
    expect(parseToneMapping('ACES')).toBe('aces');
    expect(parseToneMapping(' none ')).toBe('none');
    expect(parseToneMapping('filmic')).toBe(null);
    expect(parseToneMapping(null)).toBe(null);
  });
});

describe('AR', async () => {
  const { detectARMode, sceneViewerIntent } = await import('../src/ar.js');

  it('detects the platform AR viewer', () => {
    expect(detectARMode({ quickLook: true, userAgent: '' })).toBe('quick-look');
    expect(detectARMode({ quickLook: false, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/131' })).toBe('scene-viewer');
    expect(detectARMode({ quickLook: false, userAgent: 'Mozilla/5.0 (Android 14; Mobile; rv:131.0) Firefox/131' })).toBe(null);
    expect(detectARMode({ quickLook: false, userAgent: 'Mozilla/5.0 (Macintosh) Chrome/131' })).toBe(null);
  });

  it('builds a Scene Viewer intent', () => {
    const url = sceneViewerIntent('https://example.com/m/a b.glb', { title: 'Chair', placement: 'wall', scale: 'fixed', fallbackUrl: 'https://example.com/p' });
    expect(url.startsWith('intent://arvr.google.com/scene-viewer/1.0?')).toBe(true);
    const query = new URLSearchParams(url.slice(url.indexOf('?') + 1, url.indexOf('#')));
    expect(query.get('file')).toBe('https://example.com/m/a b.glb');
    expect(query.get('mode')).toBe('ar_preferred');
    expect(query.get('enable_vertical_placement')).toBe('true');
    expect(query.get('resizable')).toBe('false');
    expect(url).toContain('package=com.google.ar.core');
    expect(url).toContain(`S.browser_fallback_url=${encodeURIComponent('https://example.com/p')};end;`);
  });
});

describe('tightRadius (framing)', async () => {
  const {
    Bone, BoxGeometry, Float32BufferAttribute, Group, InstancedMesh, Matrix4, MeshBasicMaterial, Skeleton, SkinnedMesh, Vector3,
  } = await import('three');
  const { tightRadius } = await import('../src/viewer.js');

  it('measures skinned meshes in their posed size, not their raw data', () => {
    // Raw positions span ±50 (e.g. centimeters), the skeleton scales them by 0.01.
    const geometry = new BoxGeometry(100, 100, 100);
    const count = geometry.attributes.position.count;
    geometry.setAttribute('skinIndex', new Float32BufferAttribute(new Array(count * 4).fill(0), 4));
    geometry.setAttribute('skinWeight', new Float32BufferAttribute(new Array(count).fill([1, 0, 0, 0]).flat(), 4));
    const bone = new Bone();
    bone.scale.setScalar(0.01);
    const mesh = new SkinnedMesh(geometry, new MeshBasicMaterial());
    const root = new Group().add(bone, mesh);
    root.updateMatrixWorld(true);
    mesh.bind(new Skeleton([bone], [new Matrix4()]), new Matrix4());
    expect(tightRadius(root, new Vector3())).toBeCloseTo(Math.sqrt(3) * 0.5, 3);
  });

  it('includes every instance of an instanced mesh', () => {
    const mesh = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial(), 2);
    mesh.setMatrixAt(0, new Matrix4());
    mesh.setMatrixAt(1, new Matrix4().makeTranslation(10, 0, 0));
    mesh.updateMatrixWorld(true);
    // Far corner of the second cube: (10.5, 0.5, 0.5).
    expect(tightRadius(mesh, new Vector3())).toBeCloseTo(Math.hypot(10.5, 0.5, 0.5), 3);
  });
});
