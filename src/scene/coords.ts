import { Vector3 } from 'three';
import type { Square } from 'chessops/types';

/** World units: one square = 1. Board top surface at y = 0. White sits at -z, file a at +x. */
export const squareToWorld = (sq: Square, out = new Vector3()): Vector3 =>
  out.set(3.5 - (sq & 7), 0, (sq >> 3) - 3.5);

export function worldToSquare(x: number, z: number): Square | undefined {
  const file = Math.floor(4 - x);
  const rank = Math.floor(z + 4);
  if (file < 0 || file > 7 || rank < 0 || rank > 7) return undefined;
  return rank * 8 + file;
}

/** Glyphs for HUD captured lists. */
export const GLYPH = {
  white: { king: '♔', queen: '♕', rook: '♖', bishop: '♗', knight: '♘', pawn: '♙' },
  black: { king: '♚', queen: '♛', rook: '♜', bishop: '♝', knight: '♞', pawn: '♟' },
} as const;
