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
}

export interface Arrow {
  from: Square;
  to: Square;
  color: number;
  opacity?: number;
}

export class BoardView {
  readonly group = new Group();
  private squares: Mesh<PlaneGeometry, MeshBasicMaterial>[] = [];
  private dots: InstancedMesh;
  private rings: InstancedMesh;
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
    const dotGeo = new CircleGeometry(0.16, 24);
    dotGeo.rotateX(-Math.PI / 2);
    const ringGeo = new RingGeometry(0.38, 0.48, 32);
    ringGeo.rotateX(-Math.PI / 2);
    const markMat = new MeshBasicMaterial({ color: 0x9fffb0, transparent: true, opacity: 0.55, depthWrite: false });
    this.dots = new InstancedMesh(dotGeo, markMat, 64);
    this.rings = new InstancedMesh(ringGeo, markMat, 64);
    this.dots.count = 0;
    this.rings.count = 0;
    this.group.add(this.dots, this.rings, this.arrows);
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
    tint(h.selected, 0x4ade80, 0.45);
    tint(h.check, 0xff2030, 0.6);
    const caps = new Set(h.captureDests ?? []);
    const o = new Object3D();
    let d = 0;
    let r = 0;
    for (const sq of h.dests ?? []) {
      squareToWorld(sq, o.position).setY(Y + 0.004);
      o.updateMatrix();
      if (caps.has(sq)) this.rings.setMatrixAt(r++, o.matrix);
      else this.dots.setMatrixAt(d++, o.matrix);
    }
    this.dots.count = d;
    this.rings.count = r;
    this.dots.instanceMatrix.needsUpdate = true;
    this.rings.instanceMatrix.needsUpdate = true;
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
