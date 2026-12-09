import type { Board } from 'chessops/board';
import type { MoveRecord } from '../core/game';
import type { MoveDescription } from '../core/rules';
import { arc, ease, lerp } from '../scene/anim';
import { returnHome2d } from './fx/plain';
import type { Fx2D, Fx2DContext, Move2D } from './fx/types';
import { dist2, squareCenter, type P2, type Sprite } from './sprites';

/** 2D twin of scene/moveAnimator: drive one record through an Fx2D, then reconcile with `finalBoard`. */

export async function animateMove2d(desc: MoveDescription, fx: Fx2D, ctx: Fx2DContext, finalBoard: Board, fromDrag = false): Promise<void> {
  const { pieces } = ctx;
  const mover = pieces.at(desc.from);
  if (!mover) return pieces.syncTo(finalBoard);
  const primaryInfo = desc.captured.find((c) => c.square === desc.to) ?? (desc.captured.length === 1 ? desc.captured[0] : undefined);
  const victim = primaryInfo ? pieces.at(primaryInfo.square) : undefined;
  const others = desc.captured
    .filter((c) => c !== primaryInfo)
    .map((c) => pieces.at(c.square))
    .filter((v): v is Sprite => !!v && v !== mover);
  const rook = desc.castle ? pieces.at(desc.castle.rookFrom) : undefined;
  const m: Move2D = {
    desc,
    mover,
    from: fromDrag ? mover.pos : squareCenter(desc.from),
    to: squareCenter(desc.to),
    victim: victim && victim !== mover ? victim : undefined,
    rook: rook && desc.castle ? { piece: rook, to: squareCenter(desc.castle.rookTo) } : undefined,
  };

  await fx.play(m, ctx);
  const deaths = others.map((v) => fx.destroy(v, m.to, ctx));
  if (desc.moverDestroyed) deaths.push(fx.destroy(mover, m.to, ctx));
  else pieces.place(mover, desc.to);
  if (m.rook && desc.castle) pieces.place(m.rook.piece, desc.castle.rookTo);
  await Promise.all(deaths);

  if (desc.promotion && !desc.moverDestroyed) {
    const promoted = pieces.at(desc.to);
    if (promoted) {
      pieces.setRole(promoted, desc.promotion);
      ctx.particles.burst({ at: { ...m.to, z: 0.4 }, count: 40, color: ['#ffd54a', '#ffffff', '#ff4060'], glow: true, speed: 2.5, up: 2.5, gravity: 4, shape: 'star' });
      ctx.sfx.play('sparkle');
    }
  }
  pieces.syncTo(finalBoard);
}

export function animateRecord2d(rec: MoveRecord, fx: Fx2D, ctx: Fx2DContext, finalBoard: Board, fromDrag = false): Promise<void> {
  if (rec.kind === 'pass') return animateFail2d(rec, fx, ctx, finalBoard, fromDrag);
  if (rec.kind === 'heart') return animateHeart2d(rec, fx, ctx, finalBoard, fromDrag);
  return animateMove2d(rec, fx, ctx, finalBoard, fromDrag);
}

/** The piece sets off, trips, and goes back home. */
async function animateFail2d(rec: MoveRecord, fx: Fx2D, ctx: Fx2DContext, finalBoard: Board, fromDrag: boolean): Promise<void> {
  const piece = ctx.pieces.at(rec.from);
  if (!piece) return ctx.pieces.syncTo(finalBoard);
  const home = squareCenter(rec.from);
  const target = squareCenter(rec.intended?.to ?? rec.from);
  let at: P2 = fromDrag ? piece.pos : { x: lerp(home.x, target.x, 0.4), y: lerp(home.y, target.y, 0.4) };
  if (dist2(at, home) < 0.2) at = { x: home.x, y: home.y + 0.35 };
  if (!fromDrag) {
    const start = piece.pos;
    piece.lifted = true;
    await ctx.anim.tween(320, (t) => piece.setPos({ x: lerp(start.x, at.x, t), y: lerp(start.y, at.y, t) }, arc(t, 0.2)), ease.inOutCubic);
  }
  piece.setPos(at, 0);
  ctx.sfx.play('bonk');
  ctx.view.shake(0.05);
  ctx.particles.burst({ at: { ...at, z: 0.05 }, count: 10, color: ['#ffffff', '#e8f0ff'], speed: 1, up: 1, size: 0.04 });
  if (fx.reject) await fx.reject(piece, at, home, ctx);
  else await returnHome2d(piece, home, ctx, 260);
  ctx.pieces.syncTo(finalBoard);
}

/** Clutches its chest, then drops dead (gore: explodes). */
async function animateHeart2d(rec: MoveRecord, fx: Fx2D, ctx: Fx2DContext, finalBoard: Board, fromDrag: boolean): Promise<void> {
  const piece = ctx.pieces.at(rec.from);
  if (!piece) return ctx.pieces.syncTo(finalBoard);
  if (fromDrag) {
    const z0 = piece.z;
    await ctx.anim.tween(140, (t) => (piece.z = z0 * (1 - t)), ease.inQuad);
  }
  // heartbeat: two thumps with red flashes, then a frantic shake
  for (let beat = 0; beat < 2; beat++) {
    ctx.sfx.play('tick');
    await ctx.anim.tween(
      220,
      (t) => {
        const k = Math.sin(t * Math.PI);
        piece.sx = 1 + 0.14 * k;
        piece.sy = 1 - 0.08 * k;
        piece.tint = { color: '#ff0020', amount: 0.55 * k };
      },
      ease.linear,
    );
  }
  await ctx.anim.tween(380, (t) => {
    piece.rot = Math.sin(t * 40) * 0.14 * (1 - t * 0.5);
    piece.tint = { color: '#ff0020', amount: 0.5 };
  }, ease.linear);
  piece.rot = 0;
  piece.sx = piece.sy = 1;
  piece.tint = undefined;
  if (fx.id === 'gore') {
    ctx.sfx.play('explosion');
    ctx.view.shake(0.35);
    ctx.view.flash('rgba(255,0,0,0.35)', 260);
  } else {
    // keel over sideways
    ctx.sfx.play(fx.id === 'cartoon' ? 'boing' : 'capture');
    await ctx.anim.tween(320, (t) => (piece.rot = (-Math.PI / 2) * t), ease.outBounce);
    await ctx.anim.wait(250);
  }
  await fx.destroy(piece, { x: piece.x, y: piece.y - 0.01 }, ctx);
  ctx.pieces.syncTo(finalBoard);
}
