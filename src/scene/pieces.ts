import {
  BackSide,
  ConeGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  SphereGeometry,
  TorusGeometry,
  BufferGeometry,
} from 'three';
import type { Board } from 'chessops/board';
import type { Color, Role, Square } from 'chessops/types';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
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

/** Outline colour by piece value, like loot rarity: pawns none, minors blue, rook purple, queen orange, king gold. */
export const OUTLINE_COLOR: Record<Role, number | undefined> = {
  pawn: undefined,
  knight: 0x3b8bff,
  bishop: 0x3b8bff,
  rook: 0xa64dff,
  queen: 0xff7a1a,
  king: 0xffb000,
};
/** Outline thickness in world units (1 = one square). */
const OUTLINE_WORLD = 0.03;
/** How far the hull sits behind the piece along the view ray (world units). */
const OUTLINE_DEPTH_PUSH = 0.12;

/** Welded copy with smooth normals, so the pushed-out hull has no cracks at hard edges. */
const hullCache = new WeakMap<BufferGeometry, BufferGeometry>();
function hullGeometry(src: BufferGeometry): BufferGeometry {
  let g = hullCache.get(src);
  if (!g) {
    const bare = new BufferGeometry();
    bare.setAttribute('position', src.getAttribute('position'));
    if (src.index) bare.setIndex(src.index);
    g = mergeVertices(bare, 1e-5);
    g.computeVertexNormals();
    hullCache.set(src, g);
  }
  return g;
}

/** Inverted hull: back faces pushed out along normals, drawn in a flat colour behind the piece. */
function makeOutline(geometry: BufferGeometry, color: number, piece: MeshStandardMaterial): Mesh {
  const mat = new MeshBasicMaterial({ color, side: BackSide, toneMapped: false, transparent: true });
  const thickness = OUTLINE_WORLD / S;
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <begin_vertex>', `#include <begin_vertex>\ntransformed += normalize(normal) * ${thickness.toFixed(6)};`)
      // slide the hull away along the view ray: same screen position, but behind the piece's own
      // surface, so only the silhouette shows (no inner lines at collars/overhangs)
      .replace(
        '#include <project_vertex>',
        `vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0);\nmvPosition.xyz += normalize(mvPosition.xyz) * ${OUTLINE_DEPTH_PUSH.toFixed(3)};\ngl_Position = projectionMatrix * mvPosition;`,
      );
  };
  const outline = new Mesh(hullGeometry(geometry), mat);
  outline.userData.outline = true;
  outline.raycast = () => undefined;
  // follow the piece's fades (fx fade the piece material)
  outline.onBeforeRender = () => {
    mat.opacity = piece.transparent ? piece.opacity : 1;
  };
  return outline;
}

/** Small Christmas accessories: kept compact so they never hide what the piece is. */
function christmasDeco(role: Role): Object3D | undefined {
  const h = PIECE_HEIGHT[role];
  const g = new Group();
  switch (role) {
    case 'king': {
      // little santa hat tucked behind the cross
      const hat = new Mesh(new ConeGeometry(0.1, 0.22, 16), hatMat);
      hat.position.set(0, h - 0.12, -0.06);
      hat.rotation.x = -0.5;
      const brim = new Mesh(new TorusGeometry(0.095, 0.028, 8, 20), furMat);
      brim.rotation.x = Math.PI / 2 - 0.5;
      brim.position.set(0, h - 0.22, -0.01);
      const ball = new Mesh(new SphereGeometry(0.035, 10, 8), furMat);
      ball.position.set(0, h - 0.03, -0.16);
      g.add(hat, brim, ball);
      break;
    }
    case 'queen': {
      for (let i = 0; i < 2; i++) {
        const leaf = new Mesh(new SphereGeometry(0.05, 8, 6), leafMat);
        leaf.scale.set(1.6, 0.35, 0.8);
        leaf.position.set((i ? 1 : -1) * 0.05, h * 0.62, 0.13);
        leaf.rotation.y = i ? 0.5 : -0.5;
        g.add(leaf);
      }
      const b = new Mesh(new SphereGeometry(0.03, 10, 8), berryMat);
      b.position.set(0, h * 0.62 + 0.02, 0.15);
      g.add(b);
      break;
    }
    case 'rook': {
      const snow = new Mesh(new CylinderGeometry(0.22, 0.24, 0.035, 20), furMat);
      snow.position.y = h - 0.01;
      g.add(snow);
      break;
    }
    case 'knight': {
      const scarf = new Mesh(new TorusGeometry(0.18, 0.035, 8, 24), scarfMat);
      scarf.rotation.x = Math.PI / 2;
      scarf.position.y = h * 0.45;
      g.add(scarf);
      break;
    }
    case 'pawn': {
      const cap = new Mesh(new ConeGeometry(0.065, 0.1, 12), hatMat);
      cap.position.y = h + 0.02;
      const ball = new Mesh(new SphereGeometry(0.025, 8, 6), furMat);
      ball.position.y = h + 0.08;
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
  /** hats/accessories and value outlines on new pieces (off in matchmaking) */
  decor = true;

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
    const oc = OUTLINE_COLOR[role];
    if (oc !== undefined && this.decor) mesh.add(makeOutline(proto.geometry, oc, material));
    const body = new Group();
    body.add(mesh);
    const deco = this.decor ? christmasDeco(role) : undefined;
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
      if (!(o instanceof Mesh)) return;
      if (o.userData.outline) (o.material as MeshBasicMaterial).dispose();
      else if (o !== view.mesh) o.geometry.dispose();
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
