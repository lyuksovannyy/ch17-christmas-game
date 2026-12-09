import { ChildNode, defaultGame, makeOutcome, makePgn, makeVariant, type PgnNodeData } from 'chessops/pgn';
import type { GameController } from './game';
import { createPosition } from './rules';

export function gameToPgn(game: GameController, date = new Date()): string {
  const g = defaultGame<PgnNodeData>();
  const { config } = game;
  const engine = `Stockfish (level ${config.engineLevel})`;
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
  if (config.variant !== 'standard') {
    g.headers.set('FEN', game.startFen);
    g.headers.set('SetUp', '1');
  }
  if (config.timeControl) {
    g.headers.set('TimeControl', `${config.timeControl.baseMs / 1000}+${config.timeControl.incMs / 1000}`);
  }
  let node = g.moves;
  for (const r of game.records) {
    const child = new ChildNode<PgnNodeData>({ san: r.san });
    node.children.push(child);
    node = child;
  }
  return makePgn(g);
}
