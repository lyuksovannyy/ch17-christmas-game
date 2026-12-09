import {
  ConeGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  SphereGeometry,
  TorusGeometry,
  type BufferGeometry,
} from 'three';
import type { Board } from 'chessops/board';
import type { Color, Role, Square } from 'chessops/types';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { squareToWorld } from './coords';

/** Poly Haven chess set: metres per square (a1 centre sits at 3.5 squares). */
export const MODEL_SQUARE = 0.20260828733444214 / 3.5;
/** Model board top surface height in metres. */
export const MODEL_BOARD_TOP = 0.017392655834555626;
const S = 1 / MODEL_SQUARE;

/** Piece heights in world units (top of mesh), for placing hats / effects. */
export const PIECE_HEIGHT: Record<Role, number> = {
  pawn: 0.0537 * S,
  knight: 0.075 * S,
  bishop: 0.0858 * S,
  rook: 0.0605 * S,
  queen: 0.0905 * S,
  king: 0.095 * S,
};

let nextId = 1;

/**
 * root   -> board position + facing
 *  body  -> squash/stretch, pivot at the base (scale (1,1,1) = rest)
 *   mesh -> the glTF piece (scaled to world units)
 *   deco -> christmas accessories
 */
export interface PieceView {
  readonly id: number;
  color: Color;
  role: Role;
  square: Square;
  root: Group;
  body: Group;
  mesh: Mesh;
  /** per-piece material clone: fx may tint it freely */
  material: MeshStandardMaterial;
}

const hatMat = new MeshStandardMaterial({ color: 0xc8102e, roughness: 0.7 });
const furMat = new MeshStandardMaterial({ color: 0xd8dde6, roughness: 1 });
const leafMat = new MeshStandardMaterial({ color: 0x1d6b2c, roughness: 0.6 });
const berryMat = new MeshStandardMaterial({ color: 0xd4002a, roughness: 0.3, emissive: 0x330000 });
const scarfMat = new MeshStandardMaterial({ color: 0x0f7a3a, roughness: 0.8 });

function christmasDeco(role: Role): Object3D | undefined {
  const h = PIECE_HEIGHT[role];
  const g = new Group();
  switch (role) {
    case 'king': {
      const hat = new Mesh(new ConeGeometry(0.2, 0.5, 20), hatMat);
      hat.position.y = h + 0.2;
      hat.rotation.z = -0.35;
      const brim = new Mesh(new TorusGeometry(0.19, 0.06, 10, 24), furMat);
      brim.rotation.x = Math.PI / 2;
      brim.position.y = h - 0.03;
      const ball = new Mesh(new SphereGeometry(0.07, 12, 10), furMat);
      ball.position.set(0.17, h + 0.4, 0);
      g.add(hat, brim, ball);
      break;
    }
    case 'queen': {
      for (let i = 0; i < 3; i++) {
        const leaf = new Mesh(new SphereGeometry(0.09, 8, 6), leafMat);
        leaf.scale.set(1.6, 0.35, 0.8);
        const a = (i / 3) * Math.PI * 2;
        leaf.position.set(Math.cos(a) * 0.12, h - 0.02, Math.sin(a) * 0.12);
        leaf.rotation.y = -a;
        g.add(leaf);
      }
      for (let i = 0; i < 3; i++) {
        const b = new Mesh(new SphereGeometry(0.045, 10, 8), berryMat);
        b.position.set((i - 1) * 0.06, h + 0.04, (i % 2) * 0.05);
        g.add(b);
      }
      break;
    }
    case 'rook': {
      const snow = new Mesh(new CylinderGeometry(0.3, 0.33, 0.09, 20), furMat);
      snow.position.y = h + 0.02;
      g.add(snow);
      break;
    }
    case 'knight': {
      const scarf = new Mesh(new TorusGeometry(0.22, 0.06, 8, 24), scarfMat);
      scarf.rotation.x = Math.PI / 2;
      scarf.position.y = h * 0.52;
      const tail = new Mesh(new CylinderGeometry(0.05, 0.06, 0.35, 8), scarfMat);
      tail.position.set(0.18, h * 0.42, -0.1);
      tail.rotation.z = 0.4;
      g.add(scarf, tail);
      break;
    }
    case 'pawn': {
      const ball = new Mesh(new SphereGeometry(0.055, 10, 8), furMat);
      ball.position.y = h + 0.03;
      const cap = new Mesh(new ConeGeometry(0.11, 0.18, 14), hatMat);
      cap.position.y = h - 0.05;
      g.add(cap, ball);
      break;
    }
    default:
      return undefined;
  }
  g.traverse((o) => {
    if (o instanceof Mesh) o.castShadow = true;
  });
  return g;
}

export class PieceSet {
  readonly group = new Group();
  private protos = new Map<string, { geometry: BufferGeometry; material: MeshStandardMaterial }>();
  private bySquare = new Map<Square, PieceView>();

  constructor(gltfScene: Object3D) {
    // single-primitive nodes load as Mesh; multi-primitive ones (bishops) as Group of Meshes
    gltfScene.traverse((o) => {
      const m = /^piece_(\w+?)_(white|black)/.exec(o.name);
      if (!m) return;
      const key = `${m[2]}-${m[1]}`;
      if (this.protos.has(key)) return;
      const meshes = o instanceof Mesh ? [o] : o.children.filter((c): c is Mesh => c instanceof Mesh);
      if (!meshes.length) return;
      const geometry = meshes.length === 1 ? meshes[0].geometry : mergeGeometries(meshes.map((x) => x.geometry));
      this.protos.set(key, { geometry, material: meshes[0].material as MeshStandardMaterial });
    });
    for (const c of ['white', 'black'] as const)
      for (const r of ['pawn', 'knight', 'bishop', 'rook', 'queen', 'king'] as const)
        if (!this.protos.has(`${c}-${r}`)) throw new Error(`chess model missing ${c} ${r}`);
  }

  create(color: Color, role: Role, square: Square): PieceView {
    const proto = this.protos.get(`${color}-${role}`)!;
    const material = proto.material.clone();
    const mesh = new Mesh(proto.geometry, material);
    mesh.scale.setScalar(S);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const body = new Group();
    body.add(mesh);
    const deco = christmasDeco(role);
    if (deco) body.add(deco);
    const root = new Group();
    root.add(body);
    squareToWorld(square, root.position);
    const view: PieceView = { id: nextId++, color, role, square, root, body, mesh, material };
    root.userData.piece = view;
    this.group.add(root);
    this.bySquare.set(square, view);
    return view;
  }

  at(sq: Square): PieceView | undefined {
    return this.bySquare.get(sq);
  }

  all(): PieceView[] {
    return [...this.bySquare.values()];
  }

  /** Remove from board state and scene. */
  discard(view: PieceView): void {
    if (this.bySquare.get(view.square) === view) this.bySquare.delete(view.square);
    view.root.removeFromParent();
    view.material.dispose();
    view.root.traverse((o) => {
      if (o instanceof Mesh && o !== view.mesh) o.geometry.dispose();
    });
  }

  /** Detach from board state but keep it in the scene (fx still animating it). */
  release(view: PieceView): void {
    if (this.bySquare.get(view.square) === view) this.bySquare.delete(view.square);
  }

  /** Put a piece onto `square` in board state and snap its transform to rest. */
  place(view: PieceView, square: Square): void {
    if (this.bySquare.get(view.square) === view) this.bySquare.delete(view.square);
    view.square = square;
    this.bySquare.set(square, view);
    rest(view);
  }

  setRole(view: PieceView, role: Role): void {
    const sq = view.square;
    const color = view.color;
    this.discard(view);
    this.create(color, role, sq);
  }

  /** Reconcile visuals with a board (new game, analysis jumps, safety net after fx). */
  syncTo(board: Board): void {
    for (const [sq, view] of [...this.bySquare]) {
      const p = board.get(sq);
      if (!p || p.color !== view.color || p.role !== view.role) this.discard(view);
      else rest(view);
    }
    for (const [sq, p] of board) if (!this.bySquare.has(sq)) this.create(p.color, p.role, sq);
  }

  clear(): void {
    for (const v of [...this.bySquare.values()]) this.discard(v);
  }
}

/** Reset transform to standing still on its square. */
export function rest(view: PieceView): void {
  squareToWorld(view.square, view.root.position);
  view.root.rotation.set(0, 0, 0);
  view.root.scale.set(1, 1, 1);
  view.root.visible = true;
  view.body.position.set(0, 0, 0);
  view.body.rotation.set(0, 0, 0);
  view.body.scale.set(1, 1, 1);
  view.material.opacity = 1;
  view.material.transparent = false;
}
