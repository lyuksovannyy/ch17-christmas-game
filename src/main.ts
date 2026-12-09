import './style.css';
import type { Board } from 'chessops/board';
import type { Color, Square } from 'chessops/types';
import { opposite } from 'chessops/util';
import { makeSan } from 'chessops/san';
import { summarize, winPercent, whiteCp, type PlyAnalysis, type Recap } from './analysis/analyse';
import { runAnalysis } from './analysis/runner';
import { Sfx } from './audio/sfx';
import { GameController, ILLEGAL_LIMIT, type GameConfig, type MoveRecord } from './core/game';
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
import { hypeEvents } from './fx/hype';
import { animator } from './scene/anim';
import { adhdOn, SettingsStore, type Settings, type ViewMode } from './settings/store';
import { h, uiRoot } from './ui/dom';
import { Hud } from './ui/hud';
import { HypeOverlay } from './ui/hypeOverlay';
import { showLuckRoll } from './ui/luckWheel';
import { showMenu } from './ui/menu';
import { pickPromotion } from './ui/promotion';
import { showRecap } from './ui/recap';
import { openSettings } from './ui/settings';
import type { Arrow, BoardRenderer, Highlights } from './view/types';
import { View2D } from './view2d/View2D';

/** Status line + ADHD popup text for an unlucky DnD roll. */
function luckMessage(rec: MoveRecord): { status: string; hype: string } | undefined {
  const who = rec.color === 'white' ? 'White' : 'Black';
  if (rec.luck === 'fail') return { status: `🎲 ${who}'s move failed — turn skipped`, hype: 'FUMBLE!' };
  if (rec.luck === 'heart') return { status: `💔 ${who}'s ${rec.role} died of a heart attack`, hype: 'HEART ATTACK!!' };
  if (rec.luck === 'misclick') return { status: `🎯 ${who} misclicked — played ${rec.san}`, hype: 'MISCLICK!' };
  return undefined;
}

interface DragState {
  from: Square;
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
  private sfx = new Sfx();
  /** active renderer; the other one (if ever created) is hidden and idle */
  private renderer!: BoardRenderer;
  private views: Partial<Record<ViewMode, BoardRenderer>> = {};
  /** what the board shows, so a renderer switch can rebuild it */
  private shown: Board = createPosition('standard').board;
  private hl: Highlights = {};
  private arrows: Arrow[] = [];
  private hud!: Hud;
  private hype = new HypeOverlay();

  private phase: Phase = 'menu';
  private game: GameController | undefined;
  private gen = 0;
  private busy = false;
  private selected: Square | undefined;
  /** matchmaking touch-move: the piece the player has touched and must move */
  private touched: Square | undefined;
  private drag: DragState | undefined;
  /** DnD roll source (swappable for tests) */
  luckRng: () => number = Math.random;
  private analysis: { plies: PlyAnalysis[]; recap: Recap } | undefined;
  private review: Review | undefined;
  private closeRecap: (() => void) | undefined;
  private lastSecond = -1;

  async init(): Promise<void> {
    this.hud = new Hud({
      onResign: () => this.resign(),
      onFlip: () => void this.renderer.view(opposite(this.renderer.viewSide)),
      onToggleView: () => this.settings.update({ view: this.settings.get().view === '3d' ? '2d' : '3d' }),
      onSettings: () => openSettings(this.settings),
      onNewGame: () => void this.newGame(),
      onPgn: () => this.copyPgn(),
    });
    this.hud.el.style.display = 'none';
    await this.useView(this.settings.get().view);
    this.applySettings(this.settings.get());
    this.settings.subscribe((s, prev) => {
      if (s.fx !== prev.fx) for (const v of Object.values(this.views)) v.resetFx(prev.fx);
      this.applySettings(s);
      if (s.view !== prev.view) void this.useView(s.view);
    });
    this.bindKeys();
    this.loop();
    document.getElementById('loading')?.classList.add('done');
    await this.newGame();
  }

  /** Switch renderer. three.js is only downloaded the first time 3D is shown. */
  private async useView(mode: ViewMode): Promise<void> {
    let r = this.views[mode];
    if (!r) {
      if (mode === '3d') {
        const loading = document.getElementById('loading');
        const first = !this.renderer;
        loading?.classList.remove('done');
        try {
          const { View3D } = await import('./view3d/View3D');
          r = await View3D.create(document.getElementById('stage')!, this.sfx, () => this.settings.get());
        } catch (e) {
          console.error(e);
          this.hud.setStatus(`3D view failed to load: ${(e as Error).message}`);
          if (first) await this.useView('2d');
          this.settings.update({ view: '2d' });
          return;
        } finally {
          if (!first) loading?.classList.add('done');
        }
      } else r = new View2D(this.sfx, () => this.settings.get());
      this.views[mode] = r;
      this.bindPointer(r);
    }
    const prev = this.renderer;
    if (prev === r) return;
    if (prev && this.settings.get().view !== mode) return r.setActive(false); // switched again while loading
    if (prev) {
      prev.dragEnd();
      prev.setActive(false);
    }
    this.drag = undefined;
    this.renderer = r;
    r.setActive(true);
    r.applySettings(this.settings.get());
    r.setDecor(!this.game?.config.tournament);
    r.reset(this.shown);
    r.setHighlights(this.hl);
    r.setArrows(this.arrows);
    await r.view(prev?.viewSide ?? r.viewSide, false);
  }

  private loop(): void {
    let last = performance.now();
    const tick = (t: number) => {
      const dt = Math.min(0.05, Math.max(0, (t - last) / 1000));
      last = t;
      animator.update(dt);
      this.renderer.frame(dt);
      this.frame();
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  private applySettings(s: Settings): void {
    animator.speed = adhdOn(s, 'fastPacing') ? 1.6 : 1;
    this.hype.configure({ popups: adhdOn(s, 'popups'), combo: adhdOn(s, 'combo'), glow: adhdOn(s, 'glow') });
    this.sfx.setVolumes(s.sfxVolume, s.musicVolume);
    this.renderer?.applySettings(s);
    this.hud?.setViewLabel(s.view);
    if (!this.evalBarOn() && this.phase === 'play') this.hud.setEval(undefined);
  }

  private setHighlights(h: Highlights): void {
    this.hl = h;
    this.renderer.setHighlights(h);
  }

  private setArrows(list: Arrow[]): void {
    this.arrows = list;
    this.renderer.setArrows(list);
  }

  private play(rec: MoveRecord, finalBoard: Board, fromDrag = false): Promise<void> {
    this.shown = finalBoard.clone();
    return this.renderer.playRecord(rec, finalBoard, fromDrag);
  }

  // ---------------------------------------------------------------- input

  /** Click-to-move plus drag-and-drop on one renderer's element. Pressing a movable piece grabs it (3D: no orbit). */
  private bindPointer(r: BoardRenderer): void {
    const el = r.el;
    let down: { x: number; y: number } | undefined;
    const live = () => this.renderer === r;
    const endDrag = () => {
      r.dragEnd();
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
        if (!live() || this.busy || e.button !== 0) return;
        const pos = this.interactivePosition();
        const sq = r.squareAt(e.clientX, e.clientY);
        if (!pos || sq === undefined || !r.hasPiece(sq) || pos.board.get(sq)?.color !== pos.turn) return;
        if (this.strict) {
          if (this.touched !== undefined && sq !== this.touched) return this.touchMoveNote();
        } else if (!uiDests(pos).has(sq)) return;
        this.drag = { from: sq, x: e.clientX, y: e.clientY, active: false };
        r.dragStart(sq);
        el.setPointerCapture(e.pointerId);
      },
      { capture: true },
    );
    el.addEventListener('pointermove', (e) => {
      const d = this.drag;
      if (!d || !live()) return;
      if (!d.active) {
        if (Math.hypot(e.clientX - d.x, e.clientY - d.y) <= 6) return;
        d.active = true;
        this.selected = d.from;
        this.touch(d.from);
        this.sfx.play('tick');
      }
      const sq = r.dragMove(e.clientX, e.clientY);
      const pos = this.interactivePosition();
      const legal = this.strict ? undefined : sq !== undefined && !!pos && (uiDests(pos).get(d.from) ?? []).includes(sq);
      this.refreshHighlights(sq !== undefined && sq !== d.from ? { square: sq, legal } : undefined);
    });
    el.addEventListener('pointerup', (e) => {
      if (!live()) return;
      const d = endDrag();
      if (d?.active) {
        down = undefined;
        void this.drop(d, r.squareAt(e.clientX, e.clientY));
        return;
      }
      if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) return;
      down = undefined;
      const sq = r.squareAt(e.clientX, e.clientY);
      if (sq !== undefined) void this.onSquare(sq);
    });
    el.addEventListener('pointercancel', () => {
      if (!live()) return;
      const d = endDrag();
      if (d?.active) void this.rejectDrop(d);
    });
  }

  /** A dragged piece was released over `sq`. */
  private async drop(d: DragState, sq: Square | undefined): Promise<void> {
    const pos = this.interactivePosition();
    const legal = !!pos && sq !== undefined && (uiDests(pos).get(d.from) ?? []).includes(sq);
    if (pos && legal) {
      this.selected = undefined;
      if (await this.commit(pos, d.from, sq, true)) return;
      return this.rejectDrop(d);
    }
    if (sq === d.from || (this.strict && sq === undefined)) {
      // dropped back home (or off the board in matchmaking): keep it selected so click-to-move still works
      this.busy = true;
      await this.renderer.dragHome(d.from);
      this.busy = false;
      return this.refreshHighlights();
    }
    if (this.strict && pos && sq !== undefined) return this.illegalMove(d);
    this.selected = undefined;
    return this.rejectDrop(d);
  }

  /** Matchmaking applies to the live game only; review/analysis afterwards has every hint. */
  private get strict(): boolean {
    return this.phase === 'play' && !!this.game?.config.tournament;
  }

  /** Touch-move: touching a piece that can move commits the player to moving it. */
  private touch(sq: Square): void {
    const pos = this.game?.position;
    if (this.strict && pos && uiDests(pos).has(sq)) this.touched = sq;
  }

  private touchMoveNote(): void {
    const p = this.touched !== undefined ? this.game?.position.board.get(this.touched) : undefined;
    this.sfx.play('bonk');
    if (p) this.hud.setStatus(`✋ Touch-move: you touched your ${p.role}, you must move it`);
  }

  /** Matchmaking: an illegal move is taken back; the 2nd one loses. */
  private async illegalMove(d?: DragState): Promise<void> {
    const g = this.game;
    if (!g) return;
    const color = g.turn;
    this.sfx.play('bonk');
    this.selected = this.touched;
    if (d) await this.rejectDrop(d);
    else this.refreshHighlights();
    const res = g.illegalAttempt(color);
    if (res) return this.endGame(res);
    const who = g.config.mode === 'engine' ? 'You' : color === 'white' ? 'White' : 'Black';
    const left = ILLEGAL_LIMIT - g.illegal[color];
    this.hud.setStatus(`⛔ Illegal move — ${who} warned${g.clock ? ', opponent +2:00' : ''}. ${left === 1 ? 'Next illegal move loses!' : ''}`);
    this.updateClocks();
  }

  /** Illegal drop: the effect set animates the way home (cartoon: plops down, then scurries back). */
  private async rejectDrop(d: DragState): Promise<void> {
    this.busy = true;
    this.refreshHighlights();
    await this.renderer.dragReject(d.from);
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
    if (this.strict) return this.onSquareStrict(pos, sq);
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

  /** Click-to-move under matchmaking rules: no hints, touch-move, illegal attempts count. */
  private async onSquareStrict(pos: Position, sq: Square): Promise<void> {
    const own = pos.board.get(sq)?.color === pos.turn;
    if (own) {
      if (this.touched !== undefined && sq !== this.touched) return this.touchMoveNote();
      this.selected = this.selected === sq && this.touched === undefined ? undefined : sq;
      if (this.selected !== undefined) {
        this.touch(sq);
        this.sfx.play('tick');
      }
      return this.refreshHighlights();
    }
    const from = this.selected;
    if (from === undefined) return;
    if (!uiDests(pos).get(from)?.includes(sq)) return this.illegalMove();
    this.selected = undefined;
    if (!(await this.commit(pos, from, sq))) this.refreshHighlights();
  }

  /** Play a legal UI move (asks for the promotion piece). False if cancelled / rejected. */
  private async commit(pos: Position, from: Square, to: Square, fromDrag = false): Promise<boolean> {
    let promo;
    if (needsPromotion(pos, from, to)) {
      promo = await pickPromotion(pos.turn, promotionRoles(pos));
      if (!promo) return false;
    }
    if (this.phase === 'play') return this.humanMove(from, to, promo, fromDrag);
    return this.exploreMove(pos, from, to, promo, fromDrag);
  }

  private refreshHighlights(hover?: Highlights['hover']): void {
    const pos = this.phase === 'review' ? (this.review?.variation ?? this.reviewPosition()) : this.game?.position;
    if (!pos) return this.setHighlights({});
    const last = this.phase === 'review' ? this.reviewLast() : this.game?.records.at(-1);
    const hints = !this.strict;
    const dests = hints && this.selected !== undefined ? (uiDests(pos).get(this.selected) ?? []) : [];
    this.setHighlights({
      selected: this.selected,
      dests,
      captureDests: dests.filter((d) => pos.board.get(d)?.color === opposite(pos.turn)),
      lastMove: last ? [last.from, last.to] : undefined,
      check: hints && pos.isCheck() ? pos.board.kingOf(pos.turn) : undefined,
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
    this.touched = undefined;
    this.busy = false;
    for (const v of Object.values(this.views)) v.setDecor(!cfg.tournament);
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
    this.hud.setStatus(`${cfg.tournament ? '🏆 Matchmaking · ' : ''}${cfg.luck ? '🎲 DnD · ' : ''}${variant}${cfg.variant === 'chess960' ? ` #${cfg.chess960Index}` : ''} — ${this.turnText()}`);
    this.updateClocks();
    void this.renderer.view(cfg.mode === 'engine' ? cfg.humanColor : 'white');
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
    return !!g && engineAvailable(g.config.variant) && (g.config.mode === 'engine' || this.evalBarOn());
  }

  /** Eval bar during play; never in matchmaking. */
  private evalBarOn(): boolean {
    return this.settings.get().showEvalBar && !this.game?.config.tournament;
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
    this.shown = pos.board.clone();
    this.arrows = [];
    this.renderer.reset(this.shown);
  }

  private turnText(): string {
    const g = this.game!;
    if (g.config.mode === 'engine') return g.isHumanTurn() ? 'Your move' : 'Stockfish is thinking…';
    return `${g.turn === 'white' ? 'White' : 'Black'} to move`;
  }

  private async humanMove(from: Square, to: Square, promo?: Parameters<GameController['tryMove']>[2], fromDrag = false): Promise<boolean> {
    const g = this.game;
    const move = g?.resolve(from, to, promo);
    if (!g || !move) return false;
    const gen = this.gen;
    const rec = await this.decide(move, g.config.mode === 'engine' ? 'You' : g.turn === 'white' ? 'White' : 'Black');
    if (rec && gen === this.gen) await this.playRecord(rec, fromDrag);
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

  private async playRecord(rec: MoveRecord, fromDrag = false): Promise<void> {
    const game = this.game!;
    const gen = this.gen;
    this.busy = true;
    this.setHighlights({ lastMove: [rec.from, rec.to] });
    await this.play(rec, game.position.board, fromDrag);
    if (gen !== this.gen) return;
    this.busy = false;
    this.afterMove(rec);
  }

  private afterMove(rec: MoveRecord): void {
    const g = this.game!;
    this.refreshHighlights();
    this.hud.setMoves(g.records);
    this.hud.setCaptured(g.records);
    this.touched = undefined;
    if (rec.check && !g.config.tournament) this.sfx.play('check');
    const s = this.settings.get();
    const luckNote = luckMessage(rec);
    if (s.adhd) {
      const ev = rec.kind === 'move' ? hypeEvents(g.records, g.position, g.over, !g.config.tournament) : [];
      if (luckNote) ev.unshift({ text: luckNote.hype, level: rec.kind === 'heart' ? 3 : 2 });
      this.hype.tick(ev.length > 0);
      if (ev.length) {
        const lvl = Math.max(...ev.map((e) => e.level));
        this.hype.show(ev);
        if (adhdOn(s, 'sounds')) this.sfx.play('hype', lvl / 2);
        this.renderer.effects({
          shake: adhdOn(s, 'shake') ? 0.12 * lvl : undefined,
          bump: adhdOn(s, 'zoom') ? 2 + lvl * 1.5 : undefined,
          confetti: adhdOn(s, 'confetti') ? { at: rec.to, level: lvl } : undefined,
        });
      } else if (adhdOn(s, 'zoom')) {
        this.renderer.effects({ bump: 1.2 });
      }
    }
    if (g.over) return void this.endGame(g.result!);
    this.hud.setStatus(luckNote ? `${luckNote.status} · ${this.turnText()}` : this.turnText());
    if (this.evalBarOn()) void this.updateEvalBar();
    if (g.config.mode === 'local' && this.settings.get().autoFlip) void this.renderer.view(g.turn);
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
      illegal: 'by illegal moves',
    };
    if (!r.winner) return { title: '🤝 Draw', subtitle: r.reason === 'timeout' ? 'Draw — flag fell, but the opponent has no mating material' : `Draw — ${reasons[r.reason]}`, good: true };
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
    this.touched = undefined;
    this.refreshHighlights();
    this.updateClocks();
    const t = this.resultText(r);
    this.sfx.play(t.good ? 'fanfare' : 'lose');
    if (t.good) this.renderer.celebrate();
    this.hud.setStatus(t.subtitle);
    const game = this.game;
    window.setTimeout(() => {
      if (this.game === game && this.phase === 'over') this.openRecap();
    }, 1200);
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
    this.setArrows([]);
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
      this.setArrows([]);
      await this.play(g.records[target], createPosition(g.config.variant, { fen: g.records[target].fenAfter }).board);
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
      this.setArrows([]);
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
      this.setArrows(arrows.filter((a): a is NonNullable<typeof a> => !!a));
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

  private async exploreMove(pos: Position, from: Square, to: Square, promo?: Parameters<typeof resolveMove>[3], fromDrag = false): Promise<boolean> {
    const r = this.review;
    const move = resolveMove(pos, from, to, promo);
    if (!r || !move) return false;
    const desc = playAndDescribe(pos, move);
    r.variation = pos;
    this.busy = true;
    this.setArrows([]);
    this.shown = pos.board.clone();
    await this.renderer.playMove(desc, pos.board, fromDrag);
    this.busy = false;
    if (this.review !== r) return true;
    this.setHighlights({ lastMove: [desc.from, desc.to], check: pos.isCheck() ? pos.board.kingOf(pos.turn) : undefined });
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
      this.setHighlights({ lastMove: [rec.from, rec.to] });
      this.hud.setMoves(g.records, { current: i });
      await this.play(rec, createPosition(g.config.variant, { fen: rec.fenAfter }).board);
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
