import { parseSquare } from 'chessops/util';
import { describe, expect, it } from 'vitest';
import {
  allowedOutcomes,
  heartAttackPosition,
  LUCK_WEIGHTS,
  misclickCandidates,
  passPosition,
  pickOutcome,
  planLuck,
} from './luck';
import { createPosition, fenOf, resolveMove } from './rules';

const sq = (n: string) => parseSquare(n)!;
const seq = (...xs: number[]) => {
  let i = 0;
  return () => xs[i++ % xs.length];
};

describe('pickOutcome', () => {
  it('follows weights (70/12/13/5) over the allowed set', () => {
    const all = ['success', 'fail', 'heart', 'misclick'] as const;
    expect(pickOutcome(all, () => 0)).toBe('success');
    expect(pickOutcome(all, () => 0.69)).toBe('success');
    expect(pickOutcome(all, () => 0.71)).toBe('fail');
    expect(pickOutcome(all, () => 0.83)).toBe('heart');
    expect(pickOutcome(all, () => 0.99)).toBe('misclick');
  });
  it('renormalises when outcomes are removed', () => {
    expect(pickOutcome(['success'], () => 0.999)).toBe('success');
    const total = LUCK_WEIGHTS.success + LUCK_WEIGHTS.fail;
    expect(pickOutcome(['success', 'fail'], () => (LUCK_WEIGHTS.success + 1) / total)).toBe('fail');
  });
  it('roughly matches odds over many rolls', () => {
    let s = 12345;
    const rng = () => ((s = (s * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    const n = 20_000;
    let heart = 0;
    for (let i = 0; i < n; i++) if (pickOutcome(['success', 'fail', 'heart', 'misclick'], rng) === 'heart') heart++;
    expect(heart / n).toBeGreaterThan(0.035);
    expect(heart / n).toBeLessThan(0.065);
  });
});

describe('pass (fail)', () => {
  it('flips the turn and clears en passant', () => {
    const pos = createPosition('standard', { fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq e6 0 2' });
    const p = passPosition(pos)!;
    expect(p.turn).toBe('black');
    expect(p.epSquare).toBeUndefined();
    expect(fenOf(p).split(' ').slice(1, 4).join(' ')).toBe('b KQkq -');
  });
  it('is not allowed while in check', () => {
    const pos = createPosition('standard', { fen: '4k3/8/8/8/8/8/4q3/4K3 w - - 0 1' });
    expect(passPosition(pos)).toBeUndefined();
  });
});

describe('heart attack', () => {
  it('removes the piece, drops its castling right and passes the turn', () => {
    const pos = createPosition('standard');
    const p = heartAttackPosition(pos, sq('h1'))!;
    expect(p.board.get(sq('h1'))).toBeUndefined();
    expect(p.turn).toBe('black');
    expect(fenOf(p).split(' ')[2]).toBe('Qkq');
  });
  it('kings are immune', () => {
    expect(heartAttackPosition(createPosition('standard'), sq('e1'))).toBeUndefined();
  });
  it('a pinned piece cannot die (would leave own king in check)', () => {
    // bishop e2 pinned by rook e8 against king e1
    const pos = createPosition('standard', { fen: '4r1k1/8/8/8/8/8/4B3/4K3 w - - 0 1' });
    expect(heartAttackPosition(pos, sq('e2'))).toBeUndefined();
  });
  it('only the side to move', () => {
    expect(heartAttackPosition(createPosition('standard'), sq('e7'))).toBeUndefined();
  });
});

describe('misclick', () => {
  it('picks legal neighbours of the target for the same piece', () => {
    const pos = createPosition('standard');
    const intended = resolveMove(pos, sq('g1'), sq('f3'))!;
    // knight from g1 can go f3 / h3: h3 is 2 files away -> no neighbour
    expect(misclickCandidates(pos, intended)).toEqual([]);
    const pawn = resolveMove(pos, sq('e2'), sq('e4'))!;
    expect(misclickCandidates(pos, pawn).map((m) => m.to)).toEqual([sq('e3')]);
  });
  it('no misclick without candidates', () => {
    const pos = createPosition('standard');
    const m = resolveMove(pos, sq('g1'), sq('f3'))!;
    expect(allowedOutcomes(pos, m)).toEqual(['success', 'fail', 'heart']);
  });
});

describe('planLuck', () => {
  const pos = createPosition('standard');
  const e4 = resolveMove(pos, sq('e2'), sq('e4'))!;
  it('success plays the intended move', () => {
    expect(planLuck(pos, e4, () => 0)).toMatchObject({ outcome: 'success', move: e4 });
  });
  it('misclick plays a neighbour move', () => {
    const p = planLuck(pos, e4, seq(0.99, 0));
    expect(p.outcome).toBe('misclick');
    expect(p.move?.to).toBe(sq('e3'));
  });
  it('fail / heart carry no move', () => {
    expect(planLuck(pos, e4, () => 0.75)).toEqual({ outcome: 'fail', intended: e4 });
    expect(planLuck(pos, e4, () => 0.85)).toEqual({ outcome: 'heart', intended: e4 });
  });
  it('in check with a king move only success/misclick remain', () => {
    const p = createPosition('standard', { fen: '4k3/8/8/8/8/8/4q3/4K3 w - - 0 1' });
    const kxe2 = resolveMove(p, sq('e1'), sq('e2'))!;
    expect(allowedOutcomes(p, kxe2)).not.toContain('fail');
    expect(allowedOutcomes(p, kxe2)).not.toContain('heart');
  });
});
