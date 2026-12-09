import type { Variant } from '../core/rules';
import { eloParams, ENGINE_ELO, lineCp, parseBestMove, parseInfo, pickWeakMove, type InfoLine } from './uci';

export type EngineKind = 'stockfish' | 'fairy';

export const engineKindFor = (v: Variant): EngineKind => (v === 'standard' || v === 'chess960' ? 'stockfish' : 'fairy');

/** Variants need the threaded Fairy-Stockfish build, which needs cross-origin isolation. */
export const engineAvailable = (v: Variant): boolean =>
  engineKindFor(v) === 'stockfish' || (typeof crossOriginIsolated !== 'undefined' && crossOriginIsolated);

interface Transport {
  send(cmd: string): void;
  onLine(cb: (line: string) => void): void;
  terminate(): void;
}

const base = import.meta.env.BASE_URL;

function workerTransport(): Transport {
  const w = new Worker(`${base}engine/stockfish/stockfish-19-lite-single.js`);
  return {
    send: (c) => w.postMessage(c),
    onLine: (cb) => {
      w.onmessage = (e: MessageEvent) => {
        for (const l of String(e.data).split('\n')) if (l) cb(l);
      };
    },
    terminate: () => w.terminate(),
  };
}

interface FairyModule {
  postMessage(cmd: string): void;
  addMessageListener(cb: (line: string) => void): void;
  terminate?: () => void;
}
type FairyFactory = (opts: Record<string, unknown>) => Promise<FairyModule>;

let fairyScript: Promise<void> | undefined;
async function fairyTransport(): Promise<Transport> {
  const dir = `${base}engine/fairy/`;
  fairyScript ??= new Promise<void>((resolve, reject) => {
    const s = document.createElement('script');
    s.src = `${dir}stockfish.js`;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('failed to load fairy-stockfish'));
    document.head.appendChild(s);
  });
  await fairyScript;
  const factory = (window as unknown as { Stockfish: FairyFactory }).Stockfish;
  const mod = await factory({ locateFile: (f: string) => dir + f, mainScriptUrlOrBlob: `${dir}stockfish.js` });
  return {
    send: (c) => mod.postMessage(c),
    onLine: (cb) => mod.addMessageListener(cb),
    terminate: () => mod.postMessage('quit'),
  };
}

const FAIRY_VARIANT: Partial<Record<Variant, string>> = {
  atomic: 'atomic',
  kingofthehill: 'kingofthehill',
  '3check': '3check',
  antichess: 'antichess',
  horde: 'horde',
  racingkings: 'racingkings',
};

export interface AnalyseResult {
  /** best line per multipv index (1-based -> [0]) */
  lines: InfoLine[];
  best: string | null;
}

/** Serialized UCI engine: one search at a time. */
export class Engine {
  private listeners = new Set<(l: string) => void>();
  private queue: Promise<unknown> = Promise.resolve();
  private searching = false;
  private generation = 0;

  private constructor(
    readonly kind: EngineKind,
    private readonly t: Transport,
  ) {
    t.onLine((l) => this.listeners.forEach((fn) => fn(l)));
  }

  static async create(kind: EngineKind): Promise<Engine> {
    const t = kind === 'stockfish' ? workerTransport() : await fairyTransport();
    const e = new Engine(kind, t);
    await e.waitFor('uci', (l) => l === 'uciok');
    await e.ready();
    return e;
  }

  private waitFor(cmd: string, done: (l: string) => boolean): Promise<void> {
    return new Promise((resolve) => {
      const fn = (l: string) => {
        if (done(l)) {
          this.listeners.delete(fn);
          resolve();
        }
      };
      this.listeners.add(fn);
      this.t.send(cmd);
    });
  }

  private ready(): Promise<void> {
    return this.waitFor('isready', (l) => l === 'readyok');
  }

  private enqueue<T>(job: () => Promise<T>): Promise<T> {
    const run = this.queue.then(job, job);
    this.queue = run.catch(() => undefined);
    return run;
  }

  /** Abort any running search and drop queued ones started before this call. */
  stop(): void {
    this.generation++;
    if (this.searching) this.t.send('stop');
  }

  configure(variant: Variant): Promise<void> {
    return this.enqueue(async () => {
      this.t.send('ucinewgame');
      if (this.kind === 'fairy') this.t.send(`setoption name UCI_Variant value ${FAIRY_VARIANT[variant] ?? 'chess'}`);
      this.t.send(`setoption name UCI_Chess960 value ${variant === 'chess960'}`);
      await this.ready();
    });
  }

  private search(fen: string, moves: string[], go: string, setup: string[], onInfo?: (l: InfoLine) => void): Promise<AnalyseResult> {
    const gen = this.generation;
    return this.enqueue(async () => {
      if (gen !== this.generation) return { lines: [], best: null };
      for (const s of setup) this.t.send(s);
      await this.ready();
      return new Promise<AnalyseResult>((resolve) => {
        const lines: InfoLine[] = [];
        const fn = (l: string) => {
          const info = parseInfo(l);
          if (info && !info.bound) {
            lines[info.multipv - 1] = info;
            onInfo?.(info);
            return;
          }
          const best = parseBestMove(l);
          if (best !== undefined) {
            this.listeners.delete(fn);
            this.searching = false;
            resolve({ lines: lines.filter(Boolean), best });
          }
        };
        this.listeners.add(fn);
        this.searching = true;
        this.t.send(`position fen ${fen}${moves.length ? ` moves ${moves.join(' ')}` : ''}`);
        this.t.send(go);
      });
    });
  }

  /** Best move at a target Elo (see `eloParams`). `maxMs` caps think time (clock). */
  async bestMove(fen: string, moves: string[], elo: number, maxMs?: number): Promise<string | null> {
    const p = eloParams(elo, ENGINE_ELO[this.kind]);
    const ms = Math.max(50, maxMs ? Math.min(p.movetimeMs, maxMs) : p.movetimeMs);
    const setup = [
      `setoption name UCI_LimitStrength value ${p.limitStrength}`,
      ...(p.uciElo !== undefined ? [`setoption name UCI_Elo value ${p.uciElo}`] : []),
      `setoption name Skill Level value ${p.skill}`,
      `setoption name MultiPV value ${p.weak?.multipv ?? 1}`,
    ];
    const r = await this.search(fen, moves, `go movetime ${ms}${p.depth ? ` depth ${p.depth}` : ''}`, setup);
    if (!p.weak) return r.best;
    const lines = r.lines.filter((l) => l.pv.length).map((l) => ({ move: l.pv[0], cp: lineCp(l.score) }));
    return pickWeakMove(lines, p.weak) ?? r.best;
  }

  analyse(fen: string, opts: { depth: number; multipv?: number; onInfo?: (l: InfoLine) => void }): Promise<AnalyseResult> {
    return this.search(
      fen,
      [],
      `go depth ${opts.depth}`,
      [
        'setoption name UCI_LimitStrength value false',
        'setoption name Skill Level value 20',
        `setoption name MultiPV value ${opts.multipv ?? 1}`,
      ],
      opts.onInfo,
    );
  }

  terminate(): void {
    this.stop();
    this.t.terminate();
  }
}

const cache = new Map<EngineKind, Promise<Engine>>();
export function getEngine(kind: EngineKind): Promise<Engine> {
  let e = cache.get(kind);
  if (!e) {
    e = Engine.create(kind);
    e.catch(() => cache.delete(kind));
    cache.set(kind, e);
  }
  return e;
}
