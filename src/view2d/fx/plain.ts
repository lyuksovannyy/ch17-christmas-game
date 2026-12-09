import { arc, ease, lerp } from '../../scene/anim';
import { dist2, type P2, type Sprite } from '../sprites';
import type { Fx2D, Fx2DContext } from './types';

/** Shared 2D helpers usable by every set. */

/** Lift-and-slide between two points. */
export function slide2d(p: Sprite, from: P2, to: P2, ctx: Fx2DContext, ms = 420, hop = 0.3): Promise<void> {
  const d = dist2(from, to);
  p.lifted = true;
  return ctx.anim
    .tween(ms * (0.7 + Math.min(1, d / 6) * 0.6), (t) => p.setPos({ x: lerp(from.x, to.x, t), y: lerp(from.y, to.y, t) }, arc(t, hop)), ease.inOutCubic)
    .then(() => {
      p.lifted = false;
    });
}

/** Shrink, spin and fade into the board. Discards the sprite. */
export async function sinkAway2d(p: Sprite, ctx: Fx2DContext, ms = 380): Promise<void> {
  ctx.pieces.release(p);
  await ctx.anim.tween(
    ms,
    (t) => {
      p.sx = p.sy = 1 - t * 0.8;
      p.rot = t * 2;
      p.alpha = 1 - t;
    },
    ease.inQuad,
  );
  ctx.pieces.discard(p);
}

/** Quick slide back to `home` (rejected drag drops, failed moves). */
export async function returnHome2d(p: Sprite, home: P2, ctx: Fx2DContext, ms = 220): Promise<void> {
  const start = p.pos;
  const z0 = p.z;
  await ctx.anim.tween(ms, (t) => p.setPos({ x: lerp(start.x, home.x, t), y: lerp(start.y, home.y, t) }, lerp(z0, 0, t) + arc(t, 0.12)), ease.outCubic);
  p.setPos(home, 0);
  p.lifted = false;
}

export const plain2d: Fx2D = {
  id: 'none',
  async play(m, ctx) {
    const moving = [slide2d(m.mover, m.from, m.to, ctx)];
    if (m.rook) moving.push(slide2d(m.rook.piece, m.rook.piece.pos, m.rook.to, ctx, 420, 0.5));
    if (m.victim) {
      const v = m.victim;
      moving.push(ctx.anim.wait(260).then(() => sinkAway2d(v, ctx, 220)));
    }
    ctx.sfx.play(m.rook ? 'castle' : 'move');
    await Promise.all(moving);
    if (m.victim) ctx.sfx.play('capture');
  },
  async destroy(p, _cause, ctx) {
    ctx.particles.burst({ at: { ...p.pos, z: 0.3 }, count: 18, color: ['#ffffff', '#dde8ff'], speed: 1.5, up: 2, glow: true, shape: 'star', size: 0.05 });
    await sinkAway2d(p, ctx, 300);
  },
  reset() {},
};
