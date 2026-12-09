import { describe, expect, it } from 'vitest';
import { LUCK_OUTCOMES } from '../core/luck';
import { wheelStopAngle } from './luckWheel';

const SLICE = (Math.PI * 2) / LUCK_OUTCOMES.length;

describe('wheelStopAngle', () => {
  it('lands strictly inside the outcome slice, after full turns', () => {
    LUCK_OUTCOMES.forEach((o, i) => {
      for (const j of [0, 0.5, 1]) {
        const a = wheelStopAngle(o, 4, j) - 4 * Math.PI * 2;
        expect(a).toBeGreaterThan(i * SLICE);
        expect(a).toBeLessThan((i + 1) * SLICE);
      }
    });
  });
  it('clamps jitter', () => {
    expect(wheelStopAngle('fail', 0, 5)).toBe(wheelStopAngle('fail', 0, 1));
  });
});
