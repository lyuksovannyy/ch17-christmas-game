import {
  CircleGeometry,
  DoubleSide,
  ExtrudeGeometry,
  Group,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  Plane,
  PlaneGeometry,
  Raycaster,
  RingGeometry,
  Shape,
  Vector2,
  Vector3,
  type Camera,
} from 'three';
import type { Square } from 'chessops/types';
import { animator } from './anim';
import { squareToWorld, worldToSquare } from './coords';
import { MODEL_BOARD_TOP, MODEL_SQUARE } from './pieces';

const Y = 0.012;

export interface Highlights {
  selected?: Square;
  dests?: Square[];
  /** dests that capture something (ring instead of dot) */
  captureDests?: Square[];
  lastMove?: [Square, Square];
  check?: Square;
  /** square under a dragged piece; green when it is a legal drop, red otherwise */
  hover?: { square: Square; legal: boolean };
}

/**
 * Move markers are two stacked layers: a dark outline for contrast on light squares
 * and a bright, untone-mapped core that glows (bloom) on dark squares.
 */
class MarkerLayer {
  readonly outline: InstancedMesh;
  readonly core: InstancedMesh<RingGeometry | CircleGeometry, MeshBasicMaterial>;

  constructor(outlineGeo: RingGeometry | CircleGeometry, coreGeo: RingGeometry | CircleGeometry, color: number) {
    const outlineMat = new MeshBasicMaterial({ color: 0x041a0b, transparent: true, opacity: 0.8, depthWrite: false });
    const coreMat = new MeshBasicMaterial({ color, transparent: true, opacity: 0.95, depthWrite: false, toneMapped: false });
    this.outline = new InstancedMesh(outlineGeo, outlineMat, 64);
    this.core = new InstancedMesh(coreGeo, coreMat, 64);
    this.outline.renderOrder = 3;
    this.core.renderOrder = 4;
    this.set([]);
  }

  set(matrices: Object3D[]): void {
    for (const mesh of [this.outline, this.core]) {
      matrices.forEach((o, i) => mesh.setMatrixAt(i, o.matrix));
      mesh.count = matrices.length;
      mesh.instanceMatrix.needsUpdate = true;
    }
  }
}

const flat = <T extends RingGeometry | CircleGeometry>(g: T): T => {
  g.rotateX(-Math.PI / 2);
  return g;
};

export interface Arrow {
  from: Square;
  to: Square;
  color: number;
  opacity?: number;
}

export class BoardView {
  readonly group = new Group();
  private squares: Mesh<PlaneGeometry, MeshBasicMaterial>[] = [];
  private dots: MarkerLayer;
  private rings: MarkerLayer;
  private arrows = new Group();
  private raycaster = new Raycaster();
  private plane = new Plane(new Vector3(0, 1, 0), 0);
  private tmp = new Vector3();

  constructor(gltfScene: Object3D) {
    const board = gltfScene.getObjectByName('board');
    if (!board) throw new Error('chess model missing board');
    const model = board.clone();
    model.scale.setScalar(1 / MODEL_SQUARE);
    model.position.y = -MODEL_BOARD_TOP / MODEL_SQUARE;
    model.traverse((o) => {
      if (o instanceof Mesh) o.receiveShadow = true;
    });
    this.group.add(model);

    const geo = new PlaneGeometry(1, 1);
    geo.rotateX(-Math.PI / 2);
    for (let sq = 0; sq < 64; sq++) {
      const m = new Mesh(geo, new MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
      squareToWorld(sq, m.position).setY(Y);
      m.visible = false;
      this.squares.push(m);
      this.group.add(m);
    }
    this.dots = new MarkerLayer(flat(new CircleGeometry(0.27, 32)), flat(new CircleGeometry(0.2, 32)), 0x2bff6a);
    this.rings = new MarkerLayer(flat(new RingGeometry(0.33, 0.5, 40)), flat(new RingGeometry(0.37, 0.46, 40)), 0xff4040);
    this.group.add(this.dots.outline, this.dots.core, this.rings.outline, this.rings.core, this.arrows);
    // gentle pulse so markers catch the eye on any square colour
    animator.every((_dt, time) => {
      const k = 0.5 + 0.5 * Math.sin(time * 5);
      this.dots.core.material.opacity = 0.75 + 0.25 * k;
      this.rings.core.material.opacity = 0.75 + 0.25 * k;
    });
  }

  setHighlights(h: Highlights): void {
    for (const m of this.squares) m.visible = false;
    const tint = (sq: Square | undefined, color: number, opacity: number) => {
      if (sq === undefined) return;
      const m = this.squares[sq];
      m.material.color.setHex(color);
      m.material.opacity = opacity;
      m.visible = true;
    };
    if (h.lastMove) {
      tint(h.lastMove[0], 0xffd54a, 0.28);
      tint(h.lastMove[1], 0xffd54a, 0.38);
    }
    tint(h.selected, 0x22c55e, 0.55);
    tint(h.check, 0xff2030, 0.6);
    if (h.hover) tint(h.hover.square, h.hover.legal ? 0x2bff6a : 0xff3030, h.hover.legal ? 0.5 : 0.35);
    const caps = new Set(h.captureDests ?? []);
    const dots: Object3D[] = [];
    const rings: Object3D[] = [];
    for (const sq of h.dests ?? []) {
      const o = new Object3D();
      squareToWorld(sq, o.position).setY(Y + 0.004);
      o.updateMatrix();
      (caps.has(sq) ? rings : dots).push(o);
    }
    this.dots.set(dots);
    this.rings.set(rings);
  }

  /** Point on the horizontal plane y = 0 under a pointer, or undefined if the ray misses it. */
  pointAt(ndc: Vector2, camera: Camera, out = new Vector3()): Vector3 | undefined {
    this.raycaster.setFromCamera(ndc, camera);
    return this.raycaster.ray.intersectPlane(this.plane, out) ?? undefined;
  }

  setArrows(list: Arrow[]): void {
    for (const c of [...this.arrows.children]) {
      c.removeFromParent();
      if (c instanceof Mesh) {
        c.geometry.dispose();
        (c.material as MeshBasicMaterial).dispose();
      }
    }
    for (const a of list) this.arrows.add(arrowMesh(a));
  }

  /** Square under a pointer position in normalized device coordinates. */
  pick(ndc: Vector2, camera: Camera): Square | undefined {
    this.raycaster.setFromCamera(ndc, camera);
    const hit = this.raycaster.ray.intersectPlane(this.plane, this.tmp);
    return hit ? worldToSquare(hit.x, hit.z) : undefined;
  }
}

function arrowMesh(a: Arrow): Mesh {
  const from = squareToWorld(a.from);
  const to = squareToWorld(a.to);
  const len = from.distanceTo(to);
  const head = 0.42;
  const w = 0.12;
  const s = new Shape();
  s.moveTo(-w, 0);
  s.lineTo(-w, len - head);
  s.lineTo(-w * 2.6, len - head);
  s.lineTo(0, len);
  s.lineTo(w * 2.6, len - head);
  s.lineTo(w, len - head);
  s.lineTo(w, 0);
  s.closePath();
  const geo = new ExtrudeGeometry(s, { depth: 0.02, bevelEnabled: false });
  geo.rotateX(Math.PI / 2);
  const mesh = new Mesh(
    geo,
    new MeshBasicMaterial({ color: a.color, transparent: true, opacity: a.opacity ?? 0.8, depthWrite: false, side: DoubleSide }),
  );
  mesh.position.set(from.x, Y + 0.03, from.z);
  // shape points along +y before rotation => +z after; rotate toward target
  mesh.rotation.y = Math.atan2(to.x - from.x, to.z - from.z);
  mesh.renderOrder = 5;
  return mesh;
}
