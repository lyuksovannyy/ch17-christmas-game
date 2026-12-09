import {
  CircleGeometry,
  Color,
  DynamicDrawUsage,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
  type BufferGeometry,
  type Scene,
} from 'three';
import { ease, type Animator } from '../../scene/anim';

export const BLOOD_COLORS = [0x5c0008, 0x7a0a12, 0x8f0f1a, 0x4a0006];

export type DecalKind = 'pool' | 'splat';

export interface Stamp {
  x: number;
  z: number;
  /** radius along local x / local z (world units) */
  sx: number;
  sz?: number;
  /** rotation about +y */
  angle?: number;
  /** grow from nothing over this many ms (pools spreading) */
  growMs?: number;
}

const DECAL_Y = 0.005;
const Y_AXIS = new Vector3(0, 1, 0);

/** Flat blob in the XZ plane with a noisy rim; `spikes` alternates rim radius for a splash look. */
function blobGeometry(spikes: boolean): BufferGeometry {
  const seg = spikes ? 28 : 22;
  const g = new CircleGeometry(1, seg);
  const p = g.getAttribute('position');
  for (let i = 1; i < p.count; i++) {
    const r = spikes ? (i % 2 ? 1.25 + Math.random() * 0.4 : 0.55 + Math.random() * 0.15) : 0.78 + Math.random() * 0.3;
    p.setXY(i, p.getX(i) * r, p.getY(i) * r);
  }
  g.rotateX(-Math.PI / 2);
  return g;
}

/** Ring buffer of blood decals on the board: oldest are recycled past `cap`. One draw call per kind. */
class DecalPool {
  readonly mesh: InstancedMesh;
  private next = 0;
  private gen: Uint32Array;
  private m = new Matrix4();
  private q = new Quaternion();
  private p = new Vector3();
  private s = new Vector3();

  constructor(
    geo: BufferGeometry,
    mat: MeshStandardMaterial,
    private readonly cap: number,
  ) {
    this.mesh = new InstancedMesh(geo, mat, cap);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.setColorAt(0, new Color());
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.gen = new Uint32Array(cap);
  }

  stamp(o: Stamp, anim: Animator): void {
    const i = this.next;
    this.next = (this.next + 1) % this.cap;
    this.mesh.count = Math.max(this.mesh.count, i + 1);
    const gen = ++this.gen[i];
    this.mesh.setColorAt(i, new Color(BLOOD_COLORS[Math.floor(Math.random() * BLOOD_COLORS.length)]));
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.q.setFromAxisAngle(Y_AXIS, o.angle ?? Math.random() * Math.PI * 2);
    // tiny per-slot lift keeps later decals stable over earlier ones
    this.p.set(o.x, DECAL_Y + (i % 16) * 0.0002, o.z);
    const write = (k: number) => {
      if (this.gen[i] !== gen) return;
      this.s.set(o.sx * k, 1, (o.sz ?? o.sx) * k);
      this.mesh.setMatrixAt(i, this.m.compose(this.p, this.q, this.s));
      this.mesh.instanceMatrix.needsUpdate = true;
    };
    if (o.growMs) void anim.tween(o.growMs, (t) => write(Math.max(0.001, t)), ease.outCubic);
    else write(1);
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.dispose();
  }
}

export class DecalLayer {
  private readonly mat = new MeshStandardMaterial({
    roughness: 0.18,
    metalness: 0.1,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  private readonly pools: Record<DecalKind, DecalPool>;

  constructor(
    scene: Scene,
    private readonly anim: Animator,
    cap = 384,
  ) {
    this.pools = { pool: new DecalPool(blobGeometry(false), this.mat, cap), splat: new DecalPool(blobGeometry(true), this.mat, cap) };
    scene.add(this.pools.pool.mesh, this.pools.splat.mesh);
  }

  stamp(kind: DecalKind, o: Stamp): void {
    this.pools[kind].stamp(o, this.anim);
  }

  dispose(): void {
    this.pools.pool.dispose();
    this.pools.splat.dispose();
    this.mat.dispose();
  }
}
