import { Vector3 } from 'three';
import type { Board } from 'chessops/board';
import type { MoveDescription } from '../core/rules';
import type { FxContext, FxSet, MoveAnim } from '../fx/FxSet';
import { returnHome } from '../fx/plain';
import type { MoveRecord } from '../core/game';
import { arc, ease } from './anim';
import { squareToWorld } from './coords';
import type { PieceView } from './pieces';

/**
 * Drive one move through an FxSet, then reconcile board state.
 * `finalBoard` is the board after the move (SSOT safety net).
 */
export async function animateMove(
  desc: MoveDescription,
  fx: FxSet,
  ctx: FxContext,
  finalBoard: Board,
  /** where a dragged piece was released (animation starts there instead of the from-square) */
  dropAt?: Vector3,
): Promise<void> {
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
    from: dropAt ? new Vector3(dropAt.x, 0, dropAt.z) : squareToWorld(desc.from),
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

/** Any game record: real move, failed move (pass) or heart attack. */
export function animateRecord(
  rec: MoveRecord,
  fx: FxSet,
  ctx: FxContext,
  finalBoard: Board,
  dropAt?: Vector3,
): Promise<void> {
  if (rec.kind === 'pass') return animateFail(rec, fx, ctx, finalBoard, dropAt);
  if (rec.kind === 'heart') return animateHeart(rec, fx, ctx, finalBoard, dropAt);
  return animateMove(rec, fx, ctx, finalBoard, dropAt);
}

/** The piece sets off, trips, and goes back home. */
async function animateFail(rec: MoveRecord, fx: FxSet, ctx: FxContext, finalBoard: Board, dropAt?: Vector3): Promise<void> {
  const piece = ctx.pieces.at(rec.from);
  if (!piece) return ctx.pieces.syncTo(finalBoard);
  const home = squareToWorld(rec.from);
  const target = squareToWorld(rec.intended?.to ?? rec.from);
  let at = dropAt ? new Vector3(dropAt.x, 0, dropAt.z) : home.clone().lerp(target, 0.4);
  if (at.distanceTo(home) < 0.2) at = home.clone().add(new Vector3(0, 0, 0.35));
  if (!dropAt) {
    const start = piece.root.position.clone();
    await ctx.anim.tween(320, (t) => piece.root.position.set(start.x + (at.x - start.x) * t, arc(t, 0.25), start.z + (at.z - start.z) * t), ease.inOutCubic);
  }
  ctx.sfx.play('bonk');
  ctx.stage.shake(0.05);
  if (fx.reject) await fx.reject(piece, at, home, ctx);
  else await returnHome(piece, home, ctx, 260);
  ctx.pieces.syncTo(finalBoard);
}

/** Clutches its chest, then drops dead (gore: explodes). */
async function animateHeart(rec: MoveRecord, fx: FxSet, ctx: FxContext, finalBoard: Board, dropAt?: Vector3): Promise<void> {
  const piece = ctx.pieces.at(rec.from);
  if (!piece) return ctx.pieces.syncTo(finalBoard);
  if (dropAt) {
    const start = piece.root.position.clone();
    await ctx.anim.tween(140, (t) => piece.root.position.set(start.x, start.y * (1 - t), start.z), ease.inQuad);
  }
  const mat = piece.material;
  const baseEmissive = mat.emissive.getHex();
  // heartbeat: two thumps with red flashes, then a frantic shake
  for (let beat = 0; beat < 2; beat++) {
    ctx.sfx.play('tick');
    await ctx.anim.tween(220, (t) => {
      const k = Math.sin(t * Math.PI);
      piece.body.scale.set(1 + 0.12 * k, 1 - 0.08 * k, 1 + 0.12 * k);
      mat.emissive.setRGB(0.6 * k, 0, 0);
    }, ease.linear);
  }
  await ctx.anim.tween(380, (t) => {
    piece.body.rotation.z = Math.sin(t * 40) * 0.12 * (1 - t * 0.5);
    mat.emissive.setRGB(0.5, 0, 0);
  }, ease.linear);
  piece.body.rotation.z = 0;
  piece.body.scale.set(1, 1, 1);
  mat.emissive.setHex(baseEmissive);
  const cause = piece.root.position.clone().setY(-0.6);
  if (fx.id === 'gore') {
    ctx.sfx.play('explosion');
    ctx.stage.shake(0.35);
  } else {
    // keel over sideways
    ctx.sfx.play(fx.id === 'cartoon' ? 'boing' : 'capture');
    await ctx.anim.tween(320, (t) => (piece.body.rotation.z = (-Math.PI / 2) * t), ease.outBounce);
    await ctx.anim.wait(250);
  }
  await fx.destroy(piece, cause, ctx);
  ctx.pieces.syncTo(finalBoard);
}
