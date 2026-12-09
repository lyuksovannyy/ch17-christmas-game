import { describe, expect, it } from 'vitest';
import { squareToWorld, worldToSquare } from './coords';

describe('coords', () => {
  it('round-trips every square', () => {
    for (let sq = 0; sq < 64; sq++) {
      const v = squareToWorld(sq);
      expect(worldToSquare(v.x, v.z)).toBe(sq);
    }
  });
  it('a1 is at +x,-z; h8 at -x,+z', () => {
    expect(squareToWorld(0).toArray()).toEqual([3.5, 0, -3.5]);
    expect(squareToWorld(63).toArray()).toEqual([-3.5, 0, 3.5]);
  });
  it('off-board is undefined', () => {
    expect(worldToSquare(4.01, 0)).toBeUndefined();
    expect(worldToSquare(0, -4.01)).toBeUndefined();
  });
});
