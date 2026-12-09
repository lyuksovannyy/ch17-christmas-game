import { opposite, squareFile, squareRank } from 'chessops/util';
import { setupPosition } from 'chessops/variant';
import { playAndDescribe, resolveMove, type NormalMove, type Position, type Square } from './rules';

/** DnD mode: every move rolls for one of these. */
export type LuckOutcome = 'success' | 'fail' | 'heart' | 'misclick';

export const LUCK_OUTCOMES: readonly LuckOutcome[] = ['success', 'fail', 'heart', 'misclick'];

/** Real odds. The wheel always draws the four slices the same size. */
export const LUCK_WEIGHTS: Readonly<Record<LuckOutcome, number>> = { success: 70, fail: 12, misclick: 13, heart: 5 };

export const LUCK_META: Record<LuckOutcome, { label: string; icon: string; color: string }> = {
  success: { label: 'Success', icon: '✅', color: '#2f9e44' },
  fail: { label: 'Fail', icon: '❌', color: '#c92a2a' },
  heart: { label: 'Heart attack', icon: '💔', color: '#862e9c' },
  misclick: { label: 'Misclick', icon: '🎯', color: '#e67700' },
};

export type Rng = () => number;

export interface LuckPlan {
  outcome: LuckOutcome;
  /** the move the player asked for */
  intended: NormalMove;
  /** the move actually played (success / misclick) */
  move?: NormalMove;
}

/** Final square of a move (king square for castling). */
const landing = (pos: Position, m: NormalMove): Square => playAndDescribe(pos.clone(), m).to;

const chebyshev = (a: Square, b: Square) => Math.max(Math.abs(squareFile(a) - squareFile(b)), Math.abs(squareRank(a) - squareRank(b)));

/** Other legal moves of the same piece landing next to the intended target. */
export function misclickCandidates(pos: Position, intended: NormalMove): NormalMove[] {
  const target = landing(pos, intended);
  const out: NormalMove[] = [];
  for (const d of pos.dests(intended.from)) {
    const m = resolveMove(pos, intended.from, d, intended.promotion);
    if (!m || (m.to === intended.to && m.promotion === intended.promotion)) continue;
    const land = landing(pos, m);
    if (land !== target && chebyshev(land, target) === 1 && !out.some((o) => o.to === m.to)) out.push(m);
  }
  return out;
}

/** Position after the side to move "loses" its turn. Undefined if that would be illegal (e.g. in check). */
export function passPosition(pos: Position): Position | undefined {
  if (pos.isCheck()) return undefined;
  const s = pos.toSetup();
  s.turn = opposite(pos.turn);
  s.epSquare = undefined;
  s.halfmoves += 1;
  if (pos.turn === 'black') s.fullmoves += 1;
  const r = setupPosition(pos.rules, s);
  return r.isOk ? r.value : undefined;
}

/** Position after the piece on `square` dies and the turn passes. Kings are immune. */
export function heartAttackPosition(pos: Position, square: Square): Position | undefined {
  const piece = pos.board.get(square);
  if (!piece || piece.role === 'king' || piece.color !== pos.turn) return undefined;
  const s = pos.toSetup();
  s.board.take(square);
  s.castlingRights = s.castlingRights.without(square);
  s.turn = opposite(pos.turn);
  s.epSquare = undefined;
  s.halfmoves = 0;
  if (pos.turn === 'black') s.fullmoves += 1;
  const r = setupPosition(pos.rules, s);
  // illegal if it leaves the mover's own king attacked (pinned piece) — validation rejects that
  return r.isOk ? r.value : undefined;
}

export function allowedOutcomes(pos: Position, intended: NormalMove): LuckOutcome[] {
  const out: LuckOutcome[] = ['success'];
  if (passPosition(pos)) out.push('fail');
  if (heartAttackPosition(pos, intended.from)) out.push('heart');
  if (misclickCandidates(pos, intended).length) out.push('misclick');
  return out;
}

/** Weighted pick among allowed outcomes (weights renormalised). */
export function pickOutcome(allowed: readonly LuckOutcome[], rng: Rng): LuckOutcome {
  const total = allowed.reduce((a, o) => a + LUCK_WEIGHTS[o], 0);
  let x = rng() * total;
  for (const o of allowed) {
    x -= LUCK_WEIGHTS[o];
    if (x < 0) return o;
  }
  return allowed[allowed.length - 1];
}

/** Decide what happens to `intended`. Pure given `rng`. */
export function planLuck(pos: Position, intended: NormalMove, rng: Rng = Math.random): LuckPlan {
  const outcome = pickOutcome(allowedOutcomes(pos, intended), rng);
  if (outcome === 'success') return { outcome, intended, move: intended };
  if (outcome === 'misclick') {
    const c = misclickCandidates(pos, intended);
    return { outcome, intended, move: c[Math.floor(rng() * c.length) % c.length] };
  }
  return { outcome, intended };
}
