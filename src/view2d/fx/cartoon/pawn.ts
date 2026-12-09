import { arc, ease, lerp } from '../../../scene/anim';
import { dist2 } from '../../sprites';
import { flatDir, lerpP } from './math';
import { flatten, poofAway, springBack, squashTo, waddle, doom, type RoleFx } from './shared';

/** Pawn: hop-hop waddle; kill = belly-flop that pancakes the victim. */
export const pawnFx: RoleFx = {
  move(p, from, to, ctx) {
    ctx.sfx.play('boing', 0.6);
    const steps = dist2(from, to) > 1.5 ? 3 : 2;
    return waddle(p, ctx, from, to, { steps, stepMs: 210, h: 0.28, tilt: 0.22, squash: 0.75 });
  },

  async kill(m, victim, ctx) {
    doom(ctx, victim);
    const p = m.mover;
    const v = victim.pos;
    const dir = flatDir(m.from, v);
    const land = { x: v.x - dir.x * 0.3, y: v.y - dir.y * 0.3 };
    const start = m.from;

    p.lifted = true;
    await squashTo(p, ctx, 0.6, 130);
    ctx.sfx.play('boing');
    await ctx.anim.tween(
      400,
      (t) => {
        p.setPos(lerpP(start, land, t), arc(t, 0.9));
        p.sx = 1;
        p.sy = lerp(1.2, 1, t);
      },
      ease.linear,
    );
    p.lifted = false;
    ctx.sfx.play('squish');
    ctx.view.shake(0.06);
    await flatten(victim, ctx, 0.12, 1.5, 100);
    await ctx.anim.wait(140);
    poofAway(ctx, victim);

    const landed = p.pos;
    p.lifted = true;
    await ctx.anim.tween(260, (t) => p.setPos(lerpP(landed, m.to, t), arc(t, 0.3)), ease.outQuad);
    p.lifted = false;
    await squashTo(p, ctx, 0.75, 60);
    await springBack(p, ctx, 260);
  },
};
