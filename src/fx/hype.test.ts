import { describe, expect, it } from 'vitest';
import { GameController } from '../core/game';
import { captureStreak, hypeEvents } from './hype';

const play = (moves: string[]) => {
  const g = new GameController({ mode: 'local', variant: 'standard', humanColor: 'white', engineElo: 1500 });
  for (const m of moves) if (!g.tryEngineMove(m)) throw new Error(`illegal ${m}`);
  return g;
};
const texts = (g: GameController) => hypeEvents(g.records, g.position, g.over).map((e) => e.text);

describe('hype', () => {
  it('quiet move has no hype', () => {
    expect(texts(play(['e2e4']))).toEqual([]);
  });
  it('capture streak counts only the mover’s consecutive captures', () => {
    const g = play(['e2e4', 'd7d5', 'e4d5', 'd8d5', 'b1c3', 'd5a2', 'a1a2']);
    expect(captureStreak(g.records)).toBe(1);
    expect(captureStreak(g.records.slice(0, 6))).toBe(2);
    expect(texts(play(['e2e4', 'd7d5', 'e4d5', 'd8d5', 'b1c3', 'd5a2']))).toContain('DOUBLE KILL!');
  });
  it('checkmate beats check', () => {
    const t = texts(play(['f2f3', 'e7e5', 'g2g4', 'd8h4']));
    expect(t).toContain('CHECKMATE!!!');
    expect(t).not.toContain('CHECK!!');
  });
  it('knight fork', () => {
    // Nc7+ forks king e8 and rook a8
    const g = play(['b1c3', 'e7e6', 'c3b5', 'g8f6', 'b5c7']);
    expect(texts(g)).toContain('FORK!');
  });
  it('matchmaking (no hints) hides check, mate and fork callouts', () => {
    const mate = play(['f2f3', 'e7e5', 'g2g4', 'd8h4']);
    expect(hypeEvents(mate.records, mate.position, mate.over, false)).toEqual([]);
    const fork = play(['b1c3', 'e7e6', 'c3b5', 'g8f6', 'b5c7']);
    expect(hypeEvents(fork.records, fork.position, fork.over, false).map((e) => e.text)).not.toContain('FORK!');
    const cap = play(['e2e4', 'd7d5', 'e4d5']);
    expect(hypeEvents(cap.records, cap.position, cap.over, false).map((e) => e.text)).toEqual(['CAPTURE!']);
  });
  it('empty history', () => {
    expect(captureStreak([])).toBe(0);
  });
});
