import { ChildNode, defaultGame, makeOutcome, makePgn, makeVariant, type PgnNodeData } from 'chessops/pgn';
import { makeSquare, makeUci } from 'chessops/util';
import type { GameController, MoveRecord } from './game';
import { createPosition } from './rules';

function luckComment(r: MoveRecord): string | undefined {
  if (!r.luck || r.luck === 'success') return undefined;
  const sq = makeSquare(r.from);
  if (r.luck === 'fail') return `DnD: move from ${sq} failed`;
  if (r.luck === 'heart') return `DnD: ${r.role} on ${sq} died of a heart attack`;
  return `DnD: misclick, intended ${r.intended ? makeUci(r.intended) : '?'}`;
}

export function gameToPgn(game: GameController, date = new Date()): string {
  const g = defaultGame<PgnNodeData>();
  const { config } = game;
  const engine = `Stockfish (${config.engineElo} Elo)`;
  const name = (color: 'white' | 'black') =>
    config.mode === 'local' ? `Player ${color === 'white' ? 1 : 2}` : color === config.humanColor ? 'You' : engine;
  g.headers.set('Event', 'Christmas Chess');
  g.headers.set('Date', date.toISOString().slice(0, 10).replaceAll('-', '.'));
  g.headers.set('White', name('white'));
  g.headers.set('Black', name('black'));
  g.headers.set('Result', makeOutcome(game.result ? { winner: game.result.winner } : undefined));
  const variant =
    config.variant === 'chess960' ? 'Chess960' : makeVariant(createPosition(config.variant).rules);
  if (variant) g.headers.set('Variant', variant);
  if (config.luck) g.headers.set('Annotator', 'Christmas Chess DnD mode (luck rolls; FEN may diverge)');
  if (config.variant !== 'standard') {
    g.headers.set('FEN', game.startFen);
    g.headers.set('SetUp', '1');
  }
  if (config.timeControl) {
    g.headers.set('TimeControl', `${config.timeControl.baseMs / 1000}+${config.timeControl.incMs / 1000}`);
  }
  let node = g.moves;
  for (const r of game.records) {
    // PGN has no luck: failed moves and heart attacks become null moves with a comment
    const note = luckComment(r);
    const child = new ChildNode<PgnNodeData>({ san: r.kind === 'move' ? r.san : '--', comments: note ? [note] : undefined });
    node.children.push(child);
    node = child;
  }
  return makePgn(g);
}
