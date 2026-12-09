import { Mesh, MeshStandardMaterial, Vector3, type BufferGeometry, type MeshStandardMaterialParameters, type Object3D } from 'three';
import type { SfxName } from '../../audio/sfx';
import type { MoveAnim, FxContext } from '../FxSet';
import { arc, ease, lerp, type Ease } from '../../scene/anim';
import type { PieceView } from '../../scene/pieces';
import { flatDir, squashXZ } from './math';

/** Per-role animation pair. `move` also drives castling rooks; `kill` must leave the victim gone. */
export interface RoleFx {
  move(p: PieceView, from: Vector3, to: Vector3, ctx: FxContext): Promise<void>;
  kill(m: MoveAnim, victim: PieceView, ctx: FxContext): Promise<void>;
}

export const SNOW = [0xffffff, 0xe8f4ff, 0xd6e8ff];
export const SMOKE = [0x6b6b6b, 0x8c8c8c, 0x4a4a4a];
export const SPARKLE = [0xffd54a, 0xfff3b0, 0xffffff];
export const CONFETTI = [0xff3b3b, 0x2ecc71, 0xffd700, 0x3498db, 0xff66cc, 0xffffff];

// ---------- lifetime registry (everything `reset` must clean) ----------

const props = new Set<Object3D>();
const stoppers = new Set<() => void>();
const doomed = new Set<PieceView>();

function disposeTree(root: Object3D): void {
  root.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    o.geometry.dispose();
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) m.dispose();
  });
}

/** Add an fx-owned object (fresh geometry + material) to the scene or a parent; `dropProp` disposes it. */
export function addProp<T extends Object3D>(ctx: FxContext, obj: T, parent: Object3D = ctx.stage.scene): T {
  parent.add(obj);
  props.add(obj);
  return obj;
}

export function dropProp(obj: Object3D): void {
  if (!props.delete(obj)) return;
  obj.removeFromParent();
  disposeTree(obj);
}

/** Fresh mesh with its own material (props never share materials, so disposal is trivial). */
export function part(geo: BufferGeometry, color: number, extra: MeshStandardMaterialParameters = {}): Mesh<BufferGeometry, MeshStandardMaterial> {
  const m = new Mesh(geo, new MeshStandardMaterial({ color, roughness: 0.55, ...extra }));
  m.castShadow = true;
  return m;
}

/** Take the victim off the board state while fx keep animating it. */
export function doom(ctx: FxContext, v: PieceView): void {
  ctx.pieces.release(v);
  doomed.add(v);
}

/** Final removal of a doomed piece. */
export function bury(ctx: FxContext, v: PieceView): void {
  doomed.delete(v);
  ctx.pieces.discard(v);
}

/** Run `fn` every `everyMs` (animator time) until the returned stop function is called. */
export function every(ctx: FxContext, everyMs: number, fn: () => void): () => void {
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
export async function withTrail(ctx: FxContext, everyMs: number, emit: () => void, run: Promise<void>): Promise<void> {
  const stop = every(ctx, everyMs, emit);
  try {
    await run;
  } finally {
    stop();
  }
}

export function resetAll(ctx: FxContext): void {
  for (const stop of [...stoppers]) stop();
  for (const p of [...props]) dropProp(p);
  for (const v of [...doomed]) bury(ctx, v);
}

// ---------- transforms ----------

const AXIS = new Vector3();

/** Tip `o` toward the board-plane vector (x, z); its length is the angle in radians. Overrides rotation. */
export function tilt(o: Object3D, x: number, z: number): void {
  const a = Math.hypot(x, z);
  if (a < 1e-6) o.quaternion.identity();
  else o.quaternion.setFromAxisAngle(AXIS.set(z / a, 0, -x / a), a);
}

export function setSquash(p: PieceView, y: number): void {
  const xz = squashXZ(y);
  p.body.scale.set(xz, y, xz);
}

export function squashTo(p: PieceView, ctx: FxContext, y: number, ms: number, e: Ease = ease.outQuad): Promise<void> {
  const y0 = p.body.scale.y;
  return ctx.anim.tween(ms, (t) => setSquash(p, lerp(y0, y, t)), e);
}

/** Jelly wobble back to scale 1. */
export const springBack = (p: PieceView, ctx: FxContext, ms = 300): Promise<void> => squashTo(p, ctx, 1, ms, ease.outElastic);

/** Final rest pose at `to` (does not use pieces.rest: view.square is still the old square here). */
export function settle(p: PieceView, to: Vector3): void {
  p.root.position.set(to.x, 0, to.z);
  p.root.rotation.set(0, 0, 0);
  p.root.scale.set(1, 1, 1);
  p.body.position.set(0, 0, 0);
  p.body.rotation.set(0, 0, 0);
  p.body.scale.set(1, 1, 1);
}

export const lerpV = (a: Vector3, b: Vector3, t: number, out = new Vector3()): Vector3 => out.lerpVectors(a, b, t);

// ---------- motions ----------

export interface LeapOpts {
  h?: number;
  ms?: number;
  /** body yaw spin (radians, multiple of 2π) during flight */
  spin?: number;
}

/** Ballistic flight a → b (y included) with stretch at takeoff and fall. */
export async function leap(p: PieceView, ctx: FxContext, a: Vector3, b: Vector3, o: LeapOpts = {}): Promise<void> {
  const { h = 0.8, ms = 420, spin = 0 } = o;
  await ctx.anim.tween(
    ms,
    (t) => {
      p.root.position.set(lerp(a.x, b.x, t), lerp(a.y, b.y, t) + arc(t, h), lerp(a.z, b.z, t));
      setSquash(p, 1 + 0.25 * Math.abs(Math.cos(Math.PI * t)));
      p.body.rotation.y = spin * t;
    },
    ease.linear,
  );
  p.body.rotation.y = 0;
}

/** Anticipation crouch → leap → landing squash → jelly. */
export async function hopTo(p: PieceView, ctx: FxContext, a: Vector3, b: Vector3, o: LeapOpts & { sfx?: SfxName } = {}): Promise<void> {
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
  /** side-to-side tip angle */
  tilt: number;
  /** squash depth before each step */
  squash: number;
}

/** Rocking step-hops from a → b on the board. */
export async function waddle(p: PieceView, ctx: FxContext, a: Vector3, b: Vector3, o: WaddleOpts): Promise<void> {
  const dir = flatDir(a, b);
  const s0 = new Vector3();
  const s1 = new Vector3();
  for (let i = 0; i < o.steps; i++) {
    lerpV(a, b, i / o.steps, s0);
    lerpV(a, b, (i + 1) / o.steps, s1);
    const side = i % 2 ? 1 : -1;
    await squashTo(p, ctx, o.squash, o.stepMs * 0.25);
    await ctx.anim.tween(
      o.stepMs,
      (t) => {
        p.root.position.set(lerp(s0.x, s1.x, t), arc(t, o.h), lerp(s0.z, s1.z, t));
        const k = side * o.tilt * Math.sin(Math.PI * t);
        tilt(p.body, dir.z * k, -dir.x * k);
        setSquash(p, lerp(1.1, 1, t));
      },
      ease.linear,
    );
  }
  await springBack(p, ctx, 260);
}

// ---------- victim fates ----------

/** Snowy poof + discard. */
export function poofAway(ctx: FxContext, v: PieceView, colors: number[] = SNOW): void {
  ctx.particles.burst({ at: v.root.position.clone().setY(0.25), count: 26, color: colors, speed: 2.2, up: 1.5, size: 0.07 });
  ctx.sfx.play('poof');
  bury(ctx, v);
}

/** Pancake the victim (non volume-preserving, it's a cartoon). */
export function flatten(v: PieceView, ctx: FxContext, y: number, xz: number, ms: number): Promise<void> {
  return ctx.anim.tween(ms, (t) => v.body.scale.set(lerp(1, xz, t), lerp(1, y, t), lerp(1, xz, t)), ease.outQuad);
}
