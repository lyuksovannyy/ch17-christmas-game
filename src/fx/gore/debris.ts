import { Group, Mesh, Vector3, type BufferGeometry, type Material, type Object3D, type Scene } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Animator } from '../../scene/anim';
import { fadeAlpha } from '../../view/fade';

/** Rigid-ish debris (chunks, innards, hats) with gravity, floor bounce, friction and sleep. */

const GRAVITY = 14;
const MAX_DT = 1 / 30;
const MAX_AGE = 6;

export interface BodyOpts {
  vel: Vector3;
  /** floor contact distance from the object's origin */
  radius: number;
  spin?: Vector3;
  /** squashes on impact (organs) */
  soft?: boolean;
}

interface Body extends Required<BodyOpts> {
  obj: Object3D;
  base: Vector3;
  squash: number;
  age: number;
  still: number;
}

export type ImpactFn = (at: Vector3, speed: number) => void;

/** Velocity pushing `at` away from `origin`, with an upward kick and jitter. */
export function blastVelocity(at: Vector3, origin: Vector3, power: number): Vector3 {
  const v = at.clone().sub(origin);
  if (v.lengthSq() < 1e-6) v.set(Math.random() - 0.5, 1, Math.random() - 0.5);
  v.normalize().multiplyScalar(power * (0.6 + Math.random() * 0.8));
  v.x += (Math.random() - 0.5) * power * 0.4;
  v.z += (Math.random() - 0.5) * power * 0.4;
  v.y += 2 + Math.random() * 2.5;
  return v;
}

const randomSpin = (k: number) => new Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(k);

/** Everything left by one death. Owns `geos` / `mats` it is given. */
export class Corpse {
  readonly root = new Group();
  /** animator time it was spawned, for gore cleanup */
  born = 0;
  readonly geos = new Set<BufferGeometry>();
  readonly mats = new Set<Material>();
  bodies: Body[] = [];

  /** Add `obj` (already in world space) as a physics body. */
  add(obj: Object3D, o: BodyOpts): void {
    this.root.attach(obj);
    this.bodies.push({
      obj,
      vel: o.vel,
      radius: o.radius,
      spin: o.spin ?? randomSpin(14),
      soft: o.soft ?? false,
      base: obj.scale.clone(),
      squash: 0,
      age: 0,
      still: 0,
    });
  }

  /** Step physics; returns true while anything still moves. */
  step(dt: number, onImpact: ImpactFn): boolean {
    let moving = false;
    for (const b of this.bodies) {
      if (b.still < 0) continue;
      moving = true;
      const p = b.obj.position;
      b.age += dt;
      b.vel.y -= GRAVITY * dt;
      p.addScaledVector(b.vel, dt);
      b.obj.rotation.x += b.spin.x * dt;
      b.obj.rotation.y += b.spin.y * dt;
      b.obj.rotation.z += b.spin.z * dt;
      if (p.y <= b.radius) {
        p.y = b.radius;
        const impact = -b.vel.y;
        if (impact > 1.5) {
          onImpact(p, impact);
          b.vel.y = impact * (b.soft ? 0.12 : 0.3);
          b.vel.x *= 0.6;
          b.vel.z *= 0.6;
          b.spin.multiplyScalar(0.55);
          b.squash = 1;
        } else {
          b.vel.y = 0;
          const f = Math.max(0, 1 - 6 * dt);
          b.vel.x *= f;
          b.vel.z *= f;
          b.spin.multiplyScalar(f);
        }
        const calm = b.vel.lengthSq() < 0.02 && b.spin.lengthSq() < 0.3;
        b.still = calm ? b.still + dt : 0;
      }
      if (b.soft) {
        b.squash = Math.max(0, b.squash - dt * 4);
        const k = b.squash;
        b.obj.scale.set(b.base.x * (1 + 0.35 * k), b.base.y * (1 - 0.5 * k), b.base.z * (1 + 0.35 * k));
      }
      if (b.still > 0.25 || b.age > MAX_AGE) {
        if (b.soft) b.obj.scale.set(b.base.x * 1.15, b.base.y * 0.7, b.base.z * 1.15);
        b.still = -1;
      }
    }
    return moving;
  }

  /** All bodies asleep: merge meshes per material into static meshes (one draw call each). */
  bake(): void {
    this.bodies = [];
    this.root.updateMatrixWorld(true);
    const byMat = new Map<Material, Mesh[]>();
    this.root.traverse((o) => {
      if (o instanceof Mesh && !Array.isArray(o.material)) {
        const mat = o.material as Material;
        byMat.set(mat, [...(byMat.get(mat) ?? []), o]);
      }
    });
    for (const [mat, meshes] of byMat) {
      if (meshes.length < 2) continue;
      const geo = mergeWorld(meshes);
      if (!geo) continue;
      for (const m of meshes) {
        m.removeFromParent();
        if (this.geos.delete(m.geometry)) m.geometry.dispose();
      }
      const merged = new Mesh(geo, mat);
      merged.castShadow = true;
      merged.receiveShadow = true;
      this.geos.add(geo);
      this.root.add(merged);
    }
    this.root.matrixAutoUpdate = false;
    this.root.traverse((o) => {
      o.matrixAutoUpdate = false;
      o.updateMatrix();
    });
    this.root.updateMatrixWorld(true);
  }

  dispose(): void {
    this.root.removeFromParent();
    for (const g of this.geos) g.dispose();
    for (const m of this.mats) m.dispose();
    this.geos.clear();
    this.mats.clear();
  }
}

/** Bake meshes into one world-space geometry, keeping only attributes they all share. */
function mergeWorld(meshes: Mesh[]): BufferGeometry | null {
  const geos = meshes.map((m) => {
    const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    g.applyMatrix4(m.matrixWorld);
    g.clearGroups();
    g.morphAttributes = {};
    return g;
  });
  const shared = Object.keys(geos[0].attributes).filter((n) => geos.every((g) => g.hasAttribute(n)));
  for (const g of geos) for (const n of Object.keys(g.attributes)) if (!shared.includes(n)) g.deleteAttribute(n);
  const merged = mergeGeometries(geos);
  for (const g of geos) g.dispose();
  return merged;
}

/** Persistent debris field: corpses never vanish until `dispose`; past `cap` the oldest is evicted. */
export class Debris {
  private corpses: Corpse[] = [];
  private active = new Set<Corpse>();
  private unsubscribe: (() => void) | undefined;
  private disposed = false;

  constructor(
    private readonly scene: Scene,
    private readonly anim: Animator,
    private readonly onImpact: ImpactFn,
    private readonly cap = 40,
  ) {}

  spawn(): Corpse {
    const c = new Corpse();
    c.born = this.anim.time;
    // a kill still in flight when the set was reset: let it animate detached, never add to the scene
    if (this.disposed) return c;
    this.scene.add(c.root);
    this.corpses.push(c);
    this.active.add(c);
    while (this.corpses.length > this.cap) {
      const old = this.corpses.shift()!;
      this.active.delete(old);
      old.dispose();
    }
    this.unsubscribe ??= this.anim.every((dt) => this.update(dt));
    return c;
  }

  private update(dt: number): boolean {
    const h = Math.min(dt, MAX_DT);
    for (const c of this.active)
      if (!c.step(h, this.onImpact)) {
        c.bake();
        this.active.delete(c);
      }
    if (this.active.size) return true;
    this.unsubscribe = undefined;
    return false;
  }

  /** Gore cleanup: corpses older than `hold` seconds sink into the board and fade, then are freed. */
  fade(now: number, hold: number): void {
    for (const c of [...this.corpses]) {
      const a = fadeAlpha(now - c.born, hold);
      if (a >= 1) continue;
      c.root.position.y = -(1 - a) * 0.45;
      for (const m of c.mats) {
        m.transparent = true;
        m.opacity = a;
      }
      if (a > 0) continue;
      this.corpses.splice(this.corpses.indexOf(c), 1);
      this.active.delete(c);
      c.dispose();
    }
  }

  dispose(): void {
    this.disposed = true;
    this.unsubscribe?.();
    this.unsubscribe = undefined;
    for (const c of this.corpses) c.dispose();
    this.corpses = [];
    this.active.clear();
  }
}
