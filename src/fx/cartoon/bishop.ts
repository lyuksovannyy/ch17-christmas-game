import { CylinderGeometry, Group, TorusGeometry, type Vector3 } from 'three';
import { ease, lerp } from '../../scene/anim';
import { PIECE_HEIGHT, type PieceView } from '../../scene/pieces';
import type { FxContext } from '../FxSet';
import { flatDir, travelMs } from './math';
import { addProp, bury, doom, dropProp, part, SNOW, springBack, squashTo, tilt, withTrail, type RoleFx } from './shared';

const CANE = 0.85;

/** Ice-skate glide with side sway and a snow spray from the blades. */
async function glide(p: PieceView, ctx: FxContext, from: Vector3, to: Vector3, base = 650, brake = true): Promise<void> {
  const a = from.clone().setY(0);
  const dir = flatDir(a, to);
  ctx.sfx.play('whoosh');
  const spray = (): void =>
    ctx.particles.burst({ at: p.root.position.clone().setY(0.04), count: 3, color: SNOW, speed: 1.1, up: 1.1, size: 0.04, life: 0.5, spread: 0.25 });
  await withTrail(
    ctx,
    45,
    spray,
    ctx.anim.tween(
      travelMs(base, a.distanceTo(to)),
      (t) => {
        const k = ease.inOutCubic(t);
        p.root.position.set(lerp(a.x, to.x, k), 0, lerp(a.z, to.z, k));
        const sway = 0.22 * Math.sin(Math.PI * 4 * t);
        const lean = 0.15 * Math.sin(Math.PI * t);
        tilt(p.body, dir.x * lean + dir.z * sway, dir.z * lean - dir.x * sway);
      },
      ease.linear,
    ),
  );
  p.body.rotation.set(0, 0, 0);
  if (!brake) return;
  ctx.particles.burst({ at: p.root.position.clone().addScaledVector(dir, 0.2).setY(0.05), count: 14, color: SNOW, speed: 1.8, up: 1.4, size: 0.05 });
  await squashTo(p, ctx, 0.86, 70);
  await springBack(p, ctx, 220);
}

/** Red/white striped candy cane; pivot at the handle end, shaft along +y, hook at the top. */
function makeCane(): Group {
  const cane = new Group();
  const segs = 6;
  const len = CANE / segs;
  for (let i = 0; i < segs; i++) {
    const s = part(new CylinderGeometry(0.05, 0.05, len, 10), i % 2 ? 0xffffff : 0xd4002a, { roughness: 0.3 });
    s.position.y = len * (i + 0.5);
    cane.add(s);
  }
  const hook = part(new TorusGeometry(0.12, 0.05, 8, 16, Math.PI), 0xd4002a, { roughness: 0.3 });
  hook.position.set(0.12, CANE, 0);
  cane.add(hook);
  return cane;
}

/** Hammer the victim into the board like a nail: three bonks. */
async function nail(v: PieceView, cane: Group, ctx: FxContext, dir: Vector3): Promise<void> {
  const h = PIECE_HEIGHT[v.role];
  const at = v.root.position.clone();
  // handle sits behind the victim so the cane top lands on its head when horizontal
  const swing = (angle: number, sink: number): void => {
    cane.position.copy(at).addScaledVector(dir, -CANE).setY(h - sink + 0.05);
    tilt(cane, dir.x * angle, dir.z * angle);
  };
  swing(-0.5, 0);
  await ctx.anim.tween(110, (t) => cane.scale.setScalar(Math.max(0.001, t)), ease.outBack);
  for (let i = 0; i < 3; i++) {
    const sink0 = (h * i) / 3;
    const sink1 = (h * (i + 1)) / 3;
    await ctx.anim.tween(70, (t) => swing(lerp(-0.5, Math.PI / 2, t), sink0), ease.inQuad);
    ctx.sfx.play('bonk');
    ctx.stage.shake(0.05);
    await ctx.anim.tween(
      45,
      (t) => {
        v.root.position.y = at.y - lerp(sink0, sink1, t);
        v.body.scale.set(1 + 0.25 * (1 - t), 1 - 0.25 * (1 - t), 1 + 0.25 * (1 - t));
        swing(Math.PI / 2, lerp(sink0, sink1, t));
      },
      ease.outQuad,
    );
    if (i < 2) await ctx.anim.tween(70, (t) => swing(lerp(Math.PI / 2, -0.5, t), sink1), ease.outQuad);
  }
  ctx.particles.burst({ at: at.clone().setY(0.05), count: 22, color: SNOW, speed: 2, up: 1.2, size: 0.06 });
  ctx.sfx.play('poof');
  bury(ctx, v);
}

async function dropCane(ctx: FxContext, cane: Group): Promise<void> {
  await ctx.anim.tween(120, (t) => cane.scale.setScalar(1 - t), ease.inQuad);
  dropProp(cane);
}

/** Bishop: ice-skating glide; kill = candy-cane bonk, victim nailed into the board. */
export const bishopFx: RoleFx = {
  move: (p, from, to, ctx) => glide(p, ctx, from, to),

  async kill(m, victim, ctx) {
    doom(ctx, victim);
    const v = victim.root.position.clone();
    const dir = flatDir(m.from, v);
    const stop = v.clone().addScaledVector(dir, -0.8).setY(0);
    await glide(m.mover, ctx, m.from, stop, 320, false);
    const cane = addProp(ctx, makeCane());
    await nail(victim, cane, ctx, dir);
    await Promise.all([dropCane(ctx, cane), glide(m.mover, ctx, stop, m.to, 280)]);
  },
};
