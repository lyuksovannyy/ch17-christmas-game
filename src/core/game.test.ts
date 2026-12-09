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
  it('matchmaking: 1st illegal move gives opponent +2 min, 2nd loses', () => {
    const t = 0;
    const g = new GameController({ ...base, tournament: true, timeControl: { baseMs: 60_000, incMs: 0 } }, () => t);
    g.tryEngineMove('e2e4');
    expect(g.illegalAttempt('black')).toBeUndefined();
    expect(g.illegal.black).toBe(1);
    expect(g.clock!.remaining('white', t)).toBe(180_000);
    expect(g.illegalAttempt('white')).toBeUndefined();
    expect(g.illegalAttempt('black')).toEqual({ winner: 'white', reason: 'illegal' });
    expect(g.over).toBe(true);
    expect(g.tryEngineMove('e7e5')).toBeUndefined();
    // further calls do not change a finished game
    expect(g.illegalAttempt('white')).toEqual({ winner: 'white', reason: 'illegal' });
  });
  it('illegal attempts without a clock still count', () => {
    const g = new GameController({ ...base, tournament: true });
    g.illegalAttempt('white');
    expect(g.illegalAttempt('white')?.winner).toBe('black');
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

describe('GameController DnD luck', () => {
  const luck: GameConfig = { ...base, luck: true };
  it('fail skips the turn without moving', () => {
    const g = new GameController(luck);
    const e4 = g.resolve(sq('e2'), sq('e4'))!;
    const r = g.applyPlan({ outcome: 'fail', intended: e4 });
    expect(r).toMatchObject({ kind: 'pass', luck: 'fail', san: '--', from: sq('e2'), to: sq('e2'), captured: [] });
    expect(g.turn).toBe('black');
    expect(g.position.board.get(sq('e2'))?.role).toBe('pawn');
  });
  it('heart attack removes the piece and passes the turn', () => {
    const g = new GameController(luck);
    const nf3 = g.resolve(sq('g1'), sq('f3'))!;
    const r = g.applyPlan({ outcome: 'heart', intended: nf3 });
    expect(r).toMatchObject({ kind: 'heart', san: '💔Ng1', moverDestroyed: true });
    expect(r.captured).toEqual([{ role: 'knight', color: 'white', square: sq('g1') }]);
    expect(g.position.board.get(sq('g1'))).toBeUndefined();
    expect(g.turn).toBe('black');
  });
  it('misclick plays the substitute move and remembers the intended one', () => {
    const g = new GameController(luck);
    const e4 = g.resolve(sq('e2'), sq('e4'))!;
    const e3 = g.resolve(sq('e2'), sq('e3'))!;
    const r = g.applyPlan({ outcome: 'misclick', intended: e4, move: e3 });
    expect(r).toMatchObject({ kind: 'move', luck: 'misclick', san: 'e3', intended: e4 });
  });
  it('engine searches from the current FEN once luck broke the move chain', () => {
    const g = new GameController(luck);
    g.applyPlan({ outcome: 'success', intended: g.resolve(sq('e2'), sq('e4'))! });
    expect(g.engineStart()).toEqual({ fen: g.startFen, moves: ['e2e4'] });
    g.applyPlan({ outcome: 'fail', intended: g.resolve(sq('e7'), sq('e5'))! });
    const s = g.engineStart();
    expect(s.moves).toEqual([]);
    expect(s.fen.split(' ')[1]).toBe('w');
  });
  it('a successful mating move still ends the game', () => {
    const g = new GameController(luck);
    for (const m of ['f2f3', 'e7e5', 'g2g4']) g.tryEngineMove(m);
    const qh4 = g.resolve(sq('d8'), sq('h4'))!;
    g.applyPlan({ outcome: 'success', intended: qh4 });
    expect(g.result?.reason).toBe('checkmate');
  });
  it('PGN writes luck events as null moves with comments', () => {
    const g = new GameController(luck);
    g.applyPlan({ outcome: 'fail', intended: g.resolve(sq('e2'), sq('e4'))! });
    g.applyPlan({ outcome: 'heart', intended: g.resolve(sq('g8'), sq('f6'))! });
    const pgn = gameToPgn(g);
    expect(pgn).toContain('1. -- { DnD: move from e2 failed } --');
    expect(pgn).toContain('{ DnD: knight on g8 died of a heart attack }');
  });
});
