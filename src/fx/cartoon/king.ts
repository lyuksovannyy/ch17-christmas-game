import { ConeGeometry, Group, SphereGeometry, type MeshStandardMaterial, type Vector3 } from 'three';
import { arc, ease, lerp } from '../../scene/anim';
import { PIECE_HEIGHT, type PieceView } from '../../scene/pieces';
import type { FxContext } from '../FxSet';
import { flatDir } from './math';
import { addProp, bury, doom, dropProp, part, SNOW, tilt, waddle, type RoleFx } from './shared';

const WHITE = 0xf4f8ff;

/** Slow royal rocking walk. */
function stroll(p: PieceView, ctx: FxContext, from: Vector3, to: Vector3, steps: number): Promise<void> {
  return waddle(p, ctx, from, to, { steps, stepMs: 220, h: 0.06, tilt: 0.18, squash: 0.93 });
}

function makeSnowman(): { man: Group; snow: MeshStandardMaterial[] } {
  const man = new Group();
  const snow: MeshStandardMaterial[] = [];
  const balls: [number, number][] = [
    [0.42, 0.36],
    [0.3, 0.92],
    [0.21, 1.33],
  ];
  for (const [r, y] of balls) {
    const b = part(new SphereGeometry(r, 18, 14), WHITE, { roughness: 0.95 });
    b.position.y = y;
    b.material.transparent = true;
    snow.push(b.material);
    man.add(b);
  }
  const nose = part(new ConeGeometry(0.05, 0.22, 10), 0xff7a1a);
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0, 1.33, 0.27);
  man.add(nose);
  for (const x of [-0.08, 0.08]) {
    const eye = part(new SphereGeometry(0.03, 8, 6), 0x111111);
    eye.position.set(x, 1.4, 0.18);
    man.add(eye);
  }
  return { man, snow };
}

/** Snowball lobbed from the king onto the victim; resolves on impact. */
async function throwSnowball(p: PieceView, ctx: FxContext, dir: Vector3, target: Vector3): Promise<void> {
  const hand = p.root.position.clone().addScaledVector(dir, 0.3).setY(PIECE_HEIGHT.king * 0.8);
  const ball = addProp(ctx, part(new SphereGeometry(0.13, 14, 10), WHITE, { roughness: 0.95 }));
  ball.position.copy(hand);
  // wind-up: lean back, then fling forward
  await ctx.anim.tween(150, (t) => tilt(p.body, -dir.x * 0.35 * t, -dir.z * 0.35 * t), ease.outQuad);
  ctx.sfx.play('whoosh');
  const fling = ctx.anim.tween(
    260,
    (t) => {
      const k = lerp(-0.35, 0, t) + 0.3 * Math.sin(Math.PI * t);
      tilt(p.body, dir.x * k, dir.z * k);
    },
    ease.outQuad,
  );
  await ctx.anim.tween(300, (t) => ball.position.lerpVectors(hand, target, t).setY(lerp(hand.y, target.y, t) + arc(t, 0.6)), ease.linear);
  await fling;
  p.body.rotation.set(0, 0, 0);
  dropProp(ball);
  ctx.sfx.play('poof');
  ctx.stage.shake(0.05);
  ctx.particles.burst({ at: target, count: 30, color: SNOW, speed: 2.4, up: 1.5, size: 0.06 });
}

/** Snowman swallows the victim, then melts away. */
async function snowBury(v: PieceView, ctx: FxContext): Promise<void> {
  const { man, snow } = makeSnowman();
  addProp(ctx, man);
  man.position.copy(v.root.position).setY(0);
  await ctx.anim.tween(
    220,
    (t) => {
      man.scale.setScalar(Math.max(0.001, t));
      if (t > 0.5) v.root.visible = false;
    },
    ease.outBack,
  );
  v.root.visible = false;
  ctx.sfx.play('jingle', 0.5);
  await ctx.anim.wait(120);
  await ctx.anim.tween(
    450,
    (t) => {
      man.scale.set(1 + 0.5 * t, Math.max(0.02, 1 - t), 1 + 0.5 * t);
      for (const m of snow) m.opacity = 1 - t * t;
    },
    ease.inQuad,
  );
  dropProp(man);
  bury(ctx, v);
}

/** King: slow royal waddle; kill = snowball throw, victim buried in a snowman that melts. */
export const kingFx: RoleFx = {
  move(p, from, to, ctx) {
    ctx.sfx.play('jingle', 0.6);
    return stroll(p, ctx, from, to, from.distanceTo(to) > 1.5 ? 4 : 3);
  },

  async kill(m, victim, ctx) {
    doom(ctx, victim);
    const v = victim.root.position.clone();
    const dir = flatDir(m.from, v);
    await throwSnowball(m.mover, ctx, dir, v.clone().setY(PIECE_HEIGHT[victim.role] * 0.6));
    await Promise.all([snowBury(victim, ctx), stroll(m.mover, ctx, m.from, m.to, 2)]);
  },
};
