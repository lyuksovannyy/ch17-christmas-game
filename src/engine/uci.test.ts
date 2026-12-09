import { describe, expect, it } from 'vitest';
import { levelParams, parseBestMove, parseInfo } from './uci';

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

describe('levelParams', () => {
  it('clamps and maps', () => {
    expect(levelParams(0).skill).toBe(0);
    expect(levelParams(99).skill).toBe(20);
    expect(levelParams(20).depth).toBe(30);
    expect(levelParams(1).depth).toBe(2);
  });
});
