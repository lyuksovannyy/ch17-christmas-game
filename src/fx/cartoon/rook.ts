import { CylinderGeometry, Group, SphereGeometry, Vector3 } from 'three';
import { arc, ease, lerp } from '../../scene/anim';
import type { PieceView } from '../../scene/pieces';
import type { FxContext } from '../FxSet';
import { exitPoint, flatDir, travelMs, yawOf } from './math';
import { addProp, bury, doom, dropProp, part, setSquash, SMOKE, springBack, squashTo, tilt, withTrail, type RoleFx } from './shared';

const LEG = 0.34;

/** Drive like a truck: rev, rumble, exhaust puffs, brake nod. No hop. */
async function drive(p: PieceView, ctx: FxContext, from: Vector3, to: Vector3): Promise<void> {
  const a = from.clone().setY(0);
  const dir = flatDir(a, to);
  ctx.sfx.play('engine');
  await squashTo(p, ctx, 0.9, 120);
  ctx.sfx.play('honk');
  ctx.stage.shake(0.04);
  const puff = (): void =>
    ctx.particles.burst({
      at: p.root.position.clone().addScaledVector(dir, -0.45).setY(0.2),
      count: 3,
      color: SMOKE,
      speed: 0.5,
      up: 0.8,
      gravity: -0.6,
      size: 0.09,
      life: 0.7,
    });
  await withTrail(
    ctx,
    70,
    puff,
    ctx.anim.tween(
      travelMs(650, a.distanceTo(to)),
      (t) => {
        const k = ease.inOutCubic(t);
        p.root.position.set(lerp(a.x, to.x, k), 0, lerp(a.z, to.z, k));
        p.body.position.y = Math.abs(Math.sin(t * 55)) * 0.03 * (1 - t);
        const pitch = -0.16 * Math.sin(Math.PI * 2 * t); // lean back on gas, nose-dive on brakes
        tilt(p.body, dir.x * pitch, dir.z * pitch);
        setSquash(p, lerp(0.9, 1, Math.min(1, t * 4)));
      },
      ease.linear,
    ),
  );
  p.body.position.y = 0;
  p.body.rotation.set(0, 0, 0);
  await squashTo(p, ctx, 0.88, 70);
  await springBack(p, ctx, 220);
}

/** Two striped-stocking legs with boots, hip pivots at y = LEG. */
function makeLegs(): { legs: Group; pivots: Group[] } {
  const legs = new Group();
  const pivots = [-0.12, 0.12].map((x) => {
    const hip = new Group();
    hip.position.set(x, LEG, 0);
    const shin = part(new CylinderGeometry(0.045, 0.04, LEG, 8).translate(0, -LEG / 2, 0), 0xc8102e);
    const boot = part(new SphereGeometry(0.07, 10, 8), 0x1a1a1a);
    boot.scale.set(1, 0.6, 1.5);
    boot.position.set(0, -LEG, 0.04);
    hip.add(shin, boot);
    legs.add(hip);
    return hip;
  });
  return { legs, pivots };
}

/** Victim grows legs, leaps in fright and sprints off the board screaming. */
async function runAway(v: PieceView, ctx: FxContext, dir: Vector3): Promise<void> {
  const start = v.root.position.clone();
  const end = exitPoint(start, dir);
  v.root.rotation.y = yawOf(dir);
  const { legs, pivots } = makeLegs();
  addProp(ctx, legs, v.root);

  ctx.sfx.play('pop');
  await ctx.anim.tween(
    180,
    (t) => {
      legs.scale.set(1, Math.max(0.001, t), 1);
      v.body.position.y = LEG * t;
    },
    ease.outBack,
  );
  ctx.sfx.play('scream');
  await ctx.anim.tween(
    200,
    (t) => {
      v.root.position.y = arc(t, 0.35);
      setSquash(v, 1 + 0.3 * Math.sin(Math.PI * t));
    },
    ease.linear,
  );
  const ms = Math.min(900, 400 + start.distanceTo(end) * 80);
  await ctx.anim.tween(
    ms,
    (t) => {
      v.root.position.lerpVectors(start, end, t);
      const stride = Math.sin(t * ms * 0.045);
      pivots[0].rotation.x = stride * 0.9;
      pivots[1].rotation.x = -stride * 0.9;
      v.body.position.y = LEG + Math.abs(stride) * 0.08;
      v.body.rotation.x = 0.3;
    },
    ease.linear,
  );
  dropProp(legs);
  bury(ctx, v);
}

/** Rook: monster-truck drive; kill = victim sprouts legs and flees screaming. */
export const rookFx: RoleFx = {
  move: (p, from, to, ctx) => drive(p, ctx, from, to),

  async kill(m, victim, ctx) {
    doom(ctx, victim);
    const dir = flatDir(m.from, victim.root.position);
    await Promise.all([runAway(victim, ctx, dir), ctx.anim.wait(120).then(() => drive(m.mover, ctx, m.from, m.to))]);
  },
};
