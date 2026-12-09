import type { Vector3 } from 'three';
import { arc, ease, lerp } from '../scene/anim';
import type { PieceView } from '../scene/pieces';
import type { FxContext, FxSet } from './FxSet';

/** Shared helpers usable by every set. */

/** Lift-and-slide a piece between two points. */
export function slide(p: PieceView, from: Vector3, to: Vector3, ctx: FxContext, ms = 420, hop = 0.35): Promise<void> {
  const dist = from.distanceTo(to);
  return ctx.anim.tween(
    ms * (0.7 + Math.min(1, dist / 6) * 0.6),
    (t) => {
      p.root.position.set(lerp(from.x, to.x, t), arc(t, hop), lerp(from.z, to.z, t));
    },
    ease.inOutCubic,
  );
}

/** Sink into the board and fade. Discards the piece. */
export async function sinkAway(p: PieceView, ctx: FxContext, ms = 380): Promise<void> {
  ctx.pieces.release(p);
  p.material.transparent = true;
  await ctx.anim.tween(
    ms,
    (t) => {
      p.root.position.y = -t * 1.2;
      p.material.opacity = 1 - t;
      p.body.rotation.y = t * 2;
    },
    ease.inQuad,
  );
  ctx.pieces.discard(p);
}

/** Quick slide back to `home` (used for rejected drag drops). */
export async function returnHome(p: PieceView, home: Vector3, ctx: FxContext, ms = 220): Promise<void> {
  const start = p.root.position.clone();
  await ctx.anim.tween(
    ms,
    (t) => {
      p.root.position.set(lerp(start.x, home.x, t), lerp(start.y, 0, t) + arc(t, 0.15), lerp(start.z, home.z, t));
    },
    ease.outCubic,
  );
  p.root.position.set(home.x, 0, home.z);
}

export const plainFx: FxSet = {
  id: 'none',
  async play(m, ctx) {
    const moving = [slide(m.mover, m.from, m.to, ctx)];
    if (m.rook) moving.push(slide(m.rook.piece, m.rook.piece.root.position.clone(), m.rook.to, ctx, 420, 0.6));
    if (m.victim) {
      const v = m.victim;
      moving.push(ctx.anim.wait(260).then(() => sinkAway(v, ctx, 220)));
    }
    ctx.sfx.play(m.rook ? 'castle' : 'move');
    await Promise.all(moving);
    if (m.victim) ctx.sfx.play('capture');
  },
  async destroy(p, _cause, ctx) {
    ctx.particles.burst({ at: p.root.position.clone().setY(0.5), count: 18, color: [0xffffff, 0xdde8ff], speed: 2, glow: true });
    await sinkAway(p, ctx, 300);
  },
  reset() {},
};

