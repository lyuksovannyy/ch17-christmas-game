import { ease, lerp, arc } from '../../scene/anim';
import { PIECE_HEIGHT } from '../../scene/pieces';
import { flatDir } from './math';
import { doom, flatten, poofAway, springBack, squashTo, tilt, waddle, type RoleFx } from './shared';

/** Pawn: hop-hop waddle; kill = belly-flop that pancakes the victim. */
export const pawnFx: RoleFx = {
  move(p, from, to, ctx) {
    ctx.sfx.play('boing', 0.6);
    const steps = from.distanceTo(to) > 1.5 ? 3 : 2;
    return waddle(p, ctx, from, to, { steps, stepMs: 210, h: 0.28, tilt: 0.22, squash: 0.75 });
  },

  async kill(m, victim, ctx) {
    doom(ctx, victim);
    const p = m.mover;
    const v = victim.root.position.clone();
    const dir = flatDir(m.from, v);
    const half = PIECE_HEIGHT.pawn * 0.5;
    // body lies along dir with its belly over the victim
    const land = v.clone().addScaledVector(dir, -half).setY(0.18);
    const start = m.from.clone();

    await squashTo(p, ctx, 0.6, 130);
    ctx.sfx.play('boing');
    await ctx.anim.tween(
      400,
      (t) => {
        p.root.position.set(lerp(start.x, land.x, t), lerp(0, land.y, t) + arc(t, 0.9), lerp(start.z, land.z, t));
        const k = 1.45 * ease.inQuad(t);
        tilt(p.body, dir.x * k, dir.z * k);
        p.body.scale.set(1, lerp(1.2, 1, t), 1);
      },
      ease.linear,
    );
    ctx.sfx.play('squish');
    ctx.stage.shake(0.06);
    await flatten(victim, ctx, 0.12, 1.5, 100);
    await ctx.anim.wait(140);
    poofAway(ctx, victim);

    // stand back up and scoot onto the target square
    const from = p.root.position.clone();
    await ctx.anim.tween(
      260,
      (t) => {
        p.root.position.set(lerp(from.x, m.to.x, t), lerp(from.y, 0, t) + arc(t, 0.3), lerp(from.z, m.to.z, t));
        const k = 1.45 * (1 - t);
        tilt(p.body, dir.x * k, dir.z * k);
      },
      ease.outQuad,
    );
    await squashTo(p, ctx, 0.75, 60);
    await springBack(p, ctx, 260);
  },
};
