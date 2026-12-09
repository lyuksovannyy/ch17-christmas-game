import { describe, expect, it } from 'vitest';
import { angleOf, exitPoint, flatDir, lerpP, squashXZ, travelMs } from './math';

describe('cartoon2d math', () => {
  it('squashXZ preserves area and guards zero', () => {
    expect(squashXZ(0.25) ** 2 * 0.25).toBeCloseTo(1);
    expect(squashXZ(1)).toBe(1);
    expect(Number.isFinite(squashXZ(0))).toBe(true);
  });

  it('flatDir normalises and falls back to +y when coincident', () => {
    const d = flatDir({ x: 0, y: 0 }, { x: 3, y: 4 });
    expect(d.x).toBeCloseTo(0.6);
    expect(d.y).toBeCloseTo(0.8);
    expect(flatDir({ x: 2, y: 2 }, { x: 2, y: 2 })).toEqual({ x: 0, y: 1 });
  });

  it('angleOf points along dir', () => {
    expect(angleOf({ x: 1, y: 0 })).toBeCloseTo(0);
    expect(angleOf({ x: 0, y: 1 })).toBeCloseTo(Math.PI / 2);
  });

  it('exitPoint leaves the board along the nearest edge', () => {
    expect(exitPoint({ x: 7.5, y: 4 }, { x: 1, y: 0 }).x).toBeCloseTo(9.5);
    const diag = exitPoint({ x: 4, y: 7.5 }, { x: Math.SQRT1_2, y: Math.SQRT1_2 });
    expect(diag.y).toBeCloseTo(9.5);
    expect(exitPoint({ x: 0, y: 4 }, { x: -1, y: 0 }).x).toBeCloseTo(-1.5);
  });

  it('travelMs grows with distance and caps', () => {
    expect(travelMs(1000, 0)).toBe(700);
    expect(travelMs(1000, 6)).toBeCloseTo(1300);
    expect(travelMs(1000, 20)).toBeCloseTo(1300);
  });

  it('lerpP interpolates linearly', () => {
    expect(lerpP({ x: 0, y: 0 }, { x: 10, y: 4 }, 0.5)).toEqual({ x: 5, y: 2 });
  });
});
