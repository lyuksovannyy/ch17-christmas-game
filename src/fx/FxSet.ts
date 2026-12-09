import type { Vector3 } from 'three';
import type { Sfx } from '../audio/sfx';
import type { MoveDescription } from '../core/rules';
import type { Animator } from '../scene/anim';
import type { BoardView } from '../scene/board';
import type { PieceSet, PieceView } from '../scene/pieces';
import type { Stage } from '../scene/stage';
import type { FxMode, Settings } from '../settings/store';
import type { Particles } from './particles';

export interface FxContext {
  stage: Stage;
  pieces: PieceSet;
  board: BoardView;
  sfx: Sfx;
  anim: Animator;
  particles: Particles;
  settings: () => Settings;
}

export interface MoveAnim {
  desc: MoveDescription;
  mover: PieceView;
  /** world position of mover's start / end square (y = 0) */
  from: Vector3;
  to: Vector3;
  /** primary capture (on `to`, or the en-passant square); undefined for quiet moves */
  victim?: PieceView;
  /** castling rook and its destination */
  rook?: { piece: PieceView; to: Vector3 };
}

/**
 * A visual effect set. Contract:
 * - `play` animates the move. When it resolves the mover must stand at `to` (rest transform is snapped
 *   afterwards anyway) and the victim must be gone from view: call `ctx.pieces.discard(victim)`, or
 *   `ctx.pieces.release(victim)` if the set keeps animating it / leaves debris (then the set owns cleanup).
 * - `destroy` kills a piece that was not the primary victim (atomic blasts, exploded mover).
 * - `reset` removes persistent leftovers (debris, decals) — called on new game / analysis jumps.
 * - Never touch game logic; only visuals and sound.
 */
export interface FxSet {
  readonly id: FxMode;
  play(m: MoveAnim, ctx: FxContext): Promise<void>;
  destroy(piece: PieceView, cause: Vector3, ctx: FxContext): Promise<void>;
  reset(ctx: FxContext): void;
  /**
   * Optional: a dragged piece was dropped on an illegal square at `at` (y = 0, may be off-centre).
   * Must end with the piece resting at `home`. Without it, the piece slides straight back.
   */
  reject?(piece: PieceView, at: Vector3, home: Vector3, ctx: FxContext): Promise<void>;
}
