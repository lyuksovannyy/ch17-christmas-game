import { BoxGeometry, Group, TorusGeometry, Vector3 } from 'three';
import { arc, ease, lerp } from '../../scene/anim';
import { PIECE_HEIGHT, type PieceView } from '../../scene/pieces';
import type { FxContext } from '../FxSet';
import { flatDir, travelMs, yawOf } from './math';
import { addProp, bury, CONFETTI, doom, dropProp, part, SPARKLE, springBack, squashTo, tilt, withTrail, type RoleFx } from './shared';

const GOLD = 0xffc93c;

function makeSleigh(): Group {
  const sleigh = new Group();
  const base = part(new BoxGeometry(0.62, 0.16, 0.85), 0xc8102e);
  base.position.y = 0.1;
  const back = part(new BoxGeometry(0.62, 0.32, 0.1), 0xc8102e);
  back.position.set(0, 0.24, -0.38);
  sleigh.add(base, back);
  for (const x of [-0.27, 0.27]) {
    const runner = part(new BoxGeometry(0.04, 0.04, 1.0), GOLD, { metalness: 0.8, roughness: 0.3 });
    runner.position.set(x, 0, 0);
    const curl = part(new TorusGeometry(0.08, 0.02, 6, 12, Math.PI), GOLD, { metalness: 0.8, roughness: 0.3 });
    curl.rotation.y = Math.PI / 2;
    curl.position.set(x, 0.08, 0.5);
    sleigh.add(runner, curl);
  }
  return sleigh;
}

/** Sleigh flyover with a sparkle trail. */
async function fly(p: PieceView, ctx: FxContext, from: Vector3, to: Vector3): Promise<void> {
  const a = from.clone().setY(0);
  const dir = flatDir(a, to);
  const dist = a.distanceTo(to);
  const sleigh = addProp(ctx, makeSleigh(), p.root);
  sleigh.rotation.y = yawOf(dir);
  ctx.sfx.play('jingle');
  await Promise.all([
    ctx.anim.tween(150, (t) => sleigh.scale.setScalar(Math.max(0.001, t)), ease.outBack),
    ctx.anim.tween(150, (t) => (p.body.position.y = 0.12 * t), ease.outQuad),
  ]);
  const twinkle = (): void =>
    ctx.particles.burst({ at: p.root.position.clone().setY(p.root.position.y + 0.15), count: 2, color: SPARKLE, speed: 0.4, up: 0, gravity: 1, size: 0.05, life: 0.6, glow: true });
  await withTrail(
    ctx,
    35,
    twinkle,
    ctx.anim.tween(
      travelMs(620, dist),
      (t) => {
        const k = ease.inOutCubic(t);
        p.root.position.set(lerp(a.x, to.x, k), arc(t, 1.3 + dist * 0.1), lerp(a.z, to.z, k));
        const pitch = -0.3 * Math.sin(Math.PI * 2 * t); // nose up on climb, down on descent
        tilt(p.root, dir.x * pitch, dir.z * pitch);
      },
      ease.linear,
    ),
  );
  p.root.rotation.set(0, 0, 0);
  ctx.sfx.play('sparkle');
  await Promise.all([
    ctx.anim.tween(140, (t) => sleigh.scale.setScalar(1 - t), ease.inQuad),
    ctx.anim.tween(140, (t) => (p.body.position.y = 0.12 * (1 - t)), ease.inQuad),
    squashTo(p, ctx, 0.85, 90),
  ]);
  dropProp(sleigh);
  await springBack(p, ctx, 220);
}

function makeGift(): Group {
  const gift = new Group();
  const palette = [0x1d8f3a, 0xc8102e, 0x2a5bd7];
  const box = part(new BoxGeometry(0.55, 0.48, 0.55), palette[Math.floor(Math.random() * palette.length)]);
  const r1 = part(new BoxGeometry(0.57, 0.5, 0.1), GOLD, { metalness: 0.5 });
  const r2 = part(new BoxGeometry(0.1, 0.5, 0.57), GOLD, { metalness: 0.5 });
  for (const m of [box, r1, r2]) m.position.y = 0.24;
  gift.add(box, r1, r2);
  for (const s of [-1, 1]) {
    const bow = part(new TorusGeometry(0.07, 0.025, 6, 12), GOLD, { metalness: 0.5 });
    bow.position.set(s * 0.07, 0.54, 0);
    bow.rotation.y = s * 0.5;
    gift.add(bow);
  }
  return gift;
}

/** Magic zap: victim shrinks into a wobbling present that pops into confetti. */
async function giftWrap(v: PieceView, ctx: FxContext, from: Vector3): Promise<void> {
  const at = v.root.position.clone();
  const src = from.clone().setY(PIECE_HEIGHT.queen);
  const dst = at.clone().setY(PIECE_HEIGHT[v.role] * 0.6);
  ctx.sfx.play('sparkle');
  for (let i = 0; i <= 10; i++)
    ctx.particles.burst({ at: new Vector3().lerpVectors(src, dst, i / 10), count: 2, color: SPARKLE, speed: 0.3, up: 0, gravity: 0, size: 0.06, life: 0.35, glow: true });
  ctx.particles.burst({ at: dst, count: 24, color: SPARKLE, speed: 2.2, up: 0.5, gravity: 1, size: 0.06, glow: true });

  await ctx.anim.tween(
    130,
    (t) => {
      v.body.scale.setScalar(1 - 0.7 * t);
      v.body.rotation.y = t * Math.PI * 2;
    },
    ease.inQuad,
  );
  v.root.visible = false;
  const gift = addProp(ctx, makeGift());
  gift.position.copy(at).setY(0);
  ctx.sfx.play('poof');
  await ctx.anim.tween(220, (t) => gift.scale.setScalar(Math.max(0.001, t)), ease.outBack);
  await ctx.anim.tween(
    260,
    (t) => {
      const w = Math.sin(t * Math.PI * 5) * (1 - t * 0.3);
      gift.rotation.z = w * 0.12;
      gift.scale.set(1 + 0.15 * t, 1 + 0.08 * w, 1 + 0.15 * t);
    },
    ease.linear,
  );
  ctx.sfx.play('pop');
  ctx.stage.bump(3);
  ctx.particles.burst({ at: at.clone().setY(0.4), count: 60, color: CONFETTI, speed: 3.5, up: 3, size: 0.05, life: 1.4, spread: 0.4 });
  dropProp(gift);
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
