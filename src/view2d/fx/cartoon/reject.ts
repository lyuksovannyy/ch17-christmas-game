import { ease } from '../../../scene/anim';
import { dist2, type P2, type Sprite } from '../../sprites';
import type { Fx2DContext } from '../types';
import { lerpP } from './math';
import { googlyEyesDeco } from './props';
import { springBack, squashTo, waddle } from './shared';

/** Illegal drop: plops down where released, confused head-shake, then scurries home. */
export async function cartoonReject2d(p: Sprite, at: P2, home: P2, ctx: Fx2DContext): Promise<void> {
  const start = p.pos;
  p.lifted = true;
  await ctx.anim.tween(140, (t) => p.setPos(lerpP(start, at, t), 0), ease.inQuad);
  p.lifted = false;
  ctx.sfx.play('boing');
  await squashTo(p, ctx, 0.6, 70);
  await springBack(p, ctx, 220);

  // "huh?" look around
  const eyes = { amount: 1 };
  const eyesD = googlyEyesDeco(eyes);
  p.deco.push(eyesD);
  await ctx.anim.tween(280, (t) => (p.rot = Math.sin(t * Math.PI * 4) * 0.5 * (1 - t)), ease.linear);
  p.rot = 0;

  const dist = dist2(at, home);
  if (dist > 0.05) {
    ctx.sfx.play('whoosh', 0.6);
    await waddle(p, ctx, at, home, { steps: Math.max(2, Math.ceil(dist * 1.4)), stepMs: 75, h: 0.18, tilt: 0.25, squash: 0.85 });
  }
  p.deco = p.deco.filter((d) => d !== eyesD);
  p.setPos(home, 0);
}
