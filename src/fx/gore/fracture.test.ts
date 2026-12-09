import { SphereGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import { disposeFractureCache, fracture } from './fracture';

describe('fracture', () => {
  it('splits into up to N chunks that keep every triangle, and caches per geometry', () => {
    const src = new SphereGeometry(1, 16, 12);
    const tris = src.index!.count / 3;
    const chunks = fracture(src, 10);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.length).toBeLessThanOrEqual(10);
    expect(chunks.reduce((n, c) => n + c.geometry.getAttribute('position').count / 3, 0)).toBe(tris);
    for (const c of chunks) {
      expect(c.geometry.hasAttribute('normal')).toBe(true);
      expect(c.radius).toBeGreaterThan(0);
      expect(c.center.length()).toBeLessThanOrEqual(1.0001);
    }
    expect(fracture(src, 10)).toBe(chunks);
    disposeFractureCache();
    expect(fracture(src, 10)).not.toBe(chunks);
  });

  it('handles fewer triangles than requested chunks', () => {
    const src = new SphereGeometry(1, 3, 2);
    expect(fracture(src, 64).length).toBeLessThanOrEqual(src.index!.count / 3);
    disposeFractureCache();
  });
});
