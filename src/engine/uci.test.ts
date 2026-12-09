import { describe, expect, it } from 'vitest';
import { ELO_MAX, ELO_MIN, eloLabel, eloParams, ENGINE_ELO, lineCp, parseBestMove, parseInfo, pickWeakMove } from './uci';

describe('parseInfo', () => {
  it('parses cp lines with multipv', () => {
    const l = parseInfo('info depth 12 seldepth 18 multipv 2 score cp -35 nodes 100 nps 5 pv e7e5 g1f3 b8c6');
    expect(l).toEqual({ depth: 12, multipv: 2, score: { cp: -35 }, pv: ['e7e5', 'g1f3', 'b8c6'], bound: undefined });
  });
  it('parses mate scores and bounds', () => {
    expect(parseInfo('info depth 5 score mate -2 pv h7h8')?.score).toEqual({ mate: -2 });
    expect(parseInfo('info depth 5 score cp 10 lowerbound pv e2e4')?.bound).toBe('lower');
  });
  it('ignores non-search info', () => {
    expect(parseInfo('info string NNUE evaluation enabled')).toBeUndefined();
    expect(parseInfo('info depth 1 currmove e2e4')).toBeUndefined();
    expect(parseInfo('readyok')).toBeUndefined();
    expect(parseInfo('info depth 3 score cp x pv e2e4')).toBeUndefined();
  });
});

describe('parseBestMove', () => {
  it('extracts moves and none', () => {
    expect(parseBestMove('bestmove e2e4 ponder e7e5')).toBe('e2e4');
    expect(parseBestMove('bestmove (none)')).toBeNull();
    expect(parseBestMove('info depth 1')).toBeUndefined();
  });
});

describe('eloParams', () => {
  const sf = ENGINE_ELO.stockfish;
  const fairy = ENGINE_ELO.fairy;
  it('uses UCI_Elo inside the engine range', () => {
    const p = eloParams(1800, sf);
    expect(p).toMatchObject({ limitStrength: true, uciElo: 1800, skill: 20 });
    expect(p.depth).toBeUndefined();
  });
  it('rounds and clamps UCI_Elo to the engine range edges', () => {
    expect(eloParams(1320, sf).uciElo).toBe(1320);
    expect(eloParams(1500.6, sf).uciElo).toBe(1501);
  });
  it('full strength at or above engine max', () => {
    expect(eloParams(3190, sf)).toMatchObject({ limitStrength: false, skill: 20 });
    expect(eloParams(3200, sf).uciElo).toBeUndefined();
    expect(eloParams(2900, fairy).limitStrength).toBe(false);
  });
  it('below engine min: weak MultiPV play, more mistakes at lower Elo', () => {
    const lo = eloParams(ELO_MIN, sf);
    const hi = eloParams(1300, sf);
    expect(lo.limitStrength).toBe(false);
    expect(lo.depth).toBe(1);
    expect(lo.weak!.multipv).toBeGreaterThan(10);
    expect(lo.weak!.blunder).toBeGreaterThan(0.3);
    expect(hi.weak!.blunder).toBeLessThan(0.01);
    expect(lo.weak!.temperature).toBeGreaterThan(hi.weak!.temperature);
    expect(hi.depth!).toBeGreaterThanOrEqual(lo.depth!);
    expect(eloParams(1800, sf).weak).toBeUndefined();
  });
  it('fairy below its 500 floor is weak too', () => {
    expect(eloParams(400, fairy).weak).toBeDefined();
    expect(eloParams(600, fairy)).toMatchObject({ limitStrength: true, uciElo: 600 });
  });
  it('clamps garbage input', () => {
    expect(eloParams(Number.NaN, sf)).toEqual(eloParams(ELO_MIN, sf));
    expect(eloParams(1e9, sf)).toEqual(eloParams(ELO_MAX, sf));
  });
  it('labels', () => {
    expect(eloLabel(400)).toMatch(/Beginner/);
    expect(eloLabel(3200)).toMatch(/Superhuman/);
  });
});

describe('pickWeakMove', () => {
  const lines = [
    { move: 'best', cp: 50 },
    { move: 'ok', cp: 20 },
    { move: 'hang', cp: -600 },
  ];
  const seq = (...v: number[]) => () => v.shift() ?? 0;
  it('empty → undefined', () => {
    expect(pickWeakMove([], { multipv: 5, blunder: 0, temperature: 50 })).toBeUndefined();
  });
  it('blunder roll picks a random line', () => {
    expect(pickWeakMove(lines, { multipv: 5, blunder: 0.5, temperature: 50 }, seq(0.1, 0.9))).toBe('hang');
  });
  it('low temperature almost always plays best', () => {
    let n = 0;
    for (let i = 0; i < 200; i++) if (pickWeakMove(lines, { multipv: 5, blunder: 0, temperature: 5 }) === 'best') n++;
    expect(n).toBeGreaterThan(190);
  });
  it('high temperature spreads choices, still favours good moves', () => {
    const c: Record<string, number> = {};
    for (let i = 0; i < 2000; i++) {
      const m = pickWeakMove(lines, { multipv: 5, blunder: 0, temperature: 300 })!;
      c[m] = (c[m] ?? 0) + 1;
    }
    expect(c.ok).toBeGreaterThan(400);
    expect(c.best).toBeGreaterThan(c.hang ?? 0);
  });
  it('lineCp ranks mates above any cp', () => {
    expect(lineCp({ mate: 3 })).toBeGreaterThan(lineCp({ mate: 5 }));
    expect(lineCp({ mate: 2 })).toBeGreaterThan(lineCp({ cp: 9000 }));
    expect(lineCp({ mate: -2 })).toBeLessThan(lineCp({ cp: -9000 }));
  });
});
