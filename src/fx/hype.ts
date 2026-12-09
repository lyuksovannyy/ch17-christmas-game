import { attacks } from 'chessops/attacks';
import type { MoveRecord } from '../core/game';
import { PIECE_VALUE, type Position } from '../core/rules';

/** Pure detection of hype-worthy moments (ADHD mode). */

export interface HypeEvent {
  text: string;
  /** 1 = small, 3 = huge */
  level: 1 | 2 | 3;
}

const STREAK = ['', 'CAPTURE!', 'DOUBLE KILL!', 'TRIPLE KILL!', 'RAMPAGE!!', 'UNSTOPPABLE!!!'];

/** Consecutive capturing moves by the side that just moved (including this one). */
export function captureStreak(history: MoveRecord[]): number {
  const last = history[history.length - 1];
  if (!last) return 0;
  let n = 0;
  for (let i = history.length - 1; i >= 0; i--) {
    const r = history[i];
    if (r.color !== last.color) continue;
    if (!r.captured.some((c) => c.color !== r.color)) break;
    n++;
  }
  return n;
}

/** `hints: false` (matchmaking) drops callouts that reveal the position: check, mate, forks. */
export function hypeEvents(history: MoveRecord[], after: Position, gameOver: boolean, hints = true): HypeEvent[] {
  const rec = history[history.length - 1];
  if (!rec) return [];
  const out: HypeEvent[] = [];
  const enemyLosses = rec.captured.filter((c) => c.color !== rec.color);
  const streak = captureStreak(history);
  if (enemyLosses.length >= 3) out.push({ text: `KABOOM ×${enemyLosses.length}!`, level: 3 });
  else if (streak > 0) out.push({ text: STREAK[Math.min(streak, STREAK.length - 1)], level: streak >= 3 ? 3 : streak === 2 ? 2 : 1 });
  if (enemyLosses.some((c) => c.role === 'queen')) out.push({ text: 'QUEEN DOWN!', level: 2 });
  if (rec.promotion) out.push({ text: 'PROMOTED!', level: 2 });
  if (rec.castle) out.push({ text: 'CASTLE ZOOM!', level: 1 });
  if (!hints) return out;
  if (gameOver && after.isCheckmate()) out.push({ text: 'CHECKMATE!!!', level: 3 });
  else if (rec.check) out.push({ text: 'CHECK!!', level: 2 });
  if (!rec.moverDestroyed && isFork(after, rec)) out.push({ text: 'FORK!', level: 2 });
  return out;
}

/** Moved piece attacks two or more enemy targets that are king or worth more than itself / undefended-ish. */
export function isFork(after: Position, rec: MoveRecord): boolean {
  const piece = after.board.get(rec.to);
  if (!piece || piece.role === 'king') return false;
  const hits = attacks(piece, rec.to, after.board.occupied).intersect(after.board[piece.color === 'white' ? 'black' : 'white']);
  let targets = 0;
  for (const sq of hits) {
    const t = after.board.get(sq)!;
    if (t.role === 'king' || PIECE_VALUE[t.role] > PIECE_VALUE[piece.role] || PIECE_VALUE[t.role] >= 3) targets++;
  }
  return targets >= 2;
}
