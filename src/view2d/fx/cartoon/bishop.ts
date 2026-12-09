import { ease, lerp } from '../../../scene/anim';
import { dist2, type P2, type Sprite } from '../../sprites';
import type { Fx2DContext } from '../types';
import { flatDir, lerpP, travelMs } from './math';
import { caneOverlay, dizzyStarsDeco } from './props';
import { addOverlay, bury, doom, SNOW, springBack, squashTo, withTrail, type RoleFx } from './shared';

/** Ice-skate glide with a snow spray trail. */
async function glide(p: Sprite, ctx: Fx2DContext, from: P2, to: P2, base = 650, brake = true): Promise<void> {
  const dist = dist2(from, to);
  ctx.sfx.play('whoosh');
  const spray = (): void =>
    ctx.particles.burst({ at: { ...p.pos, z: 0.04 }, count: 3, color: SNOW, speed: 1.1, up: 1.1, size: 0.04, life: 0.5, spread: 0.25 });
  await withTrail(
    ctx,
    45,
    spray,
    ctx.anim.tween(
      travelMs(base, dist),
      (t) => {
        const k = ease.inOutCubic(t);
        p.setPos(lerpP(from, to, k), 0);
        p.rot = 0.14 * Math.sin(Math.PI * 4 * t) * (1 - t * 0.3);
      },
      ease.linear,
    ),
  );
  p.rot = 0;
  if (!brake) return;
  ctx.particles.burst({ at: { ...p.pos, z: 0.05 }, count: 14, color: SNOW, speed: 1.8, up: 1.4, size: 0.05 });
  await squashTo(p, ctx, 0.86, 70);
  await springBack(p, ctx, 220);
}

/** Hammer the victim into the board like a nail: three bonks. */
async function nail(v: Sprite, cane: { pos: P2; z: number; angle: number; scale: number }, ctx: Fx2DContext, dir: P2): Promise<void> {
  const at = v.pos;
  const swing = (angle: number, sink: number): void => {
    cane.pos = { x: at.x - dir.x * 0.3, y: at.y - dir.y * 0.3 };
    cane.z = 0.55 - sink;
    cane.angle = angle;
  };
  swing(-0.5, 0);
  await ctx.anim.tween(110, (t) => (cane.scale = Math.max(0.001, t)), ease.outBack);
  const dizzy = { amount: 0 };
  const dizzyD = dizzyStarsDeco(dizzy);
  v.deco.push(dizzyD);
  for (let i = 0; i < 3; i++) {
    const sink0 = (0.5 * i) / 3;
    const sink1 = (0.5 * (i + 1)) / 3;
    await ctx.anim.tween(70, (t) => swing(lerp(-0.5, Math.PI / 2, t), sink0), ease.inQuad);
    ctx.sfx.play('bonk');
    ctx.view.shake(0.05);
    await ctx.anim.tween(
      45,
      (t) => {
        v.sx = 1 + 0.25 * (1 - t);
        v.sy = 1 - 0.25 * (1 - t);
        swing(Math.PI / 2, lerp(sink0, sink1, t));
        dizzy.amount = Math.min(1, dizzy.amount + 0.4);
      },
      ease.outQuad,
    );
    if (i < 2) await ctx.anim.tween(70, (t) => swing(lerp(Math.PI / 2, -0.5, t), sink1), ease.outQuad);
  }
  ctx.particles.burst({ at: { ...at, z: 0.05 }, count: 22, color: SNOW, speed: 2, up: 1.2, size: 0.06 });
  ctx.sfx.play('poof');
  v.deco = v.deco.filter((d) => d !== dizzyD);
  bury(ctx, v);
}

/** Bishop: ice-skating glide; kill = candy-cane bonk, victim nailed into the board. */
export const bishopFx: RoleFx = {
  move: (p, from, to, ctx) => glide(p, ctx, from, to),

  async kill(m, victim, ctx) {
    doom(ctx, victim);
    const v = victim.pos;
    const dir = flatDir(m.from, v);
    const stop = { x: v.x - dir.x * 0.8, y: v.y - dir.y * 0.8 };
    await glide(m.mover, ctx, m.from, stop, 320, false);
    const cane = { pos: v, z: 0.5, angle: -0.5, scale: 0 };
    const removeCane = addOverlay(ctx, caneOverlay(cane));
    await nail(victim, cane, ctx, dir);
    await Promise.all([
      ctx.anim.tween(120, (t) => (cane.scale = 1 - t), ease.inQuad).then(removeCane),
      glide(m.mover, ctx, stop, m.to, 280),
    ]);
  },
};
