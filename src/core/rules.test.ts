import { parseSquare } from 'chessops/util';
import { describe, expect, it } from 'vitest';
import {
  chess960BackRank,
  chess960Fen,
  createPosition,
  engineUci,
  fenOf,
  needsPromotion,
  parseEngineMove,
  playAndDescribe,
  positionResult,
  resolveMove,
  uiDests,
} from './rules';

const sq = (n: string) => parseSquare(n)!;

const playSans = (variant: Parameters<typeof createPosition>[0], uci: string[], fen?: string) => {
  const pos = createPosition(variant, { fen });
  const descs = uci.map((u) => {
    const m = parseEngineMove(pos, u);
    if (!m) throw new Error(`illegal ${u} in ${fenOf(pos)}`);
    return playAndDescribe(pos, m);
  });
  return { pos, descs };
};

describe('chess960', () => {
  it('index 518 is the standard setup', () => {
    expect(chess960BackRank(518).join(',')).toBe('rook,knight,bishop,queen,king,bishop,knight,rook');
  });
  it('index 0 is BBQNNRKR', () => {
    expect(chess960Fen(0).split('/')[0]).toBe('bbqnnrkr');
  });
  it('every index has bishops on opposite colours and king between rooks', () => {
    for (let i = 0; i < 960; i++) {
      const r = chess960BackRank(i);
      const b = r.flatMap((x, idx) => (x === 'bishop' ? [idx] : []));
      expect((b[0] + b[1]) % 2).toBe(1);
      const rooks = r.flatMap((x, idx) => (x === 'rook' ? [idx] : []));
      const k = r.indexOf('king');
      expect(rooks[0] < k && k < rooks[1]).toBe(true);
    }
  });
  it('rejects out of range indices', () => {
    expect(() => chess960BackRank(960)).toThrow(RangeError);
    expect(() => chess960BackRank(-1)).toThrow(RangeError);
    expect(() => chess960BackRank(1.5)).toThrow(RangeError);
  });
});

describe('castling', () => {
  const fen = 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1';
  it('accepts king two-square click and normalizes to king-takes-rook', () => {
    const pos = createPosition('standard', { fen });
    const m = resolveMove(pos, sq('e1'), sq('g1'));
    expect(m).toEqual({ from: sq('e1'), to: sq('h1') });
    expect(engineUci(pos, m!, false)).toBe('e1g1');
    expect(engineUci(pos, m!, true)).toBe('e1h1');
  });
  it('describes the rook jump', () => {
    const { descs } = playSans('standard', ['e1c1'], fen);
    expect(descs[0].to).toBe(sq('c1'));
    expect(descs[0].castle).toEqual({ rookFrom: sq('a1'), rookTo: sq('d1') });
    expect(descs[0].captured).toEqual([]);
  });
  it('ui dests show g1 and h1 for the king', () => {
    const pos = createPosition('standard', { fen });
    const d = uiDests(pos).get(sq('e1'))!;
    expect(d).toContain(sq('g1'));
    expect(d).toContain(sq('h1'));
  });
  it('960 castling where king does not move square uses the rook square', () => {
    // king on g1 already, rook on h1
    const f = '1r4kr/pppppppp/8/8/8/8/PPPPPPPP/1R4KR w HBhb - 0 1';
    const pos = createPosition('chess960', { fen: f });
    const m = resolveMove(pos, sq('g1'), sq('h1'));
    expect(m).toBeDefined();
    const d = playAndDescribe(pos, m!);
    expect(d.to).toBe(sq('g1'));
    expect(d.castle).toEqual({ rookFrom: sq('h1'), rookTo: sq('f1') });
  });
});

describe('captures', () => {
  it('en passant removes the pawn behind', () => {
    const { descs } = playSans('standard', ['e2e4', 'a7a6', 'e4e5', 'd7d5', 'e5d6']);
    expect(descs[4].captured).toEqual([{ role: 'pawn', color: 'black', square: sq('d5') }]);
  });
  it('promotion with capture', () => {
    const pos = createPosition('standard', { fen: '1r2k3/P7/8/8/8/8/8/4K3 w - - 0 1' });
    expect(needsPromotion(pos, sq('a7'), sq('b8'))).toBe(true);
    const m = resolveMove(pos, sq('a7'), sq('b8'), 'knight')!;
    const d = playAndDescribe(pos, m);
    expect(d.promotion).toBe('knight');
    expect(d.captured.map((c) => c.role)).toEqual(['rook']);
    expect(d.san).toBe('axb8=N');
  });
  it('atomic capture explodes neighbours and the capturer', () => {
    const { descs } = playSans('atomic', ['e2e4', 'd7d5', 'e4d5']);
    const d = descs[2];
    expect(d.moverDestroyed).toBe(true);
    expect(d.captured.some((c) => c.square === sq('d5'))).toBe(true);
  });
  it('illegal moves are rejected', () => {
    const pos = createPosition('standard');
    expect(resolveMove(pos, sq('e2'), sq('e5'))).toBeUndefined();
    expect(resolveMove(pos, sq('e7'), sq('e5'))).toBeUndefined();
    expect(resolveMove(pos, sq('e4'), sq('e5'))).toBeUndefined();
  });
});

describe('results', () => {
  it('fool’s mate', () => {
    const { pos } = playSans('standard', ['f2f3', 'e7e5', 'g2g4', 'd8h4']);
    expect(positionResult(pos)).toEqual({ winner: 'black', reason: 'checkmate' });
  });
  it('stalemate', () => {
    const pos = createPosition('standard', { fen: '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1' });
    expect(positionResult(pos)).toEqual({ winner: undefined, reason: 'stalemate' });
  });
  it('king of the hill', () => {
    const { pos } = playSans('kingofthehill', ['d2d3', 'e8e7', 'd3d4'], '4k3/8/8/8/8/8/3K4/8 w - - 0 1');
    expect(positionResult(pos)).toEqual({ winner: 'white', reason: 'variant' });
  });
  it('three-check', () => {
    const fen = '4k3/8/8/8/8/8/8/R3K3 w - - 0 1 +2+0';
    const pos = createPosition('3check', { fen });
    playAndDescribe(pos, parseEngineMove(pos, 'a1a8')!);
    expect(positionResult(pos)).toEqual({ winner: 'white', reason: 'variant' });
  });
  it('insufficient material', () => {
    const pos = createPosition('standard', { fen: '8/8/8/4k3/8/8/8/4K3 w - - 0 1' });
    expect(positionResult(pos)?.reason).toBe('insufficient');
  });
  it('ongoing game has no result', () => {
    expect(positionResult(createPosition('standard'))).toBeUndefined();
  });
});
