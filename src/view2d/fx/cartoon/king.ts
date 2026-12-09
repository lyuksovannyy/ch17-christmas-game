import { arc, ease, lerp } from '../../../scene/anim';
import { dist2, type P2, type Sprite } from '../../sprites';
import type { Fx2DContext } from '../types';
import { flatDir, lerpP } from './math';
import { snowballOverlay, snowmanOverlay } from './props';
import { addOverlay, bury, doom, SNOW, waddle, type RoleFx } from './shared';

/** Slow royal rocking walk. */
function stroll(p: Sprite, ctx: Fx2DContext, from: P2, to: P2, steps: number): Promise<void> {
  return waddle(p, ctx, from, to, { steps, stepMs: 220, h: 0.06, tilt: 0.18, squash: 0.93 });
}

/** Snowball lobbed from the king onto the victim; resolves on impact. */
async function throwSnowball(p: Sprite, ctx: Fx2DContext, dir: P2, target: P2): Promise<void> {
  const hand = { x: p.x + dir.x * 0.3, y: p.y + dir.y * 0.3 };
  const ball = { pos: hand, z: 0.4, scale: 0 };
  const remove = addOverlay(ctx, snowballOverlay(ball));
  // wind-up: lean back, then fling forward
  await ctx.anim.tween(150, (t) => (p.rot = -0.3 * t), ease.outQuad);
  ctx.sfx.play('whoosh');
  const fling = ctx.anim.tween(260, (t) => (p.rot = lerp(-0.3, 0, t) + 0.25 * Math.sin(Math.PI * t)), ease.outQuad);
  ball.scale = 1;
  await ctx.anim.tween(
    300,
    (t) => {
      ball.pos = lerpP(hand, target, t);
      ball.z = lerp(0.4, 0.15, t) + arc(t, 0.6);
    },
    ease.linear,
  );
  await fling;
  p.rot = 0;
  remove();
  ctx.sfx.play('poof');
  ctx.view.shake(0.05);
  ctx.particles.burst({ at: { ...target, z: 0.15 }, count: 30, color: SNOW, speed: 2.4, up: 1.5, size: 0.06 });
}

/** Snowman swallows the victim, then melts away. */
async function snowBury(v: Sprite, ctx: Fx2DContext): Promise<void> {
  const man = { pos: v.pos, scale: 0, alpha: 1, squish: 0 };
  const remove = addOverlay(ctx, snowmanOverlay(man));
  await ctx.anim.tween(
    220,
    (t) => {
      man.scale = Math.max(0.001, t);
      if (t > 0.5) v.alpha = 0;
    },
    ease.outBack,
  );
  v.alpha = 0;
  ctx.sfx.play('jingle', 0.5);
  await ctx.anim.wait(120);
  await ctx.anim.tween(
    450,
    (t) => {
      man.squish = t;
      man.alpha = 1 - t * t;
    },
    ease.inQuad,
  );
  remove();
  bury(ctx, v);
}

/** King: slow royal waddle; kill = snowball throw, victim buried in a snowman that melts. */
export const kingFx: RoleFx = {
  move(p, from, to, ctx) {
    ctx.sfx.play('jingle', 0.6);
    return stroll(p, ctx, from, to, dist2(from, to) > 1.5 ? 4 : 3);
  },

  async kill(m, victim, ctx) {
    doom(ctx, victim);
    const v = victim.pos;
    const dir = flatDir(m.from, v);
    await throwSnowball(m.mover, ctx, dir, v);
    await Promise.all([snowBury(victim, ctx), stroll(m.mover, ctx, m.from, m.to, 2)]);
  },
};
