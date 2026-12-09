import { arc, ease, lerp } from '../../../scene/anim';
import { dist2, type P2, type Sprite } from '../../sprites';
import type { Fx2DContext } from '../types';
import { googlyEyesDeco } from './props';
import { doom, hopTo, leap, poofAway, popBubble, setSquash, springBack, squashTo, type RoleFx } from './shared';

/** Crouch, then a springy 360° hop in place. */
async function springSpin(p: Sprite, ctx: Fx2DContext, at: P2): Promise<void> {
  p.lifted = true;
  await squashTo(p, ctx, 0.65, 100);
  ctx.sfx.play('boing');
  await ctx.anim.tween(
    300,
    (t) => {
      p.setPos(at, arc(t, 0.35));
      p.rot = Math.PI * 2 * ease.outCubic(t);
      setSquash(p, 1 + 0.2 * Math.sin(Math.PI * t));
    },
    ease.linear,
  );
  p.rot = 0;
  p.lifted = false;
}

const leapHeight = (a: P2, b: P2): number => 0.9 + dist2(a, b) * 0.15;

/** Knight: spring-spin then arcing leap; kill = stomp the victim flat. */
export const knightFx: RoleFx = {
  async move(p, from, to, ctx) {
    await springSpin(p, ctx, from);
    await hopTo(p, ctx, from, to, { h: leapHeight(from, to), ms: 420, sfx: 'whoosh' });
  },

  async kill(m, victim, ctx) {
    doom(ctx, victim);
    const p = m.mover;
    const v = victim.pos;

    await springSpin(p, ctx, m.from);
    await squashTo(p, ctx, 0.62, 100);
    ctx.sfx.play('whoosh');
    await leap(p, ctx, m.from, v, { h: leapHeight(m.from, v) + 0.4, ms: 420 });

    // stomp: victim pancakes, knight squashes down on top of it
    ctx.sfx.play('squish');
    ctx.view.shake(0.1);
    ctx.view.bump(3);
    const eyes = { amount: 0 };
    const eyesD = googlyEyesDeco(eyes);
    victim.deco.push(eyesD);
    await ctx.anim.tween(
      110,
      (t) => {
        eyes.amount = t;
        victim.sy = lerp(1, 0.08, t);
        victim.sx = lerp(1, 1.6, t);
        setSquash(p, lerp(1.2, 0.7, t));
      },
      ease.outQuad,
    );
    void popBubble(ctx, v, 0.5, 'POW!');
    await Promise.all([
      springBack(p, ctx, 300),
      ctx.anim.tween(
        300,
        (t) => {
          victim.sx = 1.6 + 0.18 * Math.sin(t * Math.PI * 6) * (1 - t);
          victim.sy = 0.08;
        },
        ease.linear,
      ),
    ]);
    victim.deco = victim.deco.filter((d) => d !== eyesD);
    poofAway(ctx, victim);
    // en passant never applies to knights, but stay correct if the victim was elsewhere
    if (dist2(v, m.to) > 1e-2) await hopTo(p, ctx, v, m.to, { h: 0.5, ms: 300 });
  },
};
