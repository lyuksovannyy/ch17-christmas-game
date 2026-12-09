import { ease, lerp } from '../../../scene/anim';
import type { P2, Sprite } from '../../sprites';
import type { Fx2DContext } from '../types';
import { flatDir } from './math';
import { bury, doom, SMOKE, SPARKLE } from './shared';

/** Cartoon death for non-primary victims: blasted spinning into the sky, ending in a star twinkle. */
export async function blastOff2d(p: Sprite, cause: P2, ctx: Fx2DContext): Promise<void> {
  doom(ctx, p);
  const start = p.pos;
  const dir = flatDir(cause, start);
  p.lifted = true;
  ctx.sfx.play('whoosh');
  ctx.particles.burst({ at: { ...start, z: 0.15 }, count: 14, color: SMOKE, speed: 1.6, up: 1, size: 0.08 });
  await ctx.anim.tween(
    750,
    (t) => {
      const k = ease.outCubic(t);
      p.setPos({ x: start.x + dir.x * 3 * k, y: start.y + dir.y * 3 * k }, lerp(0, 5, k));
      p.rot = (6 + t * 8) * t;
      p.sx = lerp(0.8, 0.4, t);
      p.sy = lerp(1.3, 0.4, t);
    },
    ease.linear,
  );
  ctx.sfx.play('sparkle');
  ctx.particles.burst({ at: { ...p.pos, z: p.z }, count: 18, color: SPARKLE, speed: 1.6, up: 0, gravity: 0.4, size: 0.1, life: 0.8, glow: true });
  bury(ctx, p);
}
