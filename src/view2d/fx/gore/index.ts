import { BloodTrail } from '../../../fx/gore/bloodTrail';
import { ease } from '../../../scene/anim';
import type { P2, Sprite } from '../../sprites';
import { returnHome2d, slide2d } from '../plain';
import type { Fx2D, Fx2DContext, Move2D } from '../types';
import { BLOOD, shatterBursts } from './anatomy';
import { footprintSteps } from './trail';

/**
 * 2D gore: captures shatter the victim into persistent debris + blood (pools via `ctx.decals`,
 * flying/settled chunks via `ctx.particles`), the killer stays bloody (`Sprite.stain`) and leaves
 * a footprint trail on its next move. `settings().realisticAnatomy` swaps plain shards for
 * organ/bone-style chunks (see anatomy.ts). Pure trail bookkeeping is `BloodTrail`, reused as-is
 * from the 3D set (no three.js import there).
 */

/** Killers tracked across moves by Sprite identity (`Sprite.id`, stable across `syncTo`). */
const trail = new BloodTrail();

const MOVE_MS = 420;
const KILL_MS = 460;
const BLOOD_TINT = 0.85;

/** Landing squash on the killer. */
function slam(p: Sprite, ctx: Fx2DContext): Promise<void> {
  return ctx.anim
    .tween(
      240,
      (t) => {
        const k = Math.sin(t * Math.PI);
        p.sx = 1 + 0.18 * k;
        p.sy = 1 - 0.3 * k;
      },
      ease.outQuad,
    )
    .then(() => {
      p.sx = p.sy = 1;
    });
}

/** Mark a killer bloody; idempotent so re-killing before the trail is consumed doesn't over-stack. */
function bloody(p: Sprite): void {
  if (p.stain < BLOOD_TINT) p.stain = BLOOD_TINT;
  trail.markKill(p.id);
}

/** Decal footprints along the killer's slide, timed with the move. */
function footprints(from: P2, to: P2, ms: number, ctx: Fx2DContext): Promise<void> {
  const marks = footprintSteps(from, to).map((s) =>
    ctx.anim.wait(s.t * ms).then(() => ctx.decals.splat(s.at, 0.045 + Math.random() * 0.02, BLOOD[Math.floor(Math.random() * BLOOD.length)], { drops: 1, alpha: 0.55 })),
  );
  return Promise.all(marks).then(() => undefined);
}

/**
 * Shatter a piece into persistent gore, blasted away from `origin`. Takes ownership of `p`:
 * releases it from the board, reads its position for the burst centre, then discards it.
 */
function shatter(p: Sprite, origin: P2, power: number, ctx: Fx2DContext): void {
  const anatomy = ctx.settings().realisticAnatomy;
  ctx.pieces.release(p);
  const center = p.pos;
  for (const b of shatterBursts(center, origin, power, anatomy)) ctx.particles.burst(b);
  ctx.decals.splat(center, anatomy ? 0.36 : 0.24, BLOOD[0], { drops: anatomy ? 10 : 6, alpha: 0.85 });
  ctx.pieces.discard(p);
  trail.consumeMove(p.id); // a bloody piece that dies before its trail move leaves no dangling flag
  ctx.sfx.play('crunch');
  ctx.sfx.play('splat', anatomy ? 1.3 : 1);
  ctx.view.shake(anatomy ? 0.28 : 0.16);
  if (anatomy) {
    ctx.view.bump(3);
    void ctx.anim.wait(140).then(() => ctx.sfx.play('squish'));
  }
}

/** Point behind the victim on the attacker→victim line, so the blast carries debris onward. */
function attackOrigin(from: P2, victim: P2): P2 {
  const dx = victim.x - from.x;
  const dy = victim.y - from.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) return { x: victim.x, y: victim.y - 0.6 };
  return { x: victim.x - (dx / len) * 0.6, y: victim.y - (dy / len) * 0.6 };
}

export const gore2d: Fx2D = {
  id: 'gore',

  async play(m: Move2D, ctx: Fx2DContext) {
    // a faded mark (gore cleanup) leaves no trail
    const wasBloody = trail.consumeMove(m.mover.id) && m.mover.stain > 0;
    const ms = m.victim ? KILL_MS : MOVE_MS;
    const moving = [slide2d(m.mover, m.from, m.to, ctx, ms, m.victim ? 0.5 : 0.3)];
    if (m.rook) moving.push(slide2d(m.rook.piece, m.rook.piece.pos, m.rook.to, ctx, MOVE_MS, 0.35));
    if (wasBloody) moving.push(footprints(m.from, m.to, ms, ctx));
    ctx.sfx.play(m.rook ? 'castle' : 'move');
    await Promise.all(moving);

    if (!m.victim) {
      if (wasBloody) m.mover.stain = 0; // footprints left; the trail runs out here
      return;
    }
    const origin = attackOrigin(m.from, m.victim.pos);
    shatter(m.victim, origin, 3.5, ctx);
    bloody(m.mover);
    await slam(m.mover, ctx);
  },

  async destroy(p, cause, ctx) {
    shatter(p, cause, 5, ctx);
    ctx.sfx.play('explosion', 0.6);
    await ctx.anim.wait(120);
  },

  async reject(piece, at, home, ctx) {
    if (piece.stain > 0) ctx.decals.smear(at, home, 0.035, BLOOD[1], 0.45);
    await returnHome2d(piece, home, ctx, 260);
  },

  reset(ctx) {
    trail.clear();
    for (const s of ctx.pieces.drawn()) s.stain = 0;
    ctx.decals.clear();
    ctx.particles.clear();
  },
};
