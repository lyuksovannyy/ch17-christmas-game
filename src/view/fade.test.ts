import { describe, expect, it } from 'vitest';
import { fadeAlpha, FADE_OUT_SEC } from './fade';

describe('fadeAlpha', () => {
  it('hold 0 keeps forever', () => {
    expect(fadeAlpha(0, 0)).toBe(1);
    expect(fadeAlpha(1e6, 0)).toBe(1);
  });
  it('full during hold, linear fade after, then 0', () => {
    expect(fadeAlpha(0.5, 1)).toBe(1);
    expect(fadeAlpha(1, 1)).toBe(1);
    expect(fadeAlpha(1 + FADE_OUT_SEC / 2, 1)).toBeCloseTo(0.5);
    expect(fadeAlpha(1 + FADE_OUT_SEC, 1)).toBe(0);
    expect(fadeAlpha(99, 1)).toBe(0);
  });
  it('zero fade duration cuts straight to 0 after hold', () => {
    expect(fadeAlpha(1.01, 1, 0)).toBe(0);
  });
});
