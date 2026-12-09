/** Pure UCI output parsing. */

export type Score = { cp: number; mate?: undefined } | { mate: number; cp?: undefined };

export interface InfoLine {
  depth: number;
  multipv: number;
  /** score from the side-to-move's point of view */
  score: Score;
  pv: string[];
  bound?: 'lower' | 'upper';
}

export function parseInfo(line: string): InfoLine | undefined {
  if (!line.startsWith('info ') || !line.includes(' score ') || !line.includes(' pv ')) return undefined;
  const tok = line.split(/\s+/);
  let depth = 0;
  let multipv = 1;
  let score: Score | undefined;
  let bound: InfoLine['bound'];
  let pv: string[] = [];
  for (let i = 1; i < tok.length; i++) {
    switch (tok[i]) {
      case 'depth':
        depth = Number(tok[++i]);
        break;
      case 'multipv':
        multipv = Number(tok[++i]);
        break;
      case 'score': {
        const kind = tok[++i];
        const val = Number(tok[++i]);
        if (Number.isNaN(val)) return undefined;
        score = kind === 'mate' ? { mate: val } : { cp: val };
        if (tok[i + 1] === 'lowerbound' || tok[i + 1] === 'upperbound') {
          bound = tok[++i] === 'lowerbound' ? 'lower' : 'upper';
        }
        break;
      }
      case 'pv':
        pv = tok.slice(i + 1).filter(Boolean);
        i = tok.length;
        break;
    }
  }
  if (!score || !pv.length || !Number.isFinite(depth)) return undefined;
  return { depth, multipv, score, pv, bound };
}

/** Returns best move, or null for "(none)" (no legal moves). undefined if not a bestmove line. */
export function parseBestMove(line: string): string | null | undefined {
  const m = /^bestmove\s+(\S+)/.exec(line);
  if (!m) return undefined;
  return m[1] === '(none)' || m[1] === '0000' ? null : m[1];
}

/** Map level 1..20 to engine knobs. */
export function levelParams(level: number): { skill: number; movetimeMs: number; depth: number } {
  const l = Math.min(20, Math.max(1, Math.round(level)));
  return {
    skill: l === 20 ? 20 : l - 1,
    movetimeMs: 100 + l * 75,
    depth: l <= 4 ? l * 2 : l <= 10 ? 4 + l : 30,
  };
}
