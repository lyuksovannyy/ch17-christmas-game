import type { SfxName } from '../../../audio/sfx';
import { arc, ease, lerp, type Ease } from '../../../scene/anim';
import type { Fx2DContext, Move2D, Overlay } from '../types';
import type { P2, Sprite } from '../../sprites';
import { lerpP, squashXZ } from './math';
import { comicBubbleOverlay } from './props';

/** Shared 2D helpers for the cartoon set: lifetime registry, squash/leap/waddle motion, victim fates. */

/** Per-role animation pair. `move` also drives castling rooks; `kill` must leave the victim gone. */
export interface RoleFx {
  move(p: Sprite, from: P2, to: P2, ctx: Fx2DContext): Promise<void>;
  kill(m: Move2D, victim: Sprite, ctx: Fx2DContext): Promise<void>;
}

export const SNOW = ['#ffffff', '#e8f4ff', '#d6e8ff'];
export const SMOKE = ['#9a9a9a', '#bdbdbd', '#6b6b6b'];
export const SPARKLE = ['#ffd54a', '#fff3b0', '#ffffff'];
export const CONFETTI = ['#ff3b3b', '#2ecc71', '#ffd700', '#3498db', '#ff66cc', '#ffffff'];

// ---------- lifetime registry (everything `reset` must clean up) ----------

const removers = new Set<() => void>();
const stoppers = new Set<() => void>();
const doomed = new Set<Sprite>();

/** Screen-space prop, tracked so `resetAll2d` can remove it if play() never finishes. */
export function addOverlay(ctx: Fx2DContext, draw: Overlay, above = true): () => void {
  const remove = ctx.overlays.add(draw, above);
  const wrapped = (): void => {
    remove();
    removers.delete(wrapped);
  };
  removers.add(wrapped);
  return wrapped;
}

/** Take the victim off the board state while fx keep animating it. */
export function doom(ctx: Fx2DContext, v: Sprite): void {
  ctx.pieces.release(v);
  doomed.add(v);
}

/** Final removal of a doomed piece. */
export function bury(ctx: Fx2DContext, v: Sprite): void {
  doomed.delete(v);
  ctx.pieces.discard(v);
}

/** Run `fn` every `everyMs` (animator time) until the returned stop function is called. */
export function every(ctx: Fx2DContext, everyMs: number, fn: () => void): () => void {
  let acc = 0;
  const unsub = ctx.anim.every((dt) => {
    acc += dt * 1000;
    while (acc >= everyMs) {
      acc -= everyMs;
      fn();
    }
  });
  const stop = (): void => {
    unsub();
    stoppers.delete(stop);
  };
  stoppers.add(stop);
  return stop;
}

/** Run an animation with a particle trail that always stops. */
export async function withTrail(ctx: Fx2DContext, everyMs: number, emit: () => void, run: Promise<void>): Promise<void> {
  const stop = every(ctx, everyMs, emit);
  try {
    await run;
  } finally {
    stop();
  }
}

/** Remove every leftover overlay / doomed sprite / trail left by an interrupted animation. */
export function resetAll2d(ctx: Fx2DContext): void {
  for (const stop of [...stoppers]) stop();
  for (const remove of [...removers]) remove();
  for (const v of [...doomed]) bury(ctx, v);
}

// ---------- squash & stretch ----------

export function setSquash(p: Sprite, y: number): void {
  p.sy = y;
  p.sx = squashXZ(y);
}

export function squashTo(p: Sprite, ctx: Fx2DContext, y: number, ms: number, e: Ease = ease.outQuad): Promise<void> {
  const y0 = p.sy;
  return ctx.anim.tween(ms, (t) => setSquash(p, lerp(y0, y, t)), e);
}

/** Jelly wobble back to scale 1. */
export const springBack = (p: Sprite, ctx: Fx2DContext, ms = 300): Promise<void> => squashTo(p, ctx, 1, ms, ease.outElastic);

// ---------- motions ----------

export interface LeapOpts {
  h?: number;
  ms?: number;
  /** full body spins during flight */
  spin?: number;
}

/** Ballistic hop a → b with stretch at the apex. */
export async function leap(p: Sprite, ctx: Fx2DContext, a: P2, b: P2, o: LeapOpts = {}): Promise<void> {
  const { h = 0.8, ms = 420, spin = 0 } = o;
  p.lifted = true;
  await ctx.anim.tween(
    ms,
    (t) => {
      p.setPos(lerpP(a, b, t), arc(t, h));
      setSquash(p, 1 + 0.25 * Math.abs(Math.cos(Math.PI * t)));
      p.rot = spin * Math.PI * 2 * t;
    },
    ease.linear,
  );
  p.rot = 0;
  p.lifted = false;
}

/** Anticipation crouch → leap → landing squash → jelly. */
export async function hopTo(p: Sprite, ctx: Fx2DContext, a: P2, b: P2, o: LeapOpts & { sfx?: SfxName } = {}): Promise<void> {
  await squashTo(p, ctx, 0.68, 110);
  if (o.sfx) ctx.sfx.play(o.sfx);
  await leap(p, ctx, a, b, o);
  await squashTo(p, ctx, 0.62, 70);
  await springBack(p, ctx, 280);
}

export interface WaddleOpts {
  steps: number;
  stepMs: number;
  h: number;
  /** side-to-side rock angle */
  tilt: number;
  /** squash depth before each step */
  squash: number;
}

/** Rocking step-hops from a → b. */
export async function waddle(p: Sprite, ctx: Fx2DContext, a: P2, b: P2, o: WaddleOpts): Promise<void> {
  p.lifted = true;
  for (let i = 0; i < o.steps; i++) {
    const s0 = lerpP(a, b, i / o.steps);
    const s1 = lerpP(a, b, (i + 1) / o.steps);
    const side = i % 2 ? 1 : -1;
    await squashTo(p, ctx, o.squash, o.stepMs * 0.25);
    await ctx.anim.tween(
      o.stepMs,
      (t) => {
        p.setPos(lerpP(s0, s1, t), arc(t, o.h));
        p.rot = side * o.tilt * Math.sin(Math.PI * t);
        setSquash(p, lerp(1.1, 1, t));
      },
      ease.linear,
    );
  }
  p.rot = 0;
  p.lifted = false;
  await springBack(p, ctx, 260);
}

// ---------- victim fates ----------

/** Snowy poof + discard. */
export function poofAway(ctx: Fx2DContext, v: Sprite, colors: string[] = SNOW): void {
  ctx.particles.burst({ at: { ...v.pos, z: 0.25 }, count: 26, color: colors, speed: 2.2, up: 1.5, size: 0.07 });
  ctx.sfx.play('poof');
  bury(ctx, v);
}

/** Pancake the victim (not volume-preserving, it's a cartoon). */
export function flatten(v: Sprite, ctx: Fx2DContext, y: number, xz: number, ms: number): Promise<void> {
  const x0 = v.sx;
  const y0 = v.sy;
  return ctx.anim.tween(
    ms,
    (t) => {
      v.sx = lerp(x0, xz, t);
      v.sy = lerp(y0, y, t);
    },
    ease.outQuad,
  );
}

/** A short dust puff behind a moving piece, trailing opposite `dir`. */
export function dustPuff(ctx: Fx2DContext, at: P2, dir: P2): void {
  ctx.particles.burst({
    at: { x: at.x - dir.x * 0.4, y: at.y - dir.y * 0.4, z: 0.08 },
    count: 3,
    color: SMOKE,
    speed: 0.5,
    up: 0.6,
    gravity: -0.5,
    size: 0.08,
    life: 0.6,
  });
}

/** Pop a "POW!"-style comic bubble at a board position, then fade it away. */
export async function popBubble(ctx: Fx2DContext, at: P2, z: number, text: string, ms = 420): Promise<void> {
  const state = { pos: at, z, scale: 0, alpha: 1, text };
  const remove = addOverlay(ctx, comicBubbleOverlay(state));
  await ctx.anim.tween(ms * 0.3, (t) => (state.scale = ease.outBack(t)), ease.linear);
  await ctx.anim.wait(ms * 0.3);
  await ctx.anim.tween(
    ms * 0.4,
    (t) => {
      state.alpha = 1 - t;
      state.scale = 1 + t * 0.3;
    },
    ease.linear,
  );
  remove();
}
