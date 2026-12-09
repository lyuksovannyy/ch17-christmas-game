import type { Board } from 'chessops/board';
import type { MoveDescription } from '../core/rules';
import type { FxContext, FxSet, MoveAnim } from '../fx/FxSet';
import { squareToWorld } from './coords';
import type { PieceView } from './pieces';

/**
 * Drive one move through an FxSet, then reconcile board state.
 * `finalBoard` is the board after the move (SSOT safety net).
 */
export async function animateMove(desc: MoveDescription, fx: FxSet, ctx: FxContext, finalBoard: Board): Promise<void> {
  const { pieces } = ctx;
  const mover = pieces.at(desc.from);
  if (!mover) {
    pieces.syncTo(finalBoard);
    return;
  }
  const primaryInfo = desc.captured.find((c) => c.square === desc.to) ?? (desc.captured.length === 1 ? desc.captured[0] : undefined);
  const victim = primaryInfo ? pieces.at(primaryInfo.square) : undefined;
  const others: PieceView[] = desc.captured
    .filter((c) => c !== primaryInfo)
    .map((c) => pieces.at(c.square))
    .filter((v): v is PieceView => !!v && v !== mover);
  const rookView = desc.castle ? pieces.at(desc.castle.rookFrom) : undefined;
  const m: MoveAnim = {
    desc,
    mover,
    from: squareToWorld(desc.from),
    to: squareToWorld(desc.to),
    victim: victim && victim !== mover ? victim : undefined,
    rook: rookView && desc.castle ? { piece: rookView, to: squareToWorld(desc.castle.rookTo) } : undefined,
  };

  await fx.play(m, ctx);
  const blast = m.to.clone();
  const deaths = others.map((v) => fx.destroy(v, blast, ctx));
  if (desc.moverDestroyed) deaths.push(fx.destroy(mover, blast, ctx));
  else pieces.place(mover, desc.to);
  if (m.rook && desc.castle) pieces.place(m.rook.piece, desc.castle.rookTo);
  await Promise.all(deaths);

  if (desc.promotion && !desc.moverDestroyed) {
    const promoted = pieces.at(desc.to);
    if (promoted) {
      pieces.setRole(promoted, desc.promotion);
      ctx.particles.burst({ at: m.to.clone().setY(1), count: 40, color: [0xffd54a, 0xffffff, 0xff4060], glow: true, speed: 3, gravity: 3 });
      ctx.sfx.play('sparkle');
    }
  }
  pieces.syncTo(finalBoard);
}
