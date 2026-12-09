import type { Role } from 'chessops/types';
import type { Fx2D } from '../types';
import { bishopFx } from './bishop';
import { blastOff2d } from './destroy';
import { kingFx } from './king';
import { knightFx } from './knight';
import { pawnFx } from './pawn';
import { queenFx } from './queen';
import { cartoonReject2d } from './reject';
import { rookFx } from './rook';
import { resetAll2d, type RoleFx } from './shared';

/** Role → animation pair. `Record<Role, …>` keeps it exhaustive at compile time. */
export const roleFx: Record<Role, RoleFx> = {
  pawn: pawnFx,
  knight: knightFx,
  bishop: bishopFx,
  rook: rookFx,
  queen: queenFx,
  king: kingFx,
};

/** Goofy squash-and-stretch Christmas set, 2D twin of `fx/cartoon`. No blood, ever. */
export const cartoon2d: Fx2D = {
  id: 'cartoon',

  async play(m, ctx) {
    const fx = roleFx[m.mover.role];
    const jobs = [m.victim ? fx.kill(m, m.victim, ctx) : fx.move(m.mover, m.from, m.to, ctx)];
    if (m.rook) {
      const { piece, to } = m.rook;
      const start = piece.pos;
      jobs.push(ctx.anim.wait(150).then(() => rookFx.move(piece, start, to, ctx)));
    }
    await Promise.all(jobs);
  },

  destroy: blastOff2d,

  reject: cartoonReject2d,

  reset: resetAll2d,
};
