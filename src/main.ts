import './style.css';
import { Vector2, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Color, Square } from 'chessops/types';
import { opposite } from 'chessops/util';
import { makeSan } from 'chessops/san';
import { summarize, winPercent, whiteCp, type PlyAnalysis, type Recap } from './analysis/analyse';
import { runAnalysis } from './analysis/runner';
import { Sfx } from './audio/sfx';
import { GameController, type GameConfig, type MoveRecord } from './core/game';
import { planLuck } from './core/luck';
import { gameToPgn } from './core/pgn';
import {
  createPosition,
  fenOf,
  needsPromotion,
  parseEngineMove,
  playAndDescribe,
  positionResult,
  promotionRoles,
  resolveMove,
  uiDests,
  VARIANTS,
  type GameResult,
  type NormalMove,
  type Position,
} from './core/rules';
import { engineAvailable, engineKindFor, getEngine, type Engine } from './engine/engine';
import type { InfoLine } from './engine/uci';
import { cartoonFx } from './fx/cartoon';
import type { FxContext, FxSet } from './fx/FxSet';
import { goreFx } from './fx/gore';
import { hypeEvents } from './fx/hype';
import { Particles } from './fx/particles';
import { plainFx, returnHome } from './fx/plain';
import { animator } from './scene/anim';
import { BoardView, type Highlights } from './scene/board';
import { squareToWorld, worldToSquare } from './scene/coords';
import { ChristmasScene } from './scene/christmas';
import { animateMove, animateRecord } from './scene/moveAnimator';
import { PieceSet, type PieceView } from './scene/pieces';
import { Stage } from './scene/stage';
import { adhdOn, SettingsStore, type FxMode, type Settings } from './settings/store';
import { h, uiRoot } from './ui/dom';
import { Hud } from './ui/hud';
import { HypeOverlay } from './ui/hypeOverlay';
import { showLuckRoll } from './ui/luckWheel';
import { showMenu } from './ui/menu';
import { pickPromotion } from './ui/promotion';
import { showRecap } from './ui/recap';
import { openSettings } from './ui/settings';

const FX: Record<FxMode, FxSet> = { none: plainFx, cartoon: cartoonFx, gore: goreFx };

/** Status line + ADHD popup text for an unlucky DnD roll. */
function luckMessage(rec: MoveRecord): { status: string; hype: string } | undefined {
  const who = rec.color === 'white' ? 'White' : 'Black';
  if (rec.luck === 'fail') return { status: `🎲 ${who}'s move failed — turn skipped`, hype: 'FUMBLE!' };
  if (rec.luck === 'heart') return { status: `💔 ${who}'s ${rec.role} died of a heart attack`, hype: 'HEART ATTACK!!' };
  if (rec.luck === 'misclick') return { status: `🎯 ${who} misclicked — played ${rec.san}`, hype: 'MISCLICK!' };
  return undefined;
}

/** Height a dragged piece floats at, and how far past the edge it may be dragged. */
const DRAG_LIFT = 0.6;
const clampBoard = (v: number) => Math.max(-3.9, Math.min(3.9, v));

interface DragState {
  from: Square;
  view: PieceView;
  /** pointer-down screen position, for the drag threshold */
  x: number;
  y: number;
  active: boolean;
}

type Phase = 'menu' | 'play' | 'over' | 'review' | 'replay';

interface Review {
  /** index of last applied game move; -1 = start position */
  ply: number;
  /** scratch position when exploring off the game line */
  variation?: Position;
  bar: HTMLElement;
  lines: HTMLElement;
}

class App {
  private settings = new SettingsStore(localStorage);
  private stage = new Stage(document.getElementById('stage')!);
  private sfx = new Sfx();
  private particles = new Particles(this.stage.scene, animator);
  private board!: BoardView;
  private pieces!: PieceSet;
  private hud!: Hud;
  private hype = new HypeOverlay();
  private ctx!: FxContext;

  private phase: Phase = 'menu';
  private game: GameController | undefined;
  private gen = 0;
  private busy = false;
  private selected: Square | undefined;
  private drag: DragState | undefined;
  /** DnD roll source (swappable for tests) */
  luckRng: () => number = Math.random;
  private analysis: { plies: PlyAnalysis[]; recap: Recap } | undefined;
  private review: Review | undefined;
  private closeRecap: (() => void) | undefined;
  private lastSecond = -1;

  async init(): Promise<void> {
    const gltf = await new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}models/chess_set/chess_set.gltf`);
    new ChristmasScene(this.stage.scene, animator);
    this.board = new BoardView(gltf.scene);
    this.pieces = new PieceSet(gltf.scene);
    this.stage.scene.add(this.board.group, this.pieces.group);
    this.ctx = {
      stage: this.stage,
      pieces: this.pieces,
      board: this.board,
      sfx: this.sfx,
      anim: animator,
      particles: this.particles,
      settings: () => this.settings.get(),
    };
    this.hud = new Hud({
      onResign: () => this.resign(),
      onFlip: () => void this.stage.view(opposite(this.stage.viewSide)),
      onSettings: () => openSettings(this.settings),
      onNewGame: () => void this.newGame(),
      onPgn: () => this.copyPgn(),
    });
    this.hud.el.style.display = 'none';
    this.applySettings(this.settings.get());
    this.settings.subscribe((s, prev) => {
      if (s.fx !== prev.fx) FX[prev.fx].reset(this.ctx);
      this.applySettings(s);
    });
    this.bindPointer();
    this.bindKeys();
    this.pieces.syncTo(createPosition('standard').board);
    this.stage.start(() => this.frame());
    document.getElementById('loading')?.classList.add('done');
    await this.newGame();
  }

  private get fx(): FxSet {
    return FX[this.settings.get().fx];
  }

  private applySettings(s: Settings): void {
    animator.speed = adhdOn(s, 'fastPacing') ? 1.6 : 1;
    this.stage.sway = adhdOn(s, 'rotation') ? 0.25 : 0;
    this.hype.configure({ popups: adhdOn(s, 'popups'), combo: adhdOn(s, 'combo'), glow: adhdOn(s, 'glow') });
    this.sfx.setVolumes(s.sfxVolume, s.musicVolume);
    this.stage.setQuality(s.quality);
    if (!s.showEvalBar && this.phase === 'play') this.hud.setEval(undefined);
  }

  // ---------------------------------------------------------------- input

  private ndc(e: PointerEvent): Vector2 {
    const r = this.stage.renderer.domElement.getBoundingClientRect();
    return new Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  }

  /** Click-to-move plus drag-and-drop. Pressing a movable piece disables camera orbit until release. */
  private bindPointer(): void {
    const el = this.stage.renderer.domElement;
    let down: { x: number; y: number } | undefined;
    const endDrag = () => {
      this.stage.controls.enabled = true;
      const d = this.drag;
      this.drag = undefined;
      return d;
    };
    // capture phase: runs before OrbitControls' own pointerdown so it never starts rotating
    el.addEventListener(
      'pointerdown',
      (e) => {
        this.sfx.unlock();
        down = { x: e.clientX, y: e.clientY };
        if (this.busy || e.button !== 0) return;
        const pos = this.interactivePosition();
        const sq = this.board.pick(this.ndc(e), this.stage.camera);
        const view = sq !== undefined ? this.pieces.at(sq) : undefined;
        if (!pos || sq === undefined || !view || pos.board.get(sq)?.color !== pos.turn || !uiDests(pos).has(sq)) return;
        this.drag = { from: sq, view, x: e.clientX, y: e.clientY, active: false };
        this.stage.controls.enabled = false;
        el.setPointerCapture(e.pointerId);
      },
      { capture: true },
    );
    el.addEventListener('pointermove', (e) => {
      const d = this.drag;
      if (!d) return;
      if (!d.active) {
        if (Math.hypot(e.clientX - d.x, e.clientY - d.y) <= 6) return;
        d.active = true;
        this.selected = d.from;
        this.sfx.play('tick');
      }
      const pt = this.board.pointAt(this.ndc(e), this.stage.camera);
      if (!pt) return;
      d.view.root.position.set(clampBoard(pt.x), DRAG_LIFT, clampBoard(pt.z));
      const sq = worldToSquare(pt.x, pt.z);
      const pos = this.interactivePosition();
      const legal = sq !== undefined && !!pos && (uiDests(pos).get(d.from) ?? []).includes(sq);
      this.refreshHighlights(sq !== undefined && sq !== d.from ? { square: sq, legal } : undefined);
    });
    el.addEventListener('pointerup', (e) => {
      const d = endDrag();
      if (d?.active) {
        down = undefined;
        void this.drop(d, this.board.pick(this.ndc(e), this.stage.camera));
        return;
      }
      if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) return;
      down = undefined;
      const sq = this.board.pick(this.ndc(e), this.stage.camera);
      if (sq !== undefined) void this.onSquare(sq);
    });
    el.addEventListener('pointercancel', () => {
      const d = endDrag();
      if (d?.active) void this.rejectDrop(d);
    });
  }

  /** A dragged piece was released over `sq`. */
  private async drop(d: DragState, sq: Square | undefined): Promise<void> {
    const pos = this.interactivePosition();
    const dropAt = d.view.root.position.clone();
    const legal = !!pos && sq !== undefined && (uiDests(pos).get(d.from) ?? []).includes(sq);
    if (pos && legal) {
      this.selected = undefined;
      if (await this.commit(pos, d.from, sq, dropAt)) return;
      return this.rejectDrop(d);
    }
    if (sq === d.from) {
      // dropped back home: keep it selected so click-to-move still works
      this.busy = true;
      await returnHome(d.view, squareToWorld(d.from), this.ctx, 120);
      this.pieces.place(d.view, d.from);
      this.busy = false;
      return this.refreshHighlights();
    }
    this.selected = undefined;
    return this.rejectDrop(d);
  }

  /** Illegal drop: the effect set animates the way home (cartoon: plops down, then scurries back). */
  private async rejectDrop(d: DragState): Promise<void> {
    this.busy = true;
    this.refreshHighlights();
    const p = d.view.root.position;
    const at = new Vector3(clampBoard(p.x), 0, clampBoard(p.z));
    const home = squareToWorld(d.from);
    const fx = this.fx;
    if (fx.reject) await fx.reject(d.view, at, home, this.ctx);
    else await returnHome(d.view, home, this.ctx);
    if (this.pieces.at(d.from) === d.view) this.pieces.place(d.view, d.from);
    this.busy = false;
    this.refreshHighlights();
  }

  private bindKeys(): void {
    window.addEventListener('keydown', (e) => {
      if (this.phase !== 'review' || !this.game) return;
      const n = this.game.records.length;
      if (e.key === 'ArrowLeft') void this.reviewGo(this.review!.ply - 1);
      else if (e.key === 'ArrowRight') void this.reviewGo(this.review!.ply + 1);
      else if (e.key === 'Home') void this.reviewGo(-1);
      else if (e.key === 'End') void this.reviewGo(n - 1);
    });
  }

  /** The position the user is currently interacting with. */
  private interactivePosition(): Position | undefined {
    if (this.phase === 'play' && this.game?.isHumanTurn()) return this.game.position;
    if (this.phase === 'review' && this.review && this.game) {
      const pos = this.review.variation?.clone() ?? this.reviewPosition()!;
      return positionResult(pos) ? undefined : pos;
    }
    return undefined;
  }

  private async onSquare(sq: Square): Promise<void> {
    if (this.busy) return;
    const pos = this.interactivePosition();
    if (!pos) return;
    const dests = uiDests(pos);
    if (this.selected !== undefined && dests.get(this.selected)?.includes(sq)) {
      const from = this.selected;
      this.selected = undefined;
      if (!(await this.commit(pos, from, sq))) this.refreshHighlights();
      return;
    }
    const p = pos.board.get(sq);
    this.selected = p && p.color === pos.turn && dests.has(sq) && this.selected !== sq ? sq : undefined;
    if (this.selected !== undefined) this.sfx.play('tick');
    this.refreshHighlights();
  }

  /** Play a legal UI move (asks for the promotion piece). False if cancelled / rejected. */
  private async commit(pos: Position, from: Square, to: Square, dropAt?: Vector3): Promise<boolean> {
    let promo;
    if (needsPromotion(pos, from, to)) {
      promo = await pickPromotion(pos.turn, promotionRoles(pos));
      if (!promo) return false;
    }
    if (this.phase === 'play') return this.humanMove(from, to, promo, dropAt);
    return this.exploreMove(pos, from, to, promo, dropAt);
  }

  private refreshHighlights(hover?: Highlights['hover']): void {
    const pos = this.phase === 'review' ? (this.review?.variation ?? this.reviewPosition()) : this.game?.position;
    if (!pos) return this.board.setHighlights({});
    const last = this.phase === 'review' ? this.reviewLast() : this.game?.records.at(-1);
    const dests = this.selected !== undefined ? (uiDests(pos).get(this.selected) ?? []) : [];
    this.board.setHighlights({
      selected: this.selected,
      dests,
      captureDests: dests.filter((d) => pos.board.get(d)?.color === opposite(pos.turn)),
      lastMove: last ? [last.from, last.to] : undefined,
      check: pos.isCheck() ? pos.board.kingOf(pos.turn) : undefined,
      hover,
    });
  }

  // ---------------------------------------------------------------- game flow

  async newGame(): Promise<void> {
    this.gen++;
    this.closeRecap?.();
    this.closeRecap = undefined;
    this.leaveReview();
    this.phase = 'menu';
    this.hud.el.style.display = 'none';
    const cfg = await showMenu();
    this.sfx.unlock();
    this.startGame(cfg);
  }

  private startGame(cfg: GameConfig): void {
    const gen = ++this.gen;
    this.game = new GameController(cfg);
    this.analysis = undefined;
    this.selected = undefined;
    this.busy = false;
    this.resetBoard(this.game.position);
    this.phase = 'play';
    this.hype.reset();
    const engineName = `🤖 Stockfish ${cfg.engineElo}`;
    const name = (c: Color) => (cfg.mode === 'local' ? (c === 'white' ? 'Player 1' : 'Player 2') : c === cfg.humanColor ? 'You' : engineName);
    this.hud.el.style.display = '';
    this.hud.setToolbarVisible(true);
    this.hud.setNames(name('white'), name('black'));
    this.hud.setCaptured([]);
    this.hud.setMoves([]);
    this.hud.setEval(undefined);
    const variant = VARIANTS.find((v) => v.id === cfg.variant)!.label;
    this.hud.setStatus(`${cfg.luck ? '🎲 DnD · ' : ''}${variant}${cfg.variant === 'chess960' ? ` #${cfg.chess960Index}` : ''} — ${this.turnText()}`);
    this.updateClocks();
    void this.stage.view(cfg.mode === 'engine' ? cfg.humanColor : 'white');
    this.sfx.play('jingle');
    this.refreshHighlights();
    if (this.needsEngine()) {
      void this.engine().then((e) => e?.configure(cfg.variant)).then(() => {
        if (gen === this.gen) void this.maybeEngineTurn();
      });
    }
  }

  private needsEngine(): boolean {
    const g = this.game;
    return !!g && engineAvailable(g.config.variant) && (g.config.mode === 'engine' || this.settings.get().showEvalBar);
  }

  private async engine(): Promise<Engine | undefined> {
    if (!this.game || !engineAvailable(this.game.config.variant)) return undefined;
    try {
      return await getEngine(engineKindFor(this.game.config.variant));
    } catch (e) {
      this.hud.setStatus(`Engine failed to load: ${(e as Error).message}`);
      return undefined;
    }
  }

  private resetBoard(pos: Position): void {
    for (const f of Object.values(FX)) f.reset(this.ctx);
    this.particles.clear();
    this.pieces.clear();
    this.pieces.syncTo(pos.board);
    this.board.setArrows([]);
  }

  private turnText(): string {
    const g = this.game!;
    if (g.config.mode === 'engine') return g.isHumanTurn() ? 'Your move' : 'Stockfish is thinking…';
    return `${g.turn === 'white' ? 'White' : 'Black'} to move`;
  }

  private async humanMove(from: Square, to: Square, promo?: Parameters<GameController['tryMove']>[2], dropAt?: Vector3): Promise<boolean> {
    const g = this.game;
    const move = g?.resolve(from, to, promo);
    if (!g || !move) return false;
    const gen = this.gen;
    const rec = await this.decide(move, g.config.mode === 'engine' ? 'You' : g.turn === 'white' ? 'White' : 'Black');
    if (rec && gen === this.gen) await this.playRecord(rec, dropAt);
    return true;
  }

  /** DnD mode: roll the luck wheel (or ADHD slots) for `move`, then apply the outcome. Clock is held during the spin. */
  private async decide(move: NormalMove, who: string): Promise<MoveRecord | undefined> {
    const g = this.game!;
    if (!g.config.luck) return g.applyPlan({ outcome: 'success', intended: move });
    const gen = this.gen;
    const plan = planLuck(g.position, move, this.luckRng);
    this.busy = true;
    const clock = g.clock;
    const running = clock?.active;
    if (running) clock.pause(performance.now());
    try {
      await showLuckRoll(plan.outcome, { who, slots: this.settings.get().adhd, speed: animator.speed, sfx: this.sfx });
    } finally {
      if (running && gen === this.gen && !g.over) clock.start(running, performance.now());
    }
    if (gen !== this.gen || g.over) return undefined;
    return g.applyPlan(plan);
  }

  private async playRecord(rec: MoveRecord, dropAt?: Vector3): Promise<void> {
    const game = this.game!;
    const gen = this.gen;
    this.busy = true;
    this.board.setHighlights({ lastMove: [rec.from, rec.to] });
    await animateRecord(rec, this.fx, this.ctx, game.position.board, dropAt);
    if (gen !== this.gen) return;
    this.busy = false;
    this.afterMove(rec);
  }

  private afterMove(rec: MoveRecord): void {
    const g = this.game!;
    this.refreshHighlights();
    this.hud.setMoves(g.records);
    this.hud.setCaptured(g.records);
    if (rec.check) this.sfx.play('check');
    const s = this.settings.get();
    const luckNote = luckMessage(rec);
    if (s.adhd) {
      const ev = rec.kind === 'move' ? hypeEvents(g.records, g.position, g.over) : [];
      if (luckNote) ev.unshift({ text: luckNote.hype, level: rec.kind === 'heart' ? 3 : 2 });
      this.hype.tick(ev.length > 0);
      if (ev.length) {
        const lvl = Math.max(...ev.map((e) => e.level));
        this.hype.show(ev);
        if (adhdOn(s, 'shake')) this.stage.shake(0.12 * lvl);
        if (adhdOn(s, 'zoom')) this.stage.bump(2 + lvl * 1.5);
        if (adhdOn(s, 'sounds')) this.sfx.play('hype', lvl / 2);
        if (adhdOn(s, 'confetti')) {
          const at = (this.pieces.at(rec.to)?.root.position ?? new Vector3()).clone().setY(1.2);
          this.particles.burst({ at, count: 30 * lvl, color: [0xff3040, 0xffd54a, 0x30ff60, 0x40a0ff, 0xffffff], glow: true, speed: 5, up: 4, gravity: 6 });
        }
      } else if (adhdOn(s, 'zoom')) {
        this.stage.bump(1.2);
      }
    }
    if (g.over) return void this.endGame(g.result!);
    this.hud.setStatus(luckNote ? `${luckNote.status} · ${this.turnText()}` : this.turnText());
    if (this.settings.get().showEvalBar) void this.updateEvalBar();
    if (g.config.mode === 'local' && this.settings.get().autoFlip) void this.stage.view(g.turn);
    void this.maybeEngineTurn();
  }

  private async updateEvalBar(): Promise<void> {
    const g = this.game;
    const e = await this.engine();
    // in engine games evaluating would steal the engine's thinking time: evaluate only on the human's turn
    if (!g || !e || (g.config.mode === 'engine' && !g.isHumanTurn())) return;
    const fen = g.records.at(-1)?.fenAfter ?? g.startFen;
    const turn = g.turn;
    const r = await e.analyse(fen, { depth: 11 });
    if (g !== this.game || this.phase !== 'play' || !r.lines[0]) return;
    this.hud.setEval(winPercent(whiteCp(r.lines[0].score, turn)));
  }

  private async maybeEngineTurn(): Promise<void> {
    const g = this.game;
    if (!g || g.over || g.config.mode !== 'engine' || g.isHumanTurn() || this.busy) return;
    const gen = this.gen;
    const e = await this.engine();
    if (!e) return;
    this.hud.setStatus('Stockfish is thinking…');
    const left = g.clock?.remaining(g.turn, performance.now());
    const t0 = performance.now();
    const start = g.engineStart();
    const uci = await e.bestMove(start.fen, start.moves, g.config.engineElo, left ? left / 25 : undefined);
    // tiny human-like pause so instant replies don't feel robotic
    const minThink = 350 - (performance.now() - t0);
    if (minThink > 0) await new Promise((r) => setTimeout(r, minThink));
    if (gen !== this.gen || g.over) return;
    const move = uci ? g.parseEngine(uci) : undefined;
    if (!move) {
      this.hud.setStatus(`Engine returned an unusable move (${uci ?? 'none'})`);
      return;
    }
    const rec = await this.decide(move, 'Stockfish');
    if (rec && gen === this.gen) await this.playRecord(rec);
  }

  private resign(): void {
    const g = this.game;
    if (!g || g.over || this.phase !== 'play') return;
    const color = g.config.mode === 'engine' ? g.config.humanColor : g.turn;
    if (!confirm(`${color === 'white' ? 'White' : 'Black'} resigns?`)) return;
    this.endGame(g.resign(color));
  }

  private resultText(r: GameResult): { title: string; subtitle: string; good: boolean } {
    const g = this.game!;
    const reasons: Record<GameResult['reason'], string> = {
      checkmate: 'by checkmate',
      stalemate: 'by stalemate',
      insufficient: 'insufficient material',
      variant: 'by variant rule',
      threefold: 'threefold repetition',
      fifty: 'fifty-move rule',
      timeout: 'on time',
      resign: 'by resignation',
    };
    if (!r.winner) return { title: '🤝 Draw', subtitle: `Draw — ${reasons[r.reason]}`, good: true };
    const who = r.winner === 'white' ? 'White' : 'Black';
    if (g.config.mode === 'engine') {
      const won = r.winner === g.config.humanColor;
      return { title: won ? '🎉 You win!' : '☃️ Stockfish wins', subtitle: `${who} wins ${reasons[r.reason]}`, good: won };
    }
    return { title: `🏆 ${who} wins!`, subtitle: `${who} wins ${reasons[r.reason]}`, good: true };
  }

  private endGame(r: GameResult): void {
    if (this.phase !== 'play') return;
    this.phase = 'over';
    this.selected = undefined;
    this.refreshHighlights();
    this.updateClocks();
    const t = this.resultText(r);
    this.sfx.play(t.good ? 'fanfare' : 'lose');
    if (t.good) {
      for (let i = 0; i < 5; i++)
        window.setTimeout(() => this.particles.burst({ at: this.boardRandom(), count: 60, color: [0xff3040, 0xffd54a, 0x30ff60, 0xffffff], glow: true, speed: 6, up: 6, gravity: 5 }), i * 250);
    }
    this.hud.setStatus(t.subtitle);
    const game = this.game;
    window.setTimeout(() => {
      if (this.game === game && this.phase === 'over') this.openRecap();
    }, 1200);
  }

  private boardRandom(): Vector3 {
    return new Vector3((Math.random() - 0.5) * 6, 2, (Math.random() - 0.5) * 6);
  }

  private openRecap(): void {
    const g = this.game;
    if (!g?.result) return;
    const t = this.resultText(g.result);
    this.hud.setToolbarVisible(false);
    this.closeRecap = showRecap({
      title: t.title,
      subtitle: t.subtitle,
      cached: this.analysis,
      analyse: (onProgress) => this.analyse(onProgress),
      review: (ply) => void this.enterReview(ply),
      replay: () => void this.replay(),
      newGame: () => void this.newGame(),
      pgn: () => this.copyPgn(),
    });
  }

  private async analyse(onProgress: (d: number, t: number) => void): Promise<{ plies: PlyAnalysis[]; recap: Recap }> {
    const g = this.game!;
    if (this.analysis) return this.analysis;
    const e = await this.engine();
    if (!e) throw new Error('engine unavailable for this variant (needs cross-origin isolation)');
    await e.configure(g.config.variant);
    const plies = await runAnalysis(e, { variant: g.config.variant, startFen: g.startFen, records: g.records, depth: 13, onProgress });
    this.analysis = { plies, recap: summarize(plies) };
    return this.analysis;
  }

  private copyPgn(): void {
    if (!this.game) return;
    const pgn = gameToPgn(this.game);
    void navigator.clipboard?.writeText(pgn).then(
      () => this.hud.setStatus('PGN copied to clipboard 📋'),
      () => prompt('PGN', pgn),
    );
  }

  // ---------------------------------------------------------------- review / replay

  private reviewPosition(): Position | undefined {
    const g = this.game;
    const r = this.review;
    if (!g || !r) return undefined;
    return createPosition(g.config.variant, { fen: r.ply < 0 ? g.startFen : g.records[r.ply].fenAfter });
  }

  private reviewLast() {
    const r = this.review;
    return r && r.ply >= 0 ? this.game?.records[r.ply] : undefined;
  }

  private async enterReview(ply: number): Promise<void> {
    const g = this.game;
    if (!g) return;
    this.phase = 'review';
    this.hud.setToolbarVisible(false);
    const btn = (label: string, title: string, fn: () => void) => h('button', { class: 'ghost', title, onclick: fn }, label);
    const n = g.records.length;
    const bar = h('div', { class: 'anal-bar' },
      btn('⏮', 'Start (Home)', () => void this.reviewGo(-1)),
      btn('◀', 'Back (←)', () => void this.reviewGo(this.review!.ply - 1)),
      btn('▶', 'Forward (→)', () => void this.reviewGo(this.review!.ply + 1)),
      btn('⏭', 'End (End)', () => void this.reviewGo(n - 1)),
      btn('📊 Summary', 'Back to summary', () => {
        this.leaveReview();
        this.phase = 'over';
        this.openRecap();
      }),
      h('button', { onclick: () => void this.newGame() }, '🎁 New'),
    );
    const lines = h('div', { class: 'lines' }, 'Engine lines…');
    this.hud.side.prepend(lines);
    uiRoot().append(bar);
    this.review = { ply: -2, bar, lines };
    this.hud.setStatus('Review — click pieces to explore variations');
    await this.reviewGo(ply);
  }

  private leaveReview(): void {
    if (!this.review) return;
    this.review.bar.remove();
    this.review.lines.remove();
    this.review = undefined;
    this.board.setArrows([]);
    void this.engine().then((e) => e?.stop());
  }

  private async reviewGo(ply: number): Promise<void> {
    const g = this.game;
    const r = this.review;
    if (!g || !r || this.busy) return;
    const target = Math.max(-1, Math.min(g.records.length - 1, ply));
    const wasOnLine = !r.variation;
    this.selected = undefined;
    if (wasOnLine && target === r.ply + 1 && target >= 0) {
      // step forward: animate with the active effect set
      r.ply = target;
      this.busy = true;
      this.board.setArrows([]);
      await animateRecord(g.records[target], this.fx, this.ctx, createPosition(g.config.variant, { fen: g.records[target].fenAfter }).board);
      this.busy = false;
      if (this.review !== r) return;
    } else {
      r.ply = target;
      r.variation = undefined;
      this.resetBoard(this.reviewPosition()!);
    }
    this.renderReview();
  }

  private renderReview(): void {
    const g = this.game!;
    const r = this.review!;
    const classes = this.analysis?.plies.map((p) => p.classification);
    this.hud.setMoves(g.records, { current: r.ply, classes, onClick: (p) => void this.reviewGo(p) });
    this.refreshHighlights();
    const cur = r.ply >= 0 ? this.analysis?.plies[r.ply] : undefined;
    const pos = r.variation ?? this.reviewPosition()!;
    this.hud.setEval(cur && !r.variation ? (cur.mover === 'white' ? cur.winAfter : 100 - cur.winAfter) : undefined);
    if (cur) {
      this.hud.setStatus(`${cur.san}: ${cur.classification}${cur.bestSan && cur.classification !== 'best' && cur.classification !== 'brilliant' ? ` — best was ${cur.bestSan}` : ''}`);
    } else if (r.variation) this.hud.setStatus('Exploring a variation — ⏮/◀/▶ return to the game line');
    else this.hud.setStatus('Review — click pieces to explore variations');
    void this.liveLines(pos);
  }

  private async liveLines(pos: Position): Promise<void> {
    const r = this.review;
    const e = await this.engine();
    if (!r || !e) {
      if (r) r.lines.textContent = 'Engine unavailable for this variant.';
      return;
    }
    e.stop();
    if (positionResult(pos)) {
      r.lines.textContent = 'Game over in this position.';
      this.board.setArrows([]);
      return;
    }
    const fen = fenOf(pos);
    const render = (lines: InfoLine[]) => {
      if (this.review !== r) return;
      r.lines.replaceChildren(
        ...lines.filter(Boolean).map((l) => {
          const cp = whiteCp(l.score, pos.turn);
          const sc = l.score.mate !== undefined ? `#${cp > 0 ? '' : '-'}${Math.abs(l.score.mate)}` : `${cp > 0 ? '+' : ''}${(cp / 100).toFixed(2)}`;
          return h('div', { class: 'ln' }, h('span', { class: 'sc' }, sc), ` ${pvSan(pos, l.pv.slice(0, 8))}`, h('small', { style: 'opacity:.5' }, ` d${l.depth}`));
        }),
      );
      const arrows = lines.filter(Boolean).slice(0, 3).map((l, i) => {
        const m = parseEngineMove(pos, l.pv[0]);
        if (!m) return undefined;
        const d = playAndDescribe(pos.clone(), m);
        return { from: d.from, to: d.to, color: [0x30d158, 0x4aa8ff, 0xb084ff][i], opacity: 0.8 - i * 0.2 };
      });
      this.board.setArrows(arrows.filter((a): a is NonNullable<typeof a> => !!a));
      if (!r.variation && lines[0]) this.hud.setEval(winPercent(whiteCp(lines[0].score, pos.turn)));
    };
    const acc: InfoLine[] = [];
    let last = 0;
    await e.analyse(fen, {
      depth: 18,
      multipv: 3,
      onInfo: (l) => {
        acc[l.multipv - 1] = l;
        const now = performance.now();
        if (now - last > 150) {
          last = now;
          render(acc);
        }
      },
    });
    render(acc);
  }

  private async exploreMove(pos: Position, from: Square, to: Square, promo?: Parameters<typeof resolveMove>[3], dropAt?: Vector3): Promise<boolean> {
    const r = this.review;
    const move = resolveMove(pos, from, to, promo);
    if (!r || !move) return false;
    const desc = playAndDescribe(pos, move);
    r.variation = pos;
    this.busy = true;
    this.board.setArrows([]);
    await animateMove(desc, this.fx, this.ctx, pos.board, dropAt);
    this.busy = false;
    if (this.review !== r) return true;
    this.board.setHighlights({ lastMove: [desc.from, desc.to], check: pos.isCheck() ? pos.board.kingOf(pos.turn) : undefined });
    this.hud.setStatus(`Variation: ${desc.san} — ⏮/◀/▶ return to the game line`);
    void this.liveLines(pos);
    return true;
  }

  private async replay(): Promise<void> {
    const g = this.game;
    if (!g) return;
    const gen = ++this.gen;
    this.phase = 'replay';
    this.hud.setToolbarVisible(false);
    const stop = h('div', { class: 'anal-bar' }, h('button', { onclick: () => {
      this.gen++;
      stop.remove();
      this.phase = 'over';
      this.resetBoard(g.position);
      this.openRecap();
    } }, '⏹ Stop replay'));
    uiRoot().append(stop);
    this.resetBoard(createPosition(g.config.variant, { fen: g.startFen }));
    for (let i = 0; i < g.records.length; i++) {
      await new Promise((res) => setTimeout(res, 380 / animator.speed));
      if (gen !== this.gen) return;
      const rec = g.records[i];
      this.board.setHighlights({ lastMove: [rec.from, rec.to] });
      this.hud.setMoves(g.records, { current: i });
      await animateRecord(rec, this.fx, this.ctx, createPosition(g.config.variant, { fen: rec.fenAfter }).board);
      if (rec.check) this.sfx.play('check');
      if (gen !== this.gen) return;
    }
    await new Promise((res) => setTimeout(res, 1200));
    if (gen !== this.gen) return;
    stop.remove();
    this.phase = 'over';
    this.openRecap();
  }

  // ---------------------------------------------------------------- per-frame

  private frame(): void {
    if (this.phase !== 'play' || !this.game) return;
    this.updateClocks();
    const flag = this.game.checkFlag();
    if (flag) {
      void this.engine().then((e) => e?.stop());
      this.endGame(flag);
    }
  }

  private updateClocks(): void {
    const c = this.game?.clock;
    if (!c) return this.hud.setClocks(undefined, undefined, this.phase === 'play' ? this.game?.turn : undefined);
    const now = performance.now();
    const w = c.remaining('white', now);
    const b = c.remaining('black', now);
    this.hud.setClocks(w, b, c.active ?? (this.phase === 'play' ? this.game?.turn : undefined));
    const mine = c.active ? c.remaining(c.active, now) : Infinity;
    const sec = Math.ceil(mine / 1000);
    if (mine < 10_000 && sec !== this.lastSecond && this.game?.isHumanTurn()) {
      this.lastSecond = sec;
      this.sfx.play('tick');
    }
  }
}

function pvSan(start: Position, pv: string[]): string {
  const pos = start.clone();
  const out: string[] = [];
  for (const u of pv) {
    const m = parseEngineMove(pos, u);
    if (!m) break;
    const num = pos.turn === 'white' ? `${pos.fullmoves}. ` : out.length === 0 ? `${pos.fullmoves}… ` : '';
    out.push(num + makeSan(pos, m));
    pos.play(m);
  }
  return out.join(' ');
}


const app = new App();
if (import.meta.env.DEV) (window as unknown as { __xmas: App }).__xmas = app;
app.init().catch((e: unknown) => {
  console.error(e);
  const l = document.getElementById('loading');
  if (l) l.innerHTML = `<div class="loading-inner">☃️<p>Failed to start: ${(e as Error).message}</p></div>`;
});
