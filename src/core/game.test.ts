import { parseSquare } from 'chessops/util';
import { describe, expect, it } from 'vitest';
import { Clock, formatClock } from './clock';
import { GameController, type GameConfig } from './game';
import { gameToPgn } from './pgn';

const sq = (n: string) => parseSquare(n)!;
const base: GameConfig = { mode: 'local', variant: 'standard', humanColor: 'white', engineElo: 1500 };

describe('Clock', () => {
  it('runs down the active side and adds increment on press', () => {
    const c = new Clock({ baseMs: 10_000, incMs: 1_000 });
    c.start('white', 0);
    expect(c.remaining('white', 3_000)).toBe(7_000);
    expect(c.remaining('black', 3_000)).toBe(10_000);
    c.press(3_000);
    expect(c.remaining('white', 5_000)).toBe(8_000);
    expect(c.remaining('black', 5_000)).toBe(8_000);
  });
  it('flags at zero and never goes negative', () => {
    const c = new Clock({ baseMs: 1_000, incMs: 0 });
    c.start('black', 0);
    expect(c.flagged(999)).toBeUndefined();
    expect(c.flagged(1_000)).toBe('black');
    expect(c.remaining('black', 5_000)).toBe(0);
  });
  it('pause freezes time', () => {
    const c = new Clock({ baseMs: 5_000, incMs: 0 });
    c.start('white', 0);
    c.pause(1_000);
    expect(c.remaining('white', 9_000)).toBe(4_000);
    expect(c.active).toBeUndefined();
  });
  it('rejects bad controls', () => {
    expect(() => new Clock({ baseMs: 0, incMs: 0 })).toThrow();
    expect(() => new Clock({ baseMs: 1, incMs: -1 })).toThrow();
  });
  it('formats', () => {
    expect(formatClock(65_000)).toBe('1:05');
    expect(formatClock(9_450)).toBe('9.4');
    expect(formatClock(-5)).toBe('0.0');
  });
});

describe('GameController', () => {
  it('plays legal moves and rejects illegal ones', () => {
    const g = new GameController(base);
    expect(g.tryMove(sq('e2'), sq('e4'))?.san).toBe('e4');
    expect(g.tryMove(sq('e4'), sq('e5'))).toBeUndefined();
    expect(g.turn).toBe('black');
  });
  it('detects threefold repetition', () => {
    const g = new GameController(base);
    const shuffle = ['g1f3', 'g8f6', 'f3g1', 'f6g8'];
    for (let i = 0; i < 2; i++) for (const m of shuffle) g.tryEngineMove(m);
    expect(g.result).toEqual({ winner: undefined, reason: 'threefold' });
    expect(g.tryEngineMove('e2e4')).toBeUndefined();
  });
  it('timeout on flag, clock starts after first move', () => {
    let t = 0;
    const g = new GameController({ ...base, timeControl: { baseMs: 1_000, incMs: 0 } }, () => t);
    t = 50_000; // white thinking before first move is free
    g.tryEngineMove('e2e4');
    expect(g.checkFlag()).toBeUndefined();
    t += 1_000;
    expect(g.checkFlag()).toEqual({ winner: 'white', reason: 'timeout' });
  });
  it('resign', () => {
    const g = new GameController(base);
    expect(g.resign('white')).toEqual({ winner: 'black', reason: 'resign' });
    expect(g.isHumanTurn()).toBe(false);
  });
  it('human turn in engine mode', () => {
    const g = new GameController({ ...base, mode: 'engine', humanColor: 'black' });
    expect(g.isHumanTurn()).toBe(false);
    g.tryEngineMove('e2e4');
    expect(g.isHumanTurn()).toBe(true);
  });
  it('exports PGN with variant headers', () => {
    const g = new GameController({ ...base, variant: 'chess960', chess960Index: 0 });
    g.tryEngineMove('g2g3');
    const pgn = gameToPgn(g, new Date('2026-12-24'));
    expect(pgn).toContain('[Variant "Chess960"]');
    expect(pgn).toContain('[FEN "bbqnnrkr/pppppppp/8/8/8/8/PPPPPPPP/BBQNNRKR w');
    expect(pgn).toContain('1. g3');
  });
});
