import type { Board } from 'chessops/board';
import type { Color, Square } from 'chessops/types';
import type { MoveRecord } from '../core/game';
import type { MoveDescription } from '../core/rules';
import type { FxMode, Settings, ViewMode } from '../settings/store';

/** Renderer-independent board state. Nothing in this folder may import three.js. */

export interface Highlights {
  selected?: Square;
  dests?: Square[];
  /** dests that capture something (ring instead of dot) */
  captureDests?: Square[];
  lastMove?: [Square, Square];
  check?: Square;
  /** square under a dragged piece: green legal, red illegal, neutral when `legal` is unknown (matchmaking) */
  hover?: { square: Square; legal?: boolean };
}

export interface Arrow {
  from: Square;
  to: Square;
  /** 0xRRGGBB */
  color: number;
  opacity?: number;
}

/** One-shot camera/screen effects (ADHD hype). */
export interface ViewEffects {
  shake?: number;
  /** zoom punch strength (3D: field-of-view degrees) */
  bump?: number;
  confetti?: { at: Square; level: number };
}

/**
 * A board renderer: the three.js scene (3D) or the Canvas2D board (2D).
 * The app owns game logic and input decisions; a renderer only draws and animates.
 */
export interface BoardRenderer {
  readonly kind: ViewMode;
  /** element that receives pointer events */
  readonly el: HTMLElement;
  readonly viewSide: Color;
  /** show and run, or hide and stay idle */
  setActive(on: boolean): void;
  frame(dt: number): void;
  applySettings(s: Settings): void;
  view(side: Color, animate?: boolean): Promise<void>;

  squareAt(clientX: number, clientY: number): Square | undefined;
  hasPiece(sq: Square): boolean;
  /** pointer pressed on a movable piece (3D: stops camera orbit) */
  dragStart(from: Square): void;
  /** the grabbed piece follows the pointer; returns the square under it */
  dragMove(clientX: number, clientY: number): Square | undefined;
  /** pointer released or cancelled */
  dragEnd(): void;
  /** dropped back on its own square */
  dragHome(from: Square): Promise<void>;
  /** dropped on an illegal square: the effect set animates the way home */
  dragReject(from: Square): Promise<void>;

  /** Christmas hats/accessories and value outlines (off in matchmaking). Takes effect on the next reset. */
  setDecor(on: boolean): void;
  setHighlights(h: Highlights): void;
  setArrows(list: Arrow[]): void;
  /** clear every effect leftover (debris, decals, particles) and show `board` */
  reset(board: Board): void;
  /** the effect set `mode` was switched away from: drop its leftovers */
  resetFx(mode: FxMode): void;
  /** animate a game record; `fromDrag`: start from where the dragged piece was released */
  playRecord(rec: MoveRecord, finalBoard: Board, fromDrag?: boolean): Promise<void>;
  playMove(desc: MoveDescription, finalBoard: Board, fromDrag?: boolean): Promise<void>;
  effects(e: ViewEffects): void;
  /** end-of-game fireworks */
  celebrate(): void;
}
