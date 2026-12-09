import type { Role } from 'chessops/types';
import type { FxSet } from '../FxSet';
import { bishopFx } from './bishop';
import { blastOff } from './destroy';
import { kingFx } from './king';
import { knightFx } from './knight';
import { pawnFx } from './pawn';
import { queenFx } from './queen';
import { cartoonReject } from './reject';
import { rookFx } from './rook';
import { resetAll, settle, type RoleFx } from './shared';

/** Role → animation pair. `Record<Role, …>` keeps it exhaustive at compile time. */
export const roleFx: Record<Role, RoleFx> = {
  pawn: pawnFx,
  knight: knightFx,
  bishop: bishopFx,
  rook: rookFx,
  queen: queenFx,
  king: kingFx,
};

/** Goofy squash-and-stretch Christmas set. No blood, ever. */
export const cartoonFx: FxSet = {
  id: 'cartoon',

  async play(m, ctx) {
    const fx = roleFx[m.mover.role];
    const jobs = [m.victim ? fx.kill(m, m.victim, ctx) : fx.move(m.mover, m.from, m.to, ctx)];
    if (m.rook) {
      const { piece, to } = m.rook;
      const start = piece.root.position.clone();
      jobs.push(ctx.anim.wait(150).then(() => rookFx.move(piece, start, to, ctx)));
    }
    await Promise.all(jobs);
    settle(m.mover, m.to);
    if (m.rook) settle(m.rook.piece, m.rook.to);
  },

  destroy: blastOff,

  reject: cartoonReject,

  reset: resetAll,
};
