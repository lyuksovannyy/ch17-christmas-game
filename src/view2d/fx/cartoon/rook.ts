import { arc, ease, lerp } from '../../../scene/anim';
import { dist2, type P2, type Sprite } from '../../sprites';
import type { Fx2DContext } from '../types';
import { exitPoint, flatDir, lerpP, travelMs } from './math';
import { legsDeco, sweatDropDeco, truckDeco } from './props';
import { bury, doom, dustPuff, setSquash, springBack, squashTo, withTrail, type RoleFx } from './shared';

/** Drive like a truck: rev, rumble, exhaust puffs. No hop. */
async function drive(p: Sprite, ctx: Fx2DContext, from: P2, to: P2): Promise<void> {
  const dir = flatDir(from, to);
  const truck = { spin: 0 };
  const deco = truckDeco(truck);
  p.deco.push(deco);
  ctx.sfx.play('engine');
  await squashTo(p, ctx, 0.9, 120);
  ctx.sfx.play('honk');
  ctx.view.shake(0.04);
  const dist = dist2(from, to);
  await withTrail(
    ctx,
    70,
    () => dustPuff(ctx, p.pos, dir),
    ctx.anim.tween(
      travelMs(650, dist),
      (t) => {
        const k = ease.inOutCubic(t);
        p.setPos(lerpP(from, to, k), Math.abs(Math.sin(t * 55)) * 0.03 * (1 - t));
        truck.spin = t * Math.PI * 10;
        setSquash(p, lerp(0.9, 1, Math.min(1, t * 4)));
      },
      ease.linear,
    ),
  );
  p.z = 0;
  p.deco = p.deco.filter((d) => d !== deco);
  await squashTo(p, ctx, 0.88, 70);
  await springBack(p, ctx, 220);
}

/** Victim grows legs, leaps in fright and sprints off the board screaming. */
async function runAway(v: Sprite, ctx: Fx2DContext, dir: P2): Promise<void> {
  const start = v.pos;
  const end = exitPoint(start, dir);
  const legs = { stride: 0, lift: 0 };
  const sweat = { amount: 0 };
  const legsD = legsDeco(legs);
  const sweatD = sweatDropDeco(sweat);
  v.deco.push(legsD, sweatD);

  ctx.sfx.play('pop');
  await ctx.anim.tween(
    180,
    (t) => {
      legs.lift = t;
      sweat.amount = t;
    },
    ease.outBack,
  );
  ctx.sfx.play('scream');
  v.lifted = true;
  await ctx.anim.tween(
    200,
    (t) => {
      v.z = arc(t, 0.35);
      setSquash(v, 1 + 0.3 * Math.sin(Math.PI * t));
    },
    ease.linear,
  );
  const ms = Math.min(900, 400 + dist2(start, end) * 80);
  await ctx.anim.tween(
    ms,
    (t) => {
      v.setPos(lerpP(start, end, t), 0);
      legs.stride = t * ms * 0.045;
    },
    ease.linear,
  );
  v.lifted = false;
  v.deco = v.deco.filter((d) => d !== legsD && d !== sweatD);
  bury(ctx, v);
}

/** Rook: monster-truck drive; kill = victim sprouts legs and flees screaming. */
export const rookFx: RoleFx = {
  move: (p, from, to, ctx) => drive(p, ctx, from, to),

  async kill(m, victim, ctx) {
    doom(ctx, victim);
    const dir = flatDir(m.from, victim.pos);
    await Promise.all([runAway(victim, ctx, dir), ctx.anim.wait(120).then(() => drive(m.mover, ctx, m.from, m.to))]);
  },
};
