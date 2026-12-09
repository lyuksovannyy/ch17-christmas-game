import type { Sfx } from '../../audio/sfx';
import type { MoveDescription } from '../../core/rules';
import type { Animator } from '../../scene/anim';
import type { FxMode, Settings } from '../../settings/store';
import type { Decals2D } from '../decals';
import type { Particles2D, Projector } from '../particles';
import type { P2, Sprite, SpriteSet } from '../sprites';

/** Screen-space drawing on top of the board, upright regardless of board orientation. */
export type Overlay = (g: CanvasRenderingContext2D, pr: Projector, timeSec: number) => void;

export interface Overlays2D {
  /** `above`: drawn over the pieces (default); otherwise between the board and the pieces. Returns a remover. */
  add(draw: Overlay, above?: boolean): () => void;
}

export interface Camera2D {
  shake(amount: number): void;
  /** zoom punch */
  bump(strength: number): void;
  /** full-screen colour flash */
  flash(color: string, ms?: number): void;
}

export interface Fx2DContext {
  view: Camera2D;
  pieces: SpriteSet;
  sfx: Sfx;
  anim: Animator;
  particles: Particles2D;
  decals: Decals2D;
  overlays: Overlays2D;
  settings: () => Settings;
}

export interface Move2D {
  desc: MoveDescription;
  mover: Sprite;
  /** board-space centre of the start / end square */
  from: P2;
  to: P2;
  /** primary capture (on `to`, or the en-passant square) */
  victim?: Sprite;
  rook?: { piece: Sprite; to: P2 };
}

/**
 * 2D counterpart of the 3D FxSet, same contract:
 * - `play`: when it resolves the mover stands at `to` and the victim is gone from view
 *   (`ctx.pieces.discard(victim)`, or `release` while still animating it, then `discard`).
 * - `destroy`: kill a piece that was not the primary victim (atomic blasts, heart attacks).
 * - `reset`: remove persistent leftovers.
 * - `reject` (optional): a dragged piece was dropped illegally at `at`; end resting at `home`.
 */
export interface Fx2D {
  readonly id: FxMode;
  play(m: Move2D, ctx: Fx2DContext): Promise<void>;
  destroy(piece: Sprite, cause: P2, ctx: Fx2DContext): Promise<void>;
  reset(ctx: Fx2DContext): void;
  reject?(piece: Sprite, at: P2, home: P2, ctx: Fx2DContext): Promise<void>;
}
