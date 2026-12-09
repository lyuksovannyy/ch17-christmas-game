import type { Vector3 } from 'three';
import { arc, ease, lerp } from '../../scene/anim';
import { PIECE_HEIGHT, type PieceView } from '../../scene/pieces';
import type { FxContext } from '../FxSet';
import { doom, hopTo, leap, poofAway, setSquash, springBack, squashTo, type RoleFx } from './shared';

/** Crouch, then a springy 360° hop in place. */
async function springSpin(p: PieceView, ctx: FxContext, at: Vector3): Promise<void> {
  await squashTo(p, ctx, 0.65, 100);
  ctx.sfx.play('boing');
  await ctx.anim.tween(
    300,
    (t) => {
      p.root.position.set(at.x, arc(t, 0.35), at.z);
      p.body.rotation.y = Math.PI * 2 * ease.outCubic(t);
      setSquash(p, 1 + 0.2 * Math.sin(Math.PI * t));
    },
    ease.linear,
  );
  p.body.rotation.y = 0;
}

const leapHeight = (a: Vector3, b: Vector3): number => 0.9 + a.distanceTo(b) * 0.15;

/** Knight: spring-spin then arcing leap; kill = stomp the victim flat. */
export const knightFx: RoleFx = {
  async move(p, from, to, ctx) {
    await springSpin(p, ctx, from);
    await hopTo(p, ctx, from, to, { h: leapHeight(from, to), ms: 420, sfx: 'whoosh' });
  },

  async kill(m, victim, ctx) {
    doom(ctx, victim);
    const p = m.mover;
    const v = victim.root.position.clone();
    const top = PIECE_HEIGHT[victim.role];

    await springSpin(p, ctx, m.from);
    await squashTo(p, ctx, 0.62, 100);
    ctx.sfx.play('whoosh');
    await leap(p, ctx, m.from, v.clone().setY(top), { h: leapHeight(m.from, v) + 0.4, ms: 420 });

    // stomp: victim pancakes, knight rides down on top of it
    ctx.sfx.play('squish');
    ctx.stage.shake(0.1);
    ctx.stage.bump(3);
    await ctx.anim.tween(
      110,
      (t) => {
        const y = lerp(1, 0.08, t);
        const xz = lerp(1, 1.6, t);
        victim.body.scale.set(xz, y, xz);
        p.root.position.y = top * y;
        setSquash(p, lerp(1.2, 0.7, t));
      },
      ease.outQuad,
    );
    await Promise.all([
      springBack(p, ctx, 300),
      ctx.anim.tween(
        300,
        (t) => {
          const xz = 1.6 + 0.18 * Math.sin(t * Math.PI * 6) * (1 - t);
          victim.body.scale.set(xz, 0.08, 2 * 1.6 - xz);
        },
        ease.linear,
      ),
    ]);
    poofAway(ctx, victim);
    const y0 = p.root.position.y;
    await ctx.anim.tween(80, (t) => (p.root.position.y = lerp(y0, 0, t)), ease.inQuad);
    // en passant never applies to knights, but stay correct if the victim was elsewhere
    if (v.distanceToSquared(m.to) > 1e-4) await hopTo(p, ctx, v.setY(0), m.to, { h: 0.5, ms: 300 });
  },
};
