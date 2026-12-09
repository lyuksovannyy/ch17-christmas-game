import { makeSan } from 'chessops/san';
import { opposite } from 'chessops/util';
import type { MoveRecord } from '../core/game';
import { createPosition, parseEngineMove, PIECE_VALUE, positionResult, type Position, type Variant } from '../core/rules';
import type { Engine } from '../engine/engine';
import { classify, moveAccuracy, moverWin, MATE_CP, whiteCp, type PlyAnalysis } from './analyse';

interface PosEval {
  cp: number;
  best?: string;
}

function terminalEval(pos: Position): PosEval | undefined {
  const r = positionResult(pos);
  if (!r) return undefined;
  return { cp: r.winner === 'white' ? MATE_CP : r.winner === 'black' ? -MATE_CP : 0 };
}

/** Piece moved onto a square where it can be won by the opponent. */
function isSacrifice(after: Position, rec: MoveRecord): boolean {
  const piece = after.board.get(rec.to);
  if (!piece || PIECE_VALUE[piece.role] < 3 || rec.captured.some((c) => PIECE_VALUE[c.role] >= PIECE_VALUE[piece.role])) return false;
  const occ = after.board.occupied;
  const attackers = after.kingAttackers(rec.to, opposite(piece.color), occ);
  if (attackers.isEmpty()) return false;
  const defenders = after.kingAttackers(rec.to, piece.color, occ);
  let minAttacker = Infinity;
  for (const s of attackers) minAttacker = Math.min(minAttacker, PIECE_VALUE[after.board.get(s)!.role] || 100);
  return defenders.isEmpty() || minAttacker < PIECE_VALUE[piece.role];
}

export interface RunOpts {
  variant: Variant;
  startFen: string;
  records: MoveRecord[];
  depth: number;
  onProgress?: (done: number, total: number) => void;
  signal?: AbortSignal;
}

export async function runAnalysis(engine: Engine, o: RunOpts): Promise<PlyAnalysis[]> {
  const fens = [o.startFen, ...o.records.map((r) => r.fenAfter)];
  const evals: PosEval[] = [];
  for (let i = 0; i < fens.length; i++) {
    if (o.signal?.aborted) throw new DOMException('aborted', 'AbortError');
    const pos = createPosition(o.variant, { fen: fens[i] });
    const term = terminalEval(pos);
    if (term) evals.push(term);
    else {
      const r = await engine.analyse(fens[i], { depth: o.depth });
      const top = r.lines[0];
      evals.push({ cp: top ? whiteCp(top.score, pos.turn) : 0, best: r.best ?? undefined });
    }
    o.onProgress?.(i + 1, fens.length);
  }
  return o.records.map((rec, i) => {
    const before = createPosition(o.variant, { fen: rec.fenBefore });
    const after = createPosition(o.variant, { fen: rec.fenAfter });
    const winBefore = moverWin(evals[i].cp, rec.color);
    const winAfter = moverWin(evals[i + 1].cp, rec.color);
    let legal = 0;
    for (const [, d] of before.allDests()) legal += d.size();
    const best = evals[i].best;
    const bestMove = best ? parseEngineMove(before, best) : undefined;
    return {
      ply: i,
      mover: rec.color,
      san: rec.san,
      cpAfter: evals[i + 1].cp,
      winBefore,
      winAfter,
      accuracy: moveAccuracy(winBefore - winAfter),
      classification:
        rec.luck && rec.luck !== 'success'
          ? 'luck'
          : classify({
              winBefore,
              winAfter,
              played: rec.engineUci,
              best,
              legalMoves: legal,
              sacrifice: isSacrifice(after, rec),
            }),
      best,
      bestSan: bestMove ? makeSan(before, bestMove) : undefined,
    };
  });
}
