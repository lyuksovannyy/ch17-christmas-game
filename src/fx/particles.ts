import {
  AdditiveBlending,
  Color,
  DynamicDrawUsage,
  IcosahedronGeometry,
  InstancedMesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  Vector3,
  type BufferGeometry,
  type Material,
  type Scene,
} from 'three';
import type { Animator } from '../scene/anim';

/** Pooled instanced particle system with simple gravity + floor bounce. */

export interface BurstOpts {
  at: Vector3;
  count: number;
  color: number | number[];
  speed?: number;
  /** upward bias added to velocity.y */
  up?: number;
  size?: number;
  life?: number;
  gravity?: number;
  /** stick to the floor (y = 0) instead of bouncing */
  sticky?: boolean;
  spread?: number;
  glow?: boolean;
}

interface P {
  pos: Vector3;
  vel: Vector3;
  life: number;
  max: number;
  size: number;
  gravity: number;
  sticky: boolean;
  color: Color;
  spin: number;
}

class Pool {
  readonly mesh: InstancedMesh;
  private ps: P[] = [];
  private dummy = new Object3D();

  constructor(geo: BufferGeometry, mat: Material, readonly cap: number) {
    this.mesh = new InstancedMesh(geo, mat, cap);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.setColorAt(0, new Color());
  }

  add(p: P): void {
    if (this.ps.length >= this.cap) this.ps.shift();
    this.ps.push(p);
  }

  update(dt: number): void {
    const alive: P[] = [];
    for (const p of this.ps) {
      p.life -= dt;
      if (p.life <= 0) continue;
      p.vel.y -= p.gravity * dt;
      p.pos.addScaledVector(p.vel, dt);
      if (p.pos.y < 0.01) {
        p.pos.y = 0.01;
        if (p.sticky) p.vel.set(0, 0, 0);
        else {
          p.vel.y *= -0.35;
          p.vel.x *= 0.7;
          p.vel.z *= 0.7;
        }
      }
      alive.push(p);
    }
    this.ps = alive;
    this.ps.forEach((p, i) => {
      const k = Math.min(1, (p.life / p.max) * 3);
      this.dummy.position.copy(p.pos);
      this.dummy.rotation.set(p.spin * p.life, p.spin * p.life * 0.7, 0);
      this.dummy.scale.setScalar(p.size * k);
      if (p.sticky && p.vel.lengthSq() === 0) this.dummy.scale.y *= 0.25;
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
      this.mesh.setColorAt(i, p.color);
    });
    this.mesh.count = this.ps.length;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  clear(): void {
    this.ps = [];
    this.mesh.count = 0;
  }
}

export class Particles {
  private solid: Pool;
  private glow: Pool;

  constructor(scene: Scene, anim: Animator) {
    const geo = new IcosahedronGeometry(1, 0);
    this.solid = new Pool(geo, new MeshStandardMaterial({ roughness: 0.6 }), 1500);
    this.glow = new Pool(
      geo,
      new MeshBasicMaterial({ blending: AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false }),
      800,
    );
    this.solid.mesh.castShadow = true;
    scene.add(this.solid.mesh, this.glow.mesh);
    anim.every((dt) => {
      this.solid.update(dt);
      this.glow.update(dt);
    });
  }

  burst(o: BurstOpts): void {
    const colors = Array.isArray(o.color) ? o.color : [o.color];
    const pool = o.glow ? this.glow : this.solid;
    const speed = o.speed ?? 3;
    const spread = o.spread ?? 0.15;
    for (let i = 0; i < o.count; i++) {
      const dir = new Vector3(Math.random() - 0.5, Math.random() - 0.2, Math.random() - 0.5).normalize();
      const life = (o.life ?? 1.2) * (0.6 + Math.random() * 0.6);
      pool.add({
        pos: o.at.clone().add(new Vector3((Math.random() - 0.5) * spread, Math.random() * spread, (Math.random() - 0.5) * spread)),
        vel: dir.multiplyScalar(speed * (0.4 + Math.random())).add(new Vector3(0, o.up ?? 2, 0)),
        life,
        max: life,
        size: (o.size ?? 0.06) * (0.5 + Math.random()),
        gravity: o.gravity ?? 9.8,
        sticky: o.sticky ?? false,
        color: new Color(colors[i % colors.length]),
        spin: (Math.random() - 0.5) * 20,
      });
    }
  }

  clear(): void {
    this.solid.clear();
    this.glow.clear();
  }
}
