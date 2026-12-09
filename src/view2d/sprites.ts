import type { Board } from 'chessops/board';
import type { Color, Role, Square } from 'chessops/types';

/**
 * 2D board space: one square = 1 unit. x runs along files (a = 0..1), y along ranks (rank 1 = 0..1).
 * z is height above the board, drawn as an upward screen offset (2.5D).
 */
export interface P2 {
  x: number;
  y: number;
}

export const squareCenter = (sq: Square): P2 => ({ x: (sq & 7) + 0.5, y: (sq >> 3) + 0.5 });

export function pointToSquare(x: number, y: number): Square | undefined {
  const f = Math.floor(x);
  const r = Math.floor(y);
  return f < 0 || f > 7 || r < 0 || r > 7 ? undefined : r * 8 + f;
}

export const dist2 = (a: P2, b: P2): number => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * Extra drawing attached to a sprite, in token-local screen space: origin at the token centre,
 * `r` = token radius in px, already rotated/squashed with the token.
 */
export type SpriteDeco = (g: CanvasRenderingContext2D, r: number, s: Sprite, timeSec: number) => void;

let nextId = 1;

/** A drawn chess piece: a Christmas coin standing on the board. */
export class Sprite {
  readonly id = nextId++;
  x = 0;
  y = 0;
  z = 0;
  /** squash/stretch, anchored at the coin's bottom edge */
  sx = 1;
  sy = 1;
  /** screen tilt (radians, clockwise) */
  rot = 0;
  alpha = 1;
  /** colour wash over the face, amount 0..1 */
  tint: { color: string; amount: number } | undefined;
  /** persistent blood on the coin, 0..1 (gore: the killer stays marked) */
  stain = 0;
  visible = true;
  /** draw above everything else (lifted / flying pieces) */
  lifted = false;
  deco: SpriteDeco[] = [];

  constructor(
    readonly color: Color,
    public role: Role,
    public square: Square,
  ) {
    this.rest();
  }

  get pos(): P2 {
    return { x: this.x, y: this.y };
  }

  setPos(p: P2, z = this.z): void {
    this.x = p.x;
    this.y = p.y;
    this.z = z;
  }

  /** Standing still on its square. Keeps the blood stain. */
  rest(): void {
    this.setPos(squareCenter(this.square), 0);
    this.sx = this.sy = 1;
    this.rot = 0;
    this.alpha = 1;
    this.tint = undefined;
    this.visible = true;
    this.lifted = false;
    this.deco = [];
  }
}

/** Board state of the 2D view: square → sprite, plus released sprites still being animated. */
export class SpriteSet {
  private readonly bySquare = new Map<Square, Sprite>();
  /** released: off the board state, still drawn until discarded */
  private readonly loose = new Set<Sprite>();

  create(color: Color, role: Role, square: Square): Sprite {
    const s = new Sprite(color, role, square);
    this.bySquare.set(square, s);
    return s;
  }

  at(sq: Square): Sprite | undefined {
    return this.bySquare.get(sq);
  }

  all(): Sprite[] {
    return [...this.bySquare.values()];
  }

  /** Everything to draw. */
  drawn(): Sprite[] {
    return [...this.bySquare.values(), ...this.loose];
  }

  /** Remove from board state and from view. */
  discard(s: Sprite): void {
    if (this.bySquare.get(s.square) === s) this.bySquare.delete(s.square);
    this.loose.delete(s);
  }

  /** Detach from board state but keep drawing it (an effect is still animating it). */
  release(s: Sprite): void {
    if (this.bySquare.get(s.square) === s) this.bySquare.delete(s.square);
    this.loose.add(s);
  }

  /** Put a sprite onto `square` and snap it to rest. */
  place(s: Sprite, square: Square): void {
    if (this.bySquare.get(s.square) === s) this.bySquare.delete(s.square);
    this.loose.delete(s);
    s.square = square;
    this.bySquare.set(square, s);
    s.rest();
  }

  setRole(s: Sprite, role: Role): void {
    s.role = role;
  }

  /** Reconcile with a board (new game, analysis jumps, safety net after effects). */
  syncTo(board: Board): void {
    for (const [sq, s] of [...this.bySquare]) {
      const p = board.get(sq);
      if (!p || p.color !== s.color || p.role !== s.role) this.discard(s);
      else s.rest();
    }
    for (const [sq, p] of board) if (!this.bySquare.has(sq)) this.create(p.color, p.role, sq);
  }

  clear(): void {
    this.bySquare.clear();
    this.loose.clear();
  }
}
