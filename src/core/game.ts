import type { Color, Role, Square } from 'chessops/types';
import { Clock, type TimeControl } from './clock';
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
}

export interface MoveRecord extends MoveDescription {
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

  private apply(move: NormalMove): MoveRecord {
    const fenBefore = fenOf(this.pos);
    const eUci = engineUci(this.pos, move, this.chess960);
    const desc = playAndDescribe(this.pos, move);
    const record: MoveRecord = { ...desc, move, engineUci: eUci, fenBefore, fenAfter: fenOf(this.pos) };
    if (this.clock) {
      const t = this.now();
      if (!this.clock.active) {
        // clock starts once white has moved
        this.clock.start(this.pos.turn, t);
      } else {
        this.clock.press(t);
      }
      record.clockMs = this.clock.remaining(desc.color, t);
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
    this.result = { winner: flagged === 'white' ? 'black' : 'white', reason: 'timeout' };
    return this.result;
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

  private bumpRepetition(): number {
    const key = repetitionKey(this.pos);
    const n = (this.repetitions.get(key) ?? 0) + 1;
    this.repetitions.set(key, n);
    return n;
  }
}
