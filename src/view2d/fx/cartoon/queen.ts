import { arc, ease, lerp } from '../../../scene/anim';
import { dist2, type P2, type Sprite } from '../../sprites';
import type { Fx2DContext } from '../types';
import { lerpP, travelMs } from './math';
import { giftBoxOverlay, sleighDeco } from './props';
import { addOverlay, bury, CONFETTI, doom, SPARKLE, springBack, squashTo, withTrail, type RoleFx } from './shared';

const GIFT_COLORS = ['#1d8f3a', '#c8102e', '#2a5bd7'];

/** Sleigh flyover with a sparkle trail. */
async function fly(p: Sprite, ctx: Fx2DContext, from: P2, to: P2): Promise<void> {
  const dist = dist2(from, to);
  const sleigh = { scale: 0 };
  const deco = sleighDeco(sleigh);
  p.deco.push(deco);
  p.lifted = true;
  ctx.sfx.play('jingle');
  await ctx.anim.tween(150, (t) => (sleigh.scale = Math.max(0.001, t)), ease.outBack);
  const twinkle = (): void =>
    ctx.particles.burst({ at: { ...p.pos, z: 0.5 }, count: 2, color: SPARKLE, speed: 0.4, up: 0, gravity: 1, size: 0.05, life: 0.6, glow: true });
  await withTrail(
    ctx,
    35,
    twinkle,
    ctx.anim.tween(
      travelMs(620, dist),
      (t) => {
        const k = ease.inOutCubic(t);
        p.setPos(lerpP(from, to, k), arc(t, 1.3 + dist * 0.1));
        p.rot = -0.2 * Math.sin(Math.PI * 2 * t);
      },
      ease.linear,
    ),
  );
  p.rot = 0;
  p.lifted = false;
  ctx.sfx.play('sparkle');
  await ctx.anim.tween(140, (t) => (sleigh.scale = 1 - t), ease.inQuad);
  p.deco = p.deco.filter((d) => d !== deco);
  await squashTo(p, ctx, 0.85, 90);
  await springBack(p, ctx, 220);
}

/** Magic zap: victim shrinks into a wobbling present that pops into confetti. */
async function giftWrap(v: Sprite, ctx: Fx2DContext, from: P2): Promise<void> {
  const at = v.pos;
  ctx.sfx.play('sparkle');
  for (let i = 0; i <= 10; i++) {
    const pt = lerpP(from, at, i / 10);
    ctx.particles.burst({ at: { ...pt, z: lerp(0.6, 0.3, i / 10) }, count: 2, color: SPARKLE, speed: 0.3, up: 0, gravity: 0, size: 0.06, life: 0.35, glow: true });
  }
  ctx.particles.burst({ at: { ...at, z: 0.3 }, count: 24, color: SPARKLE, speed: 2.2, up: 0.5, gravity: 1, size: 0.06, glow: true });

  await ctx.anim.tween(
    130,
    (t) => {
      v.sx = v.sy = 1 - 0.7 * t;
      v.rot = t * Math.PI * 2;
    },
    ease.inQuad,
  );
  v.visible = false;
  const gift = { pos: at, scale: 0, alpha: 1, wobble: 0, color: GIFT_COLORS[Math.floor(Math.random() * GIFT_COLORS.length)] };
  const removeGift = addOverlay(ctx, giftBoxOverlay(gift));
  ctx.sfx.play('poof');
  await ctx.anim.tween(220, (t) => (gift.scale = Math.max(0.001, t)), ease.outBack);
  await ctx.anim.tween(260, (t) => (gift.wobble = Math.sin(t * Math.PI * 5) * (1 - t * 0.3)), ease.linear);
  ctx.sfx.play('pop');
  ctx.view.bump(3);
  ctx.particles.burst({ at: { ...at, z: 0.4 }, count: 60, color: CONFETTI, speed: 3.5, up: 3, size: 0.05, life: 1.4, spread: 0.4 });
  removeGift();
  bury(ctx, v);
}

/** Queen: sleigh flyover; kill = zap into a gift box that pops into confetti. */
export const queenFx: RoleFx = {
  move: (p, from, to, ctx) => fly(p, ctx, from, to),

  async kill(m, victim, ctx) {
    doom(ctx, victim);
    await Promise.all([giftWrap(victim, ctx, m.from), ctx.anim.wait(100).then(() => fly(m.mover, ctx, m.from, m.to))]);
  },
};
