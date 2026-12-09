import { castlingSide, normalizeMove, type Position } from 'chessops/chess';
import { makeFen, parseFen } from 'chessops/fen';
import { makeSan } from 'chessops/san';
import type { Color, Move, NormalMove, Piece, Role, Rules, Square } from 'chessops/types';
import { kingCastlesTo, makeUci, parseUci, squareFile, squareRank } from 'chessops/util';
import { defaultPosition, setupPosition } from 'chessops/variant';
import type { Board } from 'chessops/board';

export type Variant =
  | 'standard'
  | 'chess960'
  | 'atomic'
  | 'kingofthehill'
  | '3check'
  | 'antichess'
  | 'horde'
  | 'racingkings';

export const VARIANTS: readonly { id: Variant; label: string; blurb: string }[] = [
  { id: 'standard', label: 'Standard', blurb: 'Classic chess.' },
  { id: 'chess960', label: 'Chess960', blurb: 'Fischer random back rank.' },
  { id: 'atomic', label: 'Atomic', blurb: 'Captures explode neighbours.' },
  { id: 'kingofthehill', label: 'King of the Hill', blurb: 'Reach the centre with your king.' },
  { id: '3check', label: 'Three-check', blurb: 'Give check three times.' },
  { id: 'antichess', label: 'Antichess', blurb: 'Lose all pieces. Captures are forced.' },
  { id: 'horde', label: 'Horde', blurb: '36 white pawns vs. a normal army.' },
  { id: 'racingkings', label: 'Racing Kings', blurb: 'Race your king to the 8th rank.' },
];

export const variantRules = (v: Variant): Rules => (v === 'standard' || v === 'chess960' ? 'chess' : v);

export const PIECE_VALUE: Record<Role, number> = { pawn: 1, knight: 3, bishop: 3, rook: 5, queen: 9, king: 0 };

/** Scharnagl numbering: maps 0..959 to a Chess960 back rank (518 = standard). */
export function chess960BackRank(n: number): Role[] {
  if (!Number.isInteger(n) || n < 0 || n > 959) throw new RangeError(`chess960 index out of range: ${n}`);
  const rank: (Role | undefined)[] = new Array(8).fill(undefined);
  let r = n;
  rank[(r % 4) * 2 + 1] = 'bishop';
  r = Math.floor(r / 4);
  rank[(r % 4) * 2] = 'bishop';
  r = Math.floor(r / 4);
  const placeNthEmpty = (idx: number, role: Role) => {
    let seen = -1;
    for (let i = 0; i < 8; i++) {
      if (rank[i] === undefined && ++seen === idx) {
        rank[i] = role;
        return;
      }
    }
  };
  placeNthEmpty(r % 6, 'queen');
  r = Math.floor(r / 6);
  const knightTable: [number, number][] = [
    [0, 1], [0, 2], [0, 3], [0, 4], [1, 2], [1, 3], [1, 4], [2, 3], [2, 4], [3, 4],
  ];
  const [k1, k2] = knightTable[r];
  // place second knight first so indices of remaining empties stay valid
  placeNthEmpty(k2, 'knight');
  placeNthEmpty(k1, 'knight');
  const rest: Role[] = ['rook', 'king', 'rook'];
  for (let i = 0; i < 8; i++) if (rank[i] === undefined) rank[i] = rest.shift();
  return rank as Role[];
}

export function chess960Fen(n: number): string {
  const ch: Record<Role, string> = { pawn: 'p', knight: 'n', bishop: 'b', rook: 'r', queen: 'q', king: 'k' };
  const back = chess960BackRank(n).map((r) => ch[r]).join('');
  return `${back}/pppppppp/8/8/8/8/PPPPPPPP/${back.toUpperCase()} w KQkq - 0 1`;
}

export interface CreateOpts {
  fen?: string;
  chess960Index?: number;
}

export function createPosition(variant: Variant, opts: CreateOpts = {}): Position {
  const rules = variantRules(variant);
  let fen = opts.fen;
  if (!fen && variant === 'chess960') fen = chess960Fen(opts.chess960Index ?? 518);
  if (!fen) return defaultPosition(rules);
  const setup = parseFen(fen).unwrap();
  return setupPosition(rules, setup).unwrap();
}

export const fenOf = (pos: Position): string => makeFen(pos.toSetup());

/** Position key for repetition detection (board, turn, castling, ep, checks, pockets). */
export const repetitionKey = (pos: Position): string => fenOf(pos).split(' ').slice(0, 4).join(' ');

/**
 * UI destinations: square -> target squares a click may land on.
 * Castling shows the king's final square (and the rook square in 960 / when needed).
 */
export function uiDests(pos: Position): Map<Square, Square[]> {
  const out = new Map<Square, Square[]>();
  const ctx = pos.ctx();
  for (const [from, set] of pos.allDests(ctx)) {
    const targets: Square[] = [];
    const piece = pos.board.get(from);
    for (const to of set) {
      const target = pos.board.get(to);
      const isCastle = piece?.role === 'king' && target?.role === 'rook' && target.color === piece.color;
      if (isCastle) {
        const side = castlingSide(pos, { from, to });
        targets.push(to);
        if (side) {
          const kTo = kingCastlesTo(piece.color, side);
          if (kTo !== from && !set.has(kTo)) targets.push(kTo);
        }
      } else targets.push(to);
    }
    if (targets.length) out.set(from, [...new Set(targets)]);
  }
  return out;
}

/** Resolve a UI click (from, to) into a legal normalized chessops move. */
export function resolveMove(pos: Position, from: Square, to: Square, promotion?: Role): NormalMove | undefined {
  const piece = pos.board.get(from);
  if (!piece || piece.color !== pos.turn) return undefined;
  const ctx = pos.ctx();
  const dests = pos.dests(from, ctx);
  if (!dests.has(to)) {
    // castling via king final square: find rook square that maps to it
    if (piece.role !== 'king') return undefined;
    for (const d of dests) {
      const t = pos.board.get(d);
      if (t?.role === 'rook' && t.color === piece.color) {
        const side = castlingSide(pos, { from, to: d });
        if (side && kingCastlesTo(piece.color, side) === to) return { from, to: d };
      }
    }
    return undefined;
  }
  const move: NormalMove = { from, to };
  if (needsPromotion(pos, from, to)) move.promotion = promotion ?? 'queen';
  const normalized = normalizeMove(pos, move) as NormalMove;
  return pos.isLegal(normalized, ctx) ? normalized : undefined;
}

export function needsPromotion(pos: Position, from: Square, to: Square): boolean {
  const piece = pos.board.get(from);
  if (piece?.role !== 'pawn') return false;
  const r = squareRank(to);
  return (piece.color === 'white' && r === 7) || (piece.color === 'black' && r === 0);
}

export function promotionRoles(pos: Position): Role[] {
  return pos.rules === 'antichess' ? ['queen', 'rook', 'bishop', 'knight', 'king'] : ['queen', 'rook', 'bishop', 'knight'];
}

/** UCI string the engine expects. Standard engines use e1g1 castling; 960 uses king-takes-rook. */
export function engineUci(pos: Position, move: NormalMove, chess960: boolean): string {
  const side = castlingSide(pos, move);
  if (side && !chess960) {
    const color = pos.turn;
    return makeUci({ from: move.from, to: kingCastlesTo(color, side) });
  }
  return makeUci(move);
}

export function parseEngineMove(pos: Position, uci: string): NormalMove | undefined {
  const m = parseUci(uci);
  if (!m || !('from' in m)) return undefined;
  const n = normalizeMove(pos, m) as NormalMove;
  return pos.isLegal(n) ? n : undefined;
}

export interface PlacedPiece extends Piece {
  square: Square;
}

/** What a move does on the board — drives animation. */
export interface MoveDescription {
  color: Color;
  role: Role;
  from: Square;
  /** final square of the moving piece (king square when castling) */
  to: Square;
  captured: PlacedPiece[];
  /** atomic: the capturing piece itself is destroyed */
  moverDestroyed: boolean;
  castle?: { rookFrom: Square; rookTo: Square };
  promotion?: Role;
  san: string;
  uci: string;
  check: boolean;
}

const boardPieces = (b: Board): Map<Square, Piece> => {
  const m = new Map<Square, Piece>();
  for (const [sq, p] of b) m.set(sq, p);
  return m;
};

/** Plays `move` on `pos` (mutates) and returns a description derived from the board diff. */
export function playAndDescribe(pos: Position, move: NormalMove): MoveDescription {
  const san = makeSan(pos, move);
  const uci = makeUci(move);
  const color = pos.turn;
  const mover = pos.board.get(move.from);
  if (!mover) throw new Error(`no piece on ${move.from}`);
  const side = castlingSide(pos, move);
  const before = boardPieces(pos.board);
  pos.play(move);
  const after = boardPieces(pos.board);

  let to = move.to;
  let castle: MoveDescription['castle'];
  if (side) {
    to = kingCastlesTo(color, side);
    const rookTo = side === 'a' ? to + 1 : to - 1;
    castle = { rookFrom: move.to, rookTo };
  }
  const captured: PlacedPiece[] = [];
  for (const [sq, p] of before) {
    if (sq === move.from) continue;
    if (castle && sq === castle.rookFrom) continue;
    const now = after.get(sq);
    // vanished (incl. atomic blasts of own pieces) or replaced by the other side
    if (!now || now.color !== p.color) captured.push({ role: p.role, color: p.color, square: sq });
  }
  const moverDestroyed = !after.has(to) || after.get(to)?.color !== color;
  return {
    color,
    role: mover.role,
    from: move.from,
    to,
    captured,
    moverDestroyed,
    castle,
    promotion: move.promotion,
    san,
    uci,
    check: pos.isCheck(),
  };
}

export type EndReason =
  | 'checkmate'
  | 'stalemate'
  | 'insufficient'
  | 'variant'
  | 'threefold'
  | 'fifty'
  | 'timeout'
  | 'resign'
  /** second illegal move in matchmaking */
  | 'illegal';

export interface GameResult {
  winner: Color | undefined;
  reason: EndReason;
}

/** Board-only outcome (no repetition/clock knowledge). */
export function positionResult(pos: Position): GameResult | undefined {
  const ctx = pos.ctx();
  if (pos.isVariantEnd()) return { winner: pos.variantOutcome(ctx)?.winner, reason: 'variant' };
  if (pos.isCheckmate(ctx)) return { winner: pos.turn === 'white' ? 'black' : 'white', reason: 'checkmate' };
  if (pos.isStalemate(ctx)) {
    // antichess: stalemated side wins (chessops outcome handles that)
    return { winner: pos.outcome(ctx)?.winner, reason: 'stalemate' };
  }
  if (pos.isInsufficientMaterial()) return { winner: undefined, reason: 'insufficient' };
  return undefined;
}

export const squareXY = (sq: Square): { file: number; rank: number } => ({ file: squareFile(sq), rank: squareRank(sq) });

export type { Position, Color, Role, Square, NormalMove, Move, Piece };
