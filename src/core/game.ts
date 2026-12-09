import type { Color, Role, Square } from 'chessops/types';
import { makeSquare } from 'chessops/util';
import { Clock, type TimeControl } from './clock';
import { heartAttackPosition, passPosition, type LuckOutcome, type LuckPlan } from './luck';
import {
  createPosition,
  engineUci,
  fenOf,
  parseEngineMove,
  playAndDescribe,
  positionResult,
  repetitionKey,
  resolveMove,
  type GameResult,
  type MoveDescription,
  type NormalMove,
  type Position,
  type Variant,
} from './rules';

export type Mode = 'engine' | 'local';

export interface GameConfig {
  mode: Mode;
  variant: Variant;
  chess960Index?: number;
  /** human colour in engine mode */
  humanColor: Color;
  /** target engine strength in Elo (engine mode) */
  engineElo: number;
  timeControl?: TimeControl;
  /** DnD mode: every move rolls the luck wheel */
  luck?: boolean;
  /** matchmaking: tournament rules, no hints, illegal moves are penalised */
  tournament?: boolean;
}

/** Tournament rules: the 2nd illegal move loses; each 1st one gives the opponent 2 minutes. */
export const ILLEGAL_LIMIT = 2;
export const ILLEGAL_BONUS_MS = 120_000;

/** `move`: a real move. `pass`: the move failed, turn skipped. `heart`: the piece died, turn passes. */
export type RecordKind = 'move' | 'pass' | 'heart';

export interface MoveRecord extends MoveDescription {
  kind: RecordKind;
  /** DnD roll that produced this record */
  luck?: LuckOutcome;
  /** the move the player asked for (differs from `move` on a misclick) */
  intended?: NormalMove;
  move: NormalMove;
  /** engine-format uci (castling e1g1 outside 960) */
  engineUci: string;
  fenBefore: string;
  fenAfter: string;
  /** remaining clock of the mover after the move, if timed */
  clockMs?: number;
}

/** Pure game state: positions, history, result, clocks. No rendering. */
export class GameController {
  readonly startFen: string;
  readonly records: MoveRecord[] = [];
  result: GameResult | undefined;
  readonly clock: Clock | undefined;
  private pos: Position;
  private repetitions = new Map<string, number>();
  /** illegal move attempts per side (matchmaking) */
  readonly illegal: Record<Color, number> = { white: 0, black: 0 };

  constructor(
    readonly config: GameConfig,
    private readonly now: () => number = () => performance.now(),
  ) {
    this.pos = createPosition(config.variant, { chess960Index: config.chess960Index });
    this.startFen = fenOf(this.pos);
    this.bumpRepetition();
    this.clock = config.timeControl ? new Clock(config.timeControl) : undefined;
  }

  get position(): Position {
    return this.pos;
  }

  get turn(): Color {
    return this.pos.turn;
  }

  get over(): boolean {
    return this.result !== undefined;
  }

  get chess960(): boolean {
    return this.config.variant === 'chess960';
  }

  isHumanTurn(): boolean {
    return !this.over && (this.config.mode === 'local' || this.pos.turn === this.config.humanColor);
  }

  /** Human input. Returns the record, or undefined if illegal. */
  tryMove(from: Square, to: Square, promotion?: Role): MoveRecord | undefined {
    if (this.over) return undefined;
    const move = resolveMove(this.pos, from, to, promotion);
    return move ? this.apply(move) : undefined;
  }

  /** Engine input in UCI. */
  tryEngineMove(uci: string): MoveRecord | undefined {
    if (this.over) return undefined;
    const move = parseEngineMove(this.pos, uci);
    return move ? this.apply(move) : undefined;
  }

  /** Legal normalized move for a UI click, without playing it. */
  resolve(from: Square, to: Square, promotion?: Role): NormalMove | undefined {
    return this.over ? undefined : resolveMove(this.pos, from, to, promotion);
  }

  /** Legal normalized move for engine UCI, without playing it. */
  parseEngine(uci: string): NormalMove | undefined {
    return this.over ? undefined : parseEngineMove(this.pos, uci);
  }

  /** Apply a DnD luck plan (see `planLuck`). */
  applyPlan(plan: LuckPlan): MoveRecord {
    if (plan.outcome === 'fail') return this.skip(plan.intended);
    if (plan.outcome === 'heart') return this.heartAttack(plan.intended);
    const rec = this.apply(plan.move ?? plan.intended);
    if (this.config.luck) {
      rec.luck = plan.outcome;
      rec.intended = plan.intended;
    }
    return rec;
  }

  private apply(move: NormalMove): MoveRecord {
    const fenBefore = fenOf(this.pos);
    const eUci = engineUci(this.pos, move, this.chess960);
    const desc = playAndDescribe(this.pos, move);
    return this.finish({ ...desc, kind: 'move', move, engineUci: eUci, fenBefore, fenAfter: fenOf(this.pos) });
  }

  /** The move failed: nothing moves, the turn passes. */
  private skip(intended: NormalMove): MoveRecord {
    const next = passPosition(this.pos);
    if (!next) throw new Error('pass not allowed here');
    return this.replace(next, intended, 'pass', [], `--`);
  }

  /** The moving piece died: it leaves the board, the turn passes. */
  private heartAttack(intended: NormalMove): MoveRecord {
    const next = heartAttackPosition(this.pos, intended.from);
    const piece = this.pos.board.get(intended.from);
    if (!next || !piece) throw new Error('heart attack not allowed here');
    const letter = piece.role === 'pawn' ? '' : piece.role === 'knight' ? 'N' : piece.role[0].toUpperCase();
    return this.replace(next, intended, 'heart', [{ role: piece.role, color: piece.color, square: intended.from }], `💔${letter}${makeSquare(intended.from)}`);
  }

  private replace(next: Position, intended: NormalMove, kind: RecordKind, captured: MoveRecord['captured'], san: string): MoveRecord {
    const piece = this.pos.board.get(intended.from)!;
    const fenBefore = fenOf(this.pos);
    this.pos = next;
    return this.finish({
      kind,
      luck: kind === 'pass' ? 'fail' : 'heart',
      intended,
      move: intended,
      color: piece.color,
      role: piece.role,
      from: intended.from,
      to: intended.from,
      captured,
      moverDestroyed: kind === 'heart',
      san,
      uci: '0000',
      engineUci: '0000',
      check: false,
      fenBefore,
      fenAfter: fenOf(next),
    });
  }

  private finish(record: MoveRecord): MoveRecord {
    if (this.clock) {
      const t = this.now();
      if (!this.clock.active) {
        // clock starts once white has moved
        this.clock.start(this.pos.turn, t);
      } else {
        this.clock.press(t);
      }
      record.clockMs = this.clock.remaining(record.color, t);
    }
    this.records.push(record);
    const reps = this.bumpRepetition();
    this.result = positionResult(this.pos);
    if (!this.result && reps >= 3) this.result = { winner: undefined, reason: 'threefold' };
    if (!this.result && this.pos.halfmoves >= 100) this.result = { winner: undefined, reason: 'fifty' };
    if (this.result) this.clock?.pause(this.now());
    return record;
  }

  /** Check the flag; returns the result if time ran out. */
  checkFlag(): GameResult | undefined {
    if (this.over || !this.clock) return undefined;
    const flagged = this.clock.flagged(this.now());
    if (!flagged) return undefined;
    this.clock.pause(this.now());
    const other = flagged === 'white' ? 'black' : 'white';
    // FIDE 6.9: no win on time if the opponent cannot possibly mate
    this.result = { winner: this.pos.hasInsufficientMaterial(other) ? undefined : other, reason: 'timeout' };
    return this.result;
  }

  /**
   * `color` tried an illegal move (matchmaking). First one: opponent gets 2 minutes.
   * Reaching ILLEGAL_LIMIT loses the game. Returns the result if the game ended.
   */
  illegalAttempt(color: Color): GameResult | undefined {
    if (this.over) return this.result;
    this.illegal[color]++;
    const other = color === 'white' ? 'black' : 'white';
    if (this.illegal[color] >= ILLEGAL_LIMIT) {
      this.result = { winner: other, reason: 'illegal' };
      this.clock?.pause(this.now());
      return this.result;
    }
    this.clock?.addTime(other, ILLEGAL_BONUS_MS);
    return undefined;
  }

  resign(color: Color): GameResult {
    if (!this.result) {
      this.result = { winner: color === 'white' ? 'black' : 'white', reason: 'resign' };
      this.clock?.pause(this.now());
    }
    return this.result;
  }

  /** Engine moves as UCI list from the start position. */
  engineMoves(): string[] {
    return this.records.map((r) => r.engineUci);
  }

  /** Where the engine should search from: start + moves, or the current FEN once luck broke the move chain. */
  engineStart(): { fen: string; moves: string[] } {
    if (this.records.every((r) => r.kind === 'move')) return { fen: this.startFen, moves: this.engineMoves() };
    return { fen: fenOf(this.pos), moves: [] };
  }

  private bumpRepetition(): number {
    const key = repetitionKey(this.pos);
    const n = (this.repetitions.get(key) ?? 0) + 1;
    this.repetitions.set(key, n);
    return n;
  }
}
