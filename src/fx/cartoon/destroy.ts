import type { Vector3 } from 'three';
import { ease, lerp } from '../../scene/anim';
import type { PieceView } from '../../scene/pieces';
import type { FxContext } from '../FxSet';
import { flatDir } from './math';
import { bury, doom, SMOKE, SPARKLE } from './shared';

/** Cartoon death for non-primary victims: blasted spinning into the sky, ending in a star twinkle. */
export async function blastOff(p: PieceView, cause: Vector3, ctx: FxContext): Promise<void> {
  doom(ctx, p);
  const start = p.root.position.clone();
  const dir = flatDir(cause, start);
  ctx.sfx.play('whoosh');
  ctx.particles.burst({ at: start.clone().setY(0.15), count: 14, color: SMOKE, speed: 1.6, up: 1, size: 0.08 });
  const spinX = 6 + Math.random() * 4;
  const spinY = 8 + Math.random() * 6;
  await ctx.anim.tween(
    750,
    (t) => {
      const k = ease.outCubic(t);
      p.root.position.set(start.x + dir.x * 3 * k, lerp(start.y, 7, k), start.z + dir.z * 3 * k);
      p.body.rotation.set(spinX * t, spinY * t, 0);
      p.body.scale.set(lerp(0.8, 0.4, t), lerp(1.3, 0.4, t), lerp(0.8, 0.4, t));
    },
    ease.linear,
  );
  ctx.sfx.play('sparkle');
  ctx.particles.burst({ at: p.root.position.clone(), count: 18, color: SPARKLE, speed: 1.6, up: 0, gravity: 0.4, size: 0.1, life: 0.8, glow: true });
  bury(ctx, p);
}
