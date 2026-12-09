import { Vector3 } from 'three';
import { ease } from '../../scene/anim';
import type { PieceView } from '../../scene/pieces';
import type { FxContext } from '../FxSet';
import { settle, springBack, squashTo, waddle } from './shared';

/** Illegal drop: plop down where released, look around confused, then scurry home. */
export async function cartoonReject(p: PieceView, at: Vector3, home: Vector3, ctx: FxContext): Promise<void> {
  const start = p.root.position.clone();
  const land = new Vector3(at.x, 0, at.z);
  await ctx.anim.tween(140, (t) => p.root.position.lerpVectors(start, land, t), ease.inQuad);
  ctx.sfx.play('boing');
  await squashTo(p, ctx, 0.6, 70);
  await springBack(p, ctx, 220);
  // "huh?" head shake
  await ctx.anim.tween(280, (t) => (p.body.rotation.y = Math.sin(t * Math.PI * 4) * 0.5 * (1 - t)), ease.linear);
  p.body.rotation.y = 0;
  const dist = land.distanceTo(home);
  if (dist > 0.05) {
    ctx.sfx.play('whoosh', 0.6);
    await waddle(p, ctx, land, home, { steps: Math.max(2, Math.ceil(dist * 1.4)), stepMs: 75, h: 0.18, tilt: 0.25, squash: 0.85 });
  }
  settle(p, home);
}
