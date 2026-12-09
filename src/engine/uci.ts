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

/** Elo range offered in the menu. */
export const ELO_MIN = 400;
export const ELO_MAX = 3200;
export const ELO_DEFAULT = 1200;

export interface EngineStrength {
  /** UCI_Elo spin range reported by the engine's `uci` output */
  min: number;
  max: number;
  /** lowest Skill Level the engine accepts */
  skillMin: number;
}

/** Ranges from each engine's `uci` options (Stockfish 19 lite, Fairy-Stockfish 1.1.12). */
export const ENGINE_ELO = {
  stockfish: { min: 1320, max: 3190, skillMin: 0 },
  fairy: { min: 500, max: 2850, skillMin: -20 },
} as const satisfies Record<string, EngineStrength>;

export interface StrengthParams {
  limitStrength: boolean;
  uciElo?: number;
  skill: number;
  /** depth cap (only used below the engine's native Elo floor) */
  depth?: number;
  movetimeMs: number;
}

/**
 * Map a target Elo to engine settings.
 * Inside the engine's range: native UCI_LimitStrength + UCI_Elo.
 * Below it: lowest skill levels + shallow depth (approximation).
 * At/above its max: unrestricted full strength.
 */
export function eloParams(elo: number, range: EngineStrength): StrengthParams {
  const e = Math.min(ELO_MAX, Math.max(ELO_MIN, Number.isFinite(elo) ? elo : ELO_MIN));
  if (e >= range.max) return { limitStrength: false, skill: 20, movetimeMs: 1500 };
  if (e >= range.min) return { limitStrength: true, uciElo: Math.round(e), skill: 20, movetimeMs: 700 };
  // 0..1 position inside the sub-native band
  const t = range.min > ELO_MIN ? (e - ELO_MIN) / (range.min - ELO_MIN) : 1;
  return {
    limitStrength: false,
    skill: Math.round(range.skillMin + t * (3 - range.skillMin)),
    depth: 1 + Math.floor(t * 4),
    movetimeMs: 250,
  };
}

const ELO_TIERS: [number, string][] = [
  [800, 'Beginner'],
  [1200, 'Casual'],
  [1600, 'Club player'],
  [2000, 'Strong club'],
  [2300, 'Expert'],
  [2600, 'Master'],
  [2900, 'Grandmaster'],
];

export function eloLabel(elo: number): string {
  const tier = ELO_TIERS.find(([max]) => elo < max)?.[1] ?? 'Superhuman';
  return `${Math.round(elo)} Elo · ${tier}`;
}
