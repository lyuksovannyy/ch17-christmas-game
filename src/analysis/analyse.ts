import type { Color } from 'chessops/types';
import type { Score } from '../engine/uci';

export type Classification =
  | 'brilliant'
  | 'best'
  | 'excellent'
  | 'good'
  | 'inaccuracy'
  | 'mistake'
  | 'blunder'
  | 'forced'
  /** DnD luck took the decision away (fail, heart attack, misclick) */
  | 'luck';

export const CLASS_META: Record<Classification, { label: string; symbol: string; color: string }> = {
  brilliant: { label: 'Brilliant', symbol: '!!', color: '#26c2a3' },
  best: { label: 'Best', symbol: '★', color: '#81b64c' },
  excellent: { label: 'Excellent', symbol: '👍', color: '#96bc4b' },
  good: { label: 'Good', symbol: '✓', color: '#97af8b' },
  inaccuracy: { label: 'Inaccuracy', symbol: '?!', color: '#f7c045' },
  mistake: { label: 'Mistake', symbol: '?', color: '#e58f2a' },
  blunder: { label: 'Blunder', symbol: '??', color: '#ca3431' },
  forced: { label: 'Forced', symbol: '□', color: '#888' },
  luck: { label: 'Luck', symbol: '🎲', color: '#7048e8' },
};

export const MATE_CP = 10_000;

/** Score (side-to-move POV) to centipawns from White's POV. Mate maps to a huge value, nearer mate = bigger. */
export function whiteCp(score: Score, turn: Color): number {
  const sign = turn === 'white' ? 1 : -1;
  if (score.mate !== undefined) {
    const m = score.mate;
    // mate 0 = side to move is mated
    const v = m === 0 ? -MATE_CP : Math.sign(m) * (MATE_CP - Math.abs(m) * 10);
    return sign * v;
  }
  return sign * score.cp;
}

/** Lichess win% model: 0..100 for White. */
export function winPercent(cpWhite: number): number {
  const cp = Math.max(-1000, Math.min(1000, cpWhite));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
}

export const moverWin = (cpWhite: number, mover: Color): number =>
  mover === 'white' ? winPercent(cpWhite) : 100 - winPercent(cpWhite);

/** Lichess per-move accuracy from win% drop. */
export function moveAccuracy(winDrop: number): number {
  const a = 103.1668 * Math.exp(-0.04354 * Math.max(0, winDrop)) - 3.1669;
  return Math.max(0, Math.min(100, a));
}

export interface ClassifyInput {
  winBefore: number;
  winAfter: number;
  played: string;
  best: string | undefined;
  legalMoves: number;
  sacrifice: boolean;
}

export function classify(i: ClassifyInput): Classification {
  if (i.legalMoves === 1) return 'forced';
  const drop = i.winBefore - i.winAfter;
  const isBest = i.best !== undefined && i.played === i.best;
  if ((isBest || drop <= 1) && i.sacrifice && i.winAfter >= 45 && i.winBefore < 97) return 'brilliant';
  if (isBest) return 'best';
  if (drop <= 2) return 'excellent';
  if (drop <= 5) return 'good';
  if (drop <= 10) return 'inaccuracy';
  if (drop <= 20) return 'mistake';
  return 'blunder';
}

export interface PlyAnalysis {
  ply: number;
  mover: Color;
  san: string;
  /** eval after the move, White POV cp */
  cpAfter: number;
  winBefore: number;
  winAfter: number;
  accuracy: number;
  classification: Classification;
  /** engine best move in the position before (engine uci) */
  best?: string;
  bestSan?: string;
}

export interface SideSummary {
  accuracy: number;
  counts: Record<Classification, number>;
}

export interface Recap {
  white: SideSummary;
  black: SideSummary;
  keyMoments: PlyAnalysis[];
}

export function summarize(plies: PlyAnalysis[]): Recap {
  const side = (c: Color): SideSummary => {
    const mine = plies.filter((p) => p.mover === c);
    const counts = Object.fromEntries(Object.keys(CLASS_META).map((k) => [k, 0])) as Record<Classification, number>;
    mine.forEach((p) => counts[p.classification]++);
    // harmonic-ish blend like lichess: mean pulled toward the worst moves
    // luck plies were not the player's choice: they don't count toward accuracy
    const accs = mine.filter((p) => p.classification !== 'luck').map((p) => p.accuracy);
    const mean = accs.length ? accs.reduce((a, b) => a + b, 0) / accs.length : 100;
    const harmonic = accs.length ? accs.length / accs.reduce((a, b) => a + 1 / Math.max(1, b), 0) : 100;
    return { accuracy: Math.round(((mean + harmonic) / 2) * 10) / 10, counts };
  };
  const keyMoments = plies
    .filter((p) => p.classification === 'brilliant' || (p.classification !== 'luck' && p.winBefore - p.winAfter >= 10))
    .sort((a, b) => b.winBefore - b.winAfter - (a.winBefore - a.winAfter))
    .slice(0, 5)
    .sort((a, b) => a.ply - b.ply);
  return { white: side('white'), black: side('black'), keyMoments };
}
