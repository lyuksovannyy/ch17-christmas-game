import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { exitPoint, flatDir, squashXZ, travelMs, yawOf } from './math';

describe('cartoon math', () => {
  it('squashXZ preserves volume and guards zero', () => {
    expect(squashXZ(0.25) ** 2 * 0.25).toBeCloseTo(1);
    expect(squashXZ(1)).toBe(1);
    expect(Number.isFinite(squashXZ(0))).toBe(true);
  });

  it('flatDir ignores height and falls back to +z', () => {
    const d = flatDir(new Vector3(0, 0, 0), new Vector3(3, 5, 4));
    expect(d.y).toBe(0);
    expect(d.x).toBeCloseTo(0.6);
    expect(d.z).toBeCloseTo(0.8);
    expect(flatDir(new Vector3(1, 0, 1), new Vector3(1, 2, 1)).toArray()).toEqual([0, 0, 1]);
  });

  it('yawOf points local +z along dir', () => {
    expect(yawOf(new Vector3(0, 0, 1))).toBeCloseTo(0);
    expect(yawOf(new Vector3(1, 0, 0))).toBeCloseTo(Math.PI / 2);
  });

  it('exitPoint leaves the board along the nearest edge', () => {
    expect(exitPoint(new Vector3(3.5, 0, 0.5), new Vector3(1, 0, 0)).x).toBeCloseTo(6.5);
    const diag = exitPoint(new Vector3(0.5, 0, 3.5), new Vector3(Math.SQRT1_2, 0, Math.SQRT1_2));
    expect(diag.z).toBeCloseTo(6.5);
    expect(diag.x).toBeCloseTo(3.5);
    expect(exitPoint(new Vector3(7, 0, 0), new Vector3(1, 0, 0)).x).toBeCloseTo(7);
  });

  it('travelMs grows with distance and caps', () => {
    expect(travelMs(1000, 0)).toBe(700);
    expect(travelMs(1000, 6)).toBeCloseTo(1300);
    expect(travelMs(1000, 20)).toBeCloseTo(1300);
  });
});
