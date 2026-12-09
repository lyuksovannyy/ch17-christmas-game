import { describe, expect, it } from 'vitest';
import { awayFrom, footprintSteps } from './trail';

describe('awayFrom', () => {
  it('points from origin towards at, normalised', () => {
    const d = awayFrom({ x: 4, y: 4 }, { x: 0, y: 4 });
    expect(d.x).toBeCloseTo(1);
    expect(d.y).toBeCloseTo(0);
  });

  it('falls back to +x when the points coincide', () => {
    expect(awayFrom({ x: 2, y: 2 }, { x: 2, y: 2 })).toEqual({ x: 1, y: 0 });
  });
});

describe('footprintSteps', () => {
  it('a piece that does not move leaves no prints', () => {
    expect(footprintSteps({ x: 1, y: 1 }, { x: 1, y: 1 })).toEqual([]);
  });

  it('places prints along the line, alternating sides, in travel order', () => {
    const steps = footprintSteps({ x: 0, y: 0 }, { x: 4, y: 0 });
    expect(steps.length).toBeGreaterThanOrEqual(2);
    for (let i = 1; i < steps.length; i++) expect(steps[i].t).toBeGreaterThan(steps[i - 1].t);
    // travelling along +x: alternating steps land above / below the line
    expect(steps[0].at.y).toBeLessThan(0);
    expect(steps[1].at.y).toBeGreaterThan(0);
    for (const s of steps) expect(s.angle).toBeCloseTo(0);
  });

  it('caps the step count on a long move', () => {
    expect(footprintSteps({ x: 0, y: 0 }, { x: 7, y: 7 }).length).toBeLessThanOrEqual(10);
  });
});
