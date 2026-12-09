import { Raycaster, Vector2, Vector3, type Object3D } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Board } from 'chessops/board';
import type { Color, Role, Square } from 'chessops/types';
import type { Sfx } from '../audio/sfx';
import type { MoveRecord } from '../core/game';
import type { MoveDescription } from '../core/rules';
import { cartoonFx } from '../fx/cartoon';
import type { FxContext, FxSet } from '../fx/FxSet';
import { goreFx } from '../fx/gore';
import { Particles } from '../fx/particles';
import { plainFx, returnHome } from '../fx/plain';
import { animator } from '../scene/anim';
import { BoardView } from '../scene/board';
import { ChristmasScene } from '../scene/christmas';
import { squareToWorld, worldToSquare } from '../scene/coords';
import { animateMove, animateRecord } from '../scene/moveAnimator';
import { PieceSet, type PieceView } from '../scene/pieces';
import { Stage } from '../scene/stage';
import { adhdOn, type FxMode, type Settings } from '../settings/store';
import type { Arrow, BoardRenderer, Highlights, ViewEffects } from '../view/types';

const pieceName = (c: Color, r: Role): string => `${c === 'white' ? 'White' : 'Black'} ${r[0].toUpperCase()}${r.slice(1)}`;

const FX: Record<FxMode, FxSet> = { none: plainFx, cartoon: cartoonFx, gore: goreFx };

/** Height a dragged piece floats at, and how far past the edge it may be dragged. */
const DRAG_LIFT = 0.6;
const clampBoard = (v: number) => Math.max(-3.9, Math.min(3.9, v));

/** The three.js renderer. Loaded lazily, so the 2D view never pulls in three.js. */
export class View3D implements BoardRenderer {
  readonly kind = '3d';
  private readonly ctx: FxContext;
  private grabbed: PieceView | undefined;
  private readonly tip = document.createElement('div');
  private readonly ray = new Raycaster();

  private constructor(
    private readonly host: HTMLElement,
    private readonly stage: Stage,
    private readonly board: BoardView,
    private readonly pieces: PieceSet,
    private readonly particles: Particles,
    private readonly settings: () => Settings,
    sfx: Sfx,
  ) {
    this.ctx = { stage, pieces, board, sfx, anim: animator, particles, settings };
    this.tip.className = 'piece-tip';
    document.body.append(this.tip);
    this.el.addEventListener('pointermove', (e) => this.hover(e));
    this.el.addEventListener('pointerleave', () => this.hideTip());
  }

  /** Name tooltip for the piece under the pointer (hidden while dragging). */
  private hover(e: PointerEvent): void {
    if (this.grabbed || e.buttons) return this.hideTip();
    this.ray.setFromCamera(this.ndc(e.clientX, e.clientY), this.stage.camera);
    const hit = this.ray.intersectObject(this.pieces.group, true)[0];
    let o: Object3D | null = hit?.object ?? null;
    while (o && !o.userData.piece) o = o.parent;
    const p = o?.userData.piece as PieceView | undefined;
    if (!p) return this.hideTip();
    this.tip.textContent = pieceName(p.color, p.role);
    this.tip.style.left = `${e.clientX + 14}px`;
    this.tip.style.top = `${e.clientY + 14}px`;
    this.tip.classList.add('on');
  }

  private hideTip(): void {
    this.tip.classList.remove('on');
  }

  static async create(host: HTMLElement, sfx: Sfx, settings: () => Settings): Promise<View3D> {
    const gltf = await new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}models/chess_set/chess_set.gltf`);
    const stage = new Stage(host);
    new ChristmasScene(stage.scene, animator);
    const board = new BoardView(gltf.scene);
    const pieces = new PieceSet(gltf.scene);
    stage.scene.add(board.group, pieces.group);
    return new View3D(host, stage, board, pieces, new Particles(stage.scene, animator), settings, sfx);
  }

  get el(): HTMLElement {
    return this.stage.renderer.domElement;
  }

  get viewSide(): Color {
    return this.stage.viewSide;
  }

  private get fx(): FxSet {
    return FX[this.settings().fx];
  }

  setActive(on: boolean): void {
    this.host.style.display = on ? '' : 'none';
    if (!on) this.hideTip();
  }

  frame(dt: number): void {
    this.stage.frame(dt);
  }

  applySettings(s: Settings): void {
    this.stage.sway = adhdOn(s, 'rotation') ? 0.25 : 0;
    this.stage.setQuality(s.quality);
  }

  view(side: Color, animate = true): Promise<void> {
    return this.stage.view(side, animate);
  }

  private ndc(x: number, y: number): Vector2 {
    const r = this.el.getBoundingClientRect();
    return new Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
  }

  squareAt(x: number, y: number): Square | undefined {
    return this.board.pick(this.ndc(x, y), this.stage.camera);
  }

  hasPiece(sq: Square): boolean {
    return !!this.pieces.at(sq);
  }

  dragStart(from: Square): void {
    this.hideTip();
    this.grabbed = this.pieces.at(from);
    this.stage.controls.enabled = false;
  }

  dragMove(x: number, y: number): Square | undefined {
    const pt = this.board.pointAt(this.ndc(x, y), this.stage.camera);
    if (!pt || !this.grabbed) return undefined;
    this.grabbed.root.position.set(clampBoard(pt.x), DRAG_LIFT, clampBoard(pt.z));
    return worldToSquare(pt.x, pt.z);
  }

  dragEnd(): void {
    this.grabbed = undefined;
    this.stage.controls.enabled = true;
  }

  async dragHome(from: Square): Promise<void> {
    const v = this.pieces.at(from);
    if (!v) return;
    await returnHome(v, squareToWorld(from), this.ctx, 120);
    this.pieces.place(v, from);
  }

  async dragReject(from: Square): Promise<void> {
    const v = this.pieces.at(from);
    if (!v) return;
    const p = v.root.position;
    const at = new Vector3(clampBoard(p.x), 0, clampBoard(p.z));
    const home = squareToWorld(from);
    const fx = this.fx;
    if (fx.reject) await fx.reject(v, at, home, this.ctx);
    else await returnHome(v, home, this.ctx);
    if (this.pieces.at(from) === v) this.pieces.place(v, from);
  }

  setDecor(on: boolean): void {
    this.pieces.decor = on;
  }

  setHighlights(h: Highlights): void {
    this.board.setHighlights(h);
  }

  setArrows(list: Arrow[]): void {
    this.board.setArrows(list);
  }

  reset(board: Board): void {
    for (const f of Object.values(FX)) f.reset(this.ctx);
    this.particles.clear();
    this.pieces.clear();
    this.pieces.syncTo(board);
    this.board.setArrows([]);
  }

  resetFx(mode: FxMode): void {
    FX[mode].reset(this.ctx);
  }

  private dropAt(from: Square, fromDrag?: boolean): Vector3 | undefined {
    return fromDrag ? this.pieces.at(from)?.root.position.clone() : undefined;
  }

  playRecord(rec: MoveRecord, finalBoard: Board, fromDrag?: boolean): Promise<void> {
    return animateRecord(rec, this.fx, this.ctx, finalBoard, this.dropAt(rec.from, fromDrag));
  }

  playMove(desc: MoveDescription, finalBoard: Board, fromDrag?: boolean): Promise<void> {
    return animateMove(desc, this.fx, this.ctx, finalBoard, this.dropAt(desc.from, fromDrag));
  }

  effects(e: ViewEffects): void {
    if (e.shake) this.stage.shake(e.shake);
    if (e.bump) this.stage.bump(e.bump);
    if (e.confetti) {
      const at = (this.pieces.at(e.confetti.at)?.root.position ?? squareToWorld(e.confetti.at)).clone().setY(1.2);
      this.particles.burst({ at, count: 30 * e.confetti.level, color: [0xff3040, 0xffd54a, 0x30ff60, 0x40a0ff, 0xffffff], glow: true, speed: 5, up: 4, gravity: 6 });
    }
  }

  celebrate(): void {
    for (let i = 0; i < 5; i++)
      window.setTimeout(() => {
        const at = new Vector3((Math.random() - 0.5) * 6, 2, (Math.random() - 0.5) * 6);
        this.particles.burst({ at, count: 60, color: [0xff3040, 0xffd54a, 0x30ff60, 0xffffff], glow: true, speed: 6, up: 6, gravity: 5 });
      }, i * 250);
  }
}
