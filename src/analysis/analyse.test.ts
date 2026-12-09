import { describe, expect, it } from 'vitest';
import { classify, moveAccuracy, moverWin, summarize, whiteCp, winPercent, type PlyAnalysis } from './analyse';

describe('eval math', () => {
  it('winPercent is symmetric and bounded', () => {
    expect(winPercent(0)).toBe(50);
    expect(winPercent(300) + winPercent(-300)).toBeCloseTo(100);
    expect(winPercent(1e9)).toBeLessThan(100);
    expect(winPercent(1e9)).toBe(winPercent(1000));
  });
  it('whiteCp flips for black and handles mate', () => {
    expect(whiteCp({ cp: 50 }, 'black')).toBe(-50);
    expect(whiteCp({ mate: 1 }, 'white')).toBeGreaterThan(whiteCp({ mate: 5 }, 'white'));
    expect(whiteCp({ mate: 0 }, 'white')).toBe(-10_000);
    expect(whiteCp({ mate: 0 }, 'black')).toBe(10_000);
    expect(whiteCp({ mate: -3 }, 'black')).toBeGreaterThan(0);
  });
  it('moverWin', () => {
    expect(moverWin(200, 'black')).toBeCloseTo(100 - winPercent(200));
  });
  it('accuracy is 100 for no loss and falls', () => {
    expect(moveAccuracy(0)).toBeCloseTo(100, 0);
    expect(moveAccuracy(-5)).toBeCloseTo(100, 0);
    expect(moveAccuracy(30)).toBeLessThan(30);
    expect(moveAccuracy(100)).toBe(0);
  });
});

describe('classify', () => {
  const b = { winBefore: 60, played: 'e2e4', best: 'd2d4', legalMoves: 20, sacrifice: false };
  it('thresholds', () => {
    expect(classify({ ...b, winAfter: 60, best: 'e2e4' })).toBe('best');
    expect(classify({ ...b, winAfter: 59 })).toBe('excellent');
    expect(classify({ ...b, winAfter: 56 })).toBe('good');
    expect(classify({ ...b, winAfter: 52 })).toBe('inaccuracy');
    expect(classify({ ...b, winAfter: 45 })).toBe('mistake');
    expect(classify({ ...b, winAfter: 20 })).toBe('blunder');
  });
  it('forced and brilliant', () => {
    expect(classify({ ...b, winAfter: 0, legalMoves: 1 })).toBe('forced');
    expect(classify({ ...b, winAfter: 60, best: 'e2e4', sacrifice: true })).toBe('brilliant');
    // sacrifice in an already totally winning position is just best
    expect(classify({ ...b, winBefore: 99, winAfter: 99, best: 'e2e4', sacrifice: true })).toBe('best');
  });
});

describe('summarize', () => {
  const ply = (n: number, drop: number, c: PlyAnalysis['classification']): PlyAnalysis => ({
    ply: n,
    mover: n % 2 ? 'black' : 'white',
    san: 'x',
    cpAfter: 0,
    winBefore: 50,
    winAfter: 50 - drop,
    accuracy: moveAccuracy(drop),
    classification: c,
  });
  it('counts, accuracy and key moments', () => {
    const r = summarize([ply(0, 0, 'best'), ply(1, 30, 'blunder'), ply(2, 1, 'excellent'), ply(3, 12, 'mistake')]);
    expect(r.white.counts.best).toBe(1);
    expect(r.black.counts.blunder).toBe(1);
    expect(r.white.accuracy).toBeGreaterThan(r.black.accuracy);
    expect(r.keyMoments.map((k) => k.ply)).toEqual([1, 3]);
  });
  it('luck plies are excluded from accuracy and key moments', () => {
    const r = summarize([ply(0, 0, 'best'), ply(2, 60, 'luck')]);
    expect(r.white.accuracy).toBeGreaterThan(99);
    expect(r.white.counts.luck).toBe(1);
    expect(r.keyMoments).toEqual([]);
  });
  it('empty game', () => {
    expect(summarize([]).white.accuracy).toBe(100);
  });
});
