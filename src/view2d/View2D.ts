import type { Board } from 'chessops/board';
import type { Color, Square } from 'chessops/types';
import type { Sfx } from '../audio/sfx';
import type { MoveRecord } from '../core/game';
import type { MoveDescription } from '../core/rules';
import { animator, ease } from '../scene/anim';
import { adhdOn, type FxMode, type Settings } from '../settings/store';
import { fadeAlpha } from '../view/fade';
import type { Arrow, BoardRenderer, Highlights, ViewEffects } from '../view/types';
import { Decals2D } from './decals';
import { cartoon2d } from './fx/cartoon';
import { gore2d } from './fx/gore';
import { plain2d, returnHome2d } from './fx/plain';
import type { Fx2D, Fx2DContext, Overlay } from './fx/types';
import { animateMove2d, animateRecord2d } from './moveAnimator';
import { BOARD_SPAN, paintBoard, paintGlow } from './paint';
import { Particles2D, type Projector } from './particles';
import { pointToSquare, squareCenter, type P2, type Sprite, SpriteSet } from './sprites';
import { tokenEdge, tokenImage } from './tokens';

const FX: Record<FxMode, Fx2D> = { none: plain2d, cartoon: cartoon2d, gore: gore2d };

const DRAG_LIFT = 0.35;
const clamp = (v: number) => Math.max(0.1, Math.min(7.9, v));
const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
const BULBS = ['#ff3040', '#ffd54a', '#30ff60', '#40a0ff'];

interface Flake {
  x: number;
  y: number;
  r: number;
  v: number;
  drift: number;
}

/** The 2D (Canvas2D, no three.js) board renderer: a top-down board with 2.5D Christmas coins. */
export class View2D implements BoardRenderer {
  readonly kind = '2d';
  readonly el: HTMLCanvasElement;
  private readonly host: HTMLDivElement;
  private readonly g: CanvasRenderingContext2D;
  private readonly boardImg = paintBoard();
  private readonly glows = BULBS.map(paintGlow);
  private readonly pieces = new SpriteSet();
  private readonly decals = new Decals2D();
  private readonly particles = new Particles2D(this.decals);
  private readonly ctx: Fx2DContext;
  private readonly below = new Set<Overlay>();
  private readonly above = new Set<Overlay>();
  private flashes: { color: string; age: number; ms: number }[] = [];
  private highlights: Highlights = {};
  private arrows: Arrow[] = [];
  private grabbed: Sprite | undefined;
  private readonly stainAge = new WeakMap<Sprite, { age: number; level: number; cur: number }>();
  private snow: Flake[] = [];

  private w = 1;
  private h = 1;
  private dpr = 1;
  private cx = 0;
  private cy = 0;
  private unitBase = 1;
  private side: Color = 'white';
  /** board rotation: 0 = White at the bottom, π = Black */
  private theta = 0;
  private swayAmt = 0;
  private zoom = 0;
  private shakeAmp = 0;
  private shakeX = 0;
  private shakeY = 0;
  private time = 0;
  private quality: Settings['quality'] = 'high';

  constructor(
    sfx: Sfx,
    private readonly settings: () => Settings,
  ) {
    this.host = document.createElement('div');
    this.host.id = 'stage2d';
    this.el = document.createElement('canvas');
    this.host.append(this.el);
    document.body.insertBefore(this.host, document.getElementById('ui'));
    this.g = this.el.getContext('2d')!;
    this.ctx = {
      view: {
        shake: (a) => (this.shakeAmp = Math.max(this.shakeAmp, a)),
        bump: (s) => (this.zoom = Math.max(this.zoom, s * 0.012)),
        flash: (color, ms = 220) => this.flashes.push({ color, age: 0, ms }),
      },
      pieces: this.pieces,
      sfx,
      anim: animator,
      particles: this.particles,
      decals: this.decals,
      overlays: {
        add: (draw, above = true) => {
          const set = above ? this.above : this.below;
          set.add(draw);
          return () => set.delete(draw);
        },
      },
      settings,
    };
    window.addEventListener('resize', () => this.resize());
    this.resize();
  }

  get viewSide(): Color {
    return this.side;
  }

  private get fx(): Fx2D {
    return FX[this.settings().fx];
  }

  // ------------------------------------------------------------------ layout & projection

  private resize(): void {
    this.dpr = Math.min(window.devicePixelRatio || 1, this.quality === 'low' ? 1 : 2);
    this.w = window.innerWidth;
    this.h = window.innerHeight;
    this.el.width = Math.round(this.w * this.dpr);
    this.el.height = Math.round(this.h * this.dpr);
    this.el.style.width = `${this.w}px`;
    this.el.style.height = `${this.h}px`;
    // keep clear of the HUD: player cards on top, move list on the right (bottom on phones)
    const narrow = this.w <= 760;
    const top = narrow ? 92 : 96;
    const bottom = narrow ? this.h * 0.22 + 72 : 66;
    const left = narrow ? 8 : 40;
    const right = narrow ? 8 : 272;
    const aw = Math.max(50, this.w - left - right);
    const ah = Math.max(50, this.h - top - bottom);
    this.unitBase = Math.min(aw, ah) / BOARD_SPAN;
    this.cx = left + aw / 2;
    this.cy = top + ah / 2;
    const flakes = this.quality === 'low' ? 50 : 130;
    this.snow = Array.from({ length: flakes }, () => this.flake(Math.random() * this.h));
  }

  private flake(y: number): Flake {
    return { x: Math.random() * this.w, y, r: 0.8 + Math.random() * 2.2, v: 18 + Math.random() * 40, drift: Math.random() * Math.PI * 2 };
  }

  private get angle(): number {
    return this.theta + Math.sin(this.time * 0.6) * 0.035 * this.swayAmt;
  }

  private get unit(): number {
    return this.unitBase * (1 + this.zoom);
  }

  /** Board space → screen px for this frame. */
  private pr(): Projector {
    const a = this.angle;
    const u = this.unit;
    const c = Math.cos(a);
    const sn = Math.sin(a);
    const ox = this.cx + this.shakeX;
    const oy = this.cy + this.shakeY;
    return {
      unit: u,
      toScreen: (x, y, z = 0) => {
        const lx = x - 4;
        const ly = 4 - y;
        return { x: ox + (lx * c - ly * sn) * u, y: oy + (lx * sn + ly * c) * u - z * u };
      },
    };
  }

  private toBoard(clientX: number, clientY: number): P2 {
    const r = this.el.getBoundingClientRect();
    const dx = (clientX - r.left - this.cx - this.shakeX) / this.unit;
    const dy = (clientY - r.top - this.cy - this.shakeY) / this.unit;
    const a = -this.angle;
    const lx = dx * Math.cos(a) - dy * Math.sin(a);
    const ly = dx * Math.sin(a) + dy * Math.cos(a);
    return { x: lx + 4, y: 4 - ly };
  }

  /** Canvas transform for drawing in board-local units (origin = board centre, +y = towards rank 1). */
  private boardTransform(): void {
    const a = this.angle;
    const k = this.unit * this.dpr;
    const c = Math.cos(a) * k;
    const s = Math.sin(a) * k;
    this.g.setTransform(c, s, -s, c, (this.cx + this.shakeX) * this.dpr, (this.cy + this.shakeY) * this.dpr);
  }

  private screenTransform(): void {
    this.g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  // ------------------------------------------------------------------ BoardRenderer

  setActive(on: boolean): void {
    this.host.style.display = on ? '' : 'none';
    if (on) this.resize();
  }

  applySettings(s: Settings): void {
    this.swayAmt = adhdOn(s, 'rotation') ? 1 : 0;
    if (s.quality !== this.quality) {
      this.quality = s.quality;
      this.resize();
    }
  }

  async view(side: Color, animate = true): Promise<void> {
    this.side = side;
    const target = side === 'white' ? 0 : Math.PI;
    const start = this.theta;
    if (!animate || Math.abs(target - start) < 1e-3) {
      this.theta = target;
      return;
    }
    await animator.tween(700, (t) => (this.theta = start + (target - start) * t), ease.inOutCubic);
  }

  squareAt(x: number, y: number): Square | undefined {
    const p = this.toBoard(x, y);
    return pointToSquare(p.x, p.y);
  }

  hasPiece(sq: Square): boolean {
    return !!this.pieces.at(sq);
  }

  dragStart(from: Square): void {
    this.grabbed = this.pieces.at(from);
  }

  dragMove(x: number, y: number): Square | undefined {
    const s = this.grabbed;
    if (!s) return undefined;
    const p = this.toBoard(x, y);
    s.setPos({ x: clamp(p.x), y: clamp(p.y) }, DRAG_LIFT);
    s.lifted = true;
    return pointToSquare(p.x, p.y);
  }

  dragEnd(): void {
    this.grabbed = undefined;
  }

  async dragHome(from: Square): Promise<void> {
    const s = this.pieces.at(from);
    if (!s) return;
    await returnHome2d(s, squareCenter(from), this.ctx, 120);
    this.pieces.place(s, from);
  }

  async dragReject(from: Square): Promise<void> {
    const s = this.pieces.at(from);
    if (!s) return;
    const at = s.pos;
    s.setPos(at, s.z);
    const home = squareCenter(from);
    const fx = this.fx;
    if (fx.reject) {
      await this.ctx.anim.tween(90, (t) => (s.z = DRAG_LIFT * (1 - t)), ease.inQuad);
      await fx.reject(s, at, home, this.ctx);
    } else await returnHome2d(s, home, this.ctx);
    if (this.pieces.at(from) === s) this.pieces.place(s, from);
  }

  private decor = true;

  setDecor(on: boolean): void {
    this.decor = on;
  }

  setHighlights(h: Highlights): void {
    this.highlights = h;
  }

  setArrows(list: Arrow[]): void {
    this.arrows = list;
  }

  reset(board: Board): void {
    for (const f of Object.values(FX)) f.reset(this.ctx);
    this.particles.clear();
    this.decals.clear();
    this.below.clear();
    this.above.clear();
    this.pieces.clear();
    this.pieces.syncTo(board);
    this.arrows = [];
  }

  resetFx(mode: FxMode): void {
    FX[mode].reset(this.ctx);
  }

  playRecord(rec: MoveRecord, finalBoard: Board, fromDrag?: boolean): Promise<void> {
    return animateRecord2d(rec, this.fx, this.ctx, finalBoard, fromDrag);
  }

  playMove(desc: MoveDescription, finalBoard: Board, fromDrag?: boolean): Promise<void> {
    return animateMove2d(desc, this.fx, this.ctx, finalBoard, fromDrag);
  }

  effects(e: ViewEffects): void {
    if (e.shake) this.ctx.view.shake(e.shake);
    if (e.bump) this.ctx.view.bump(e.bump);
    if (e.confetti) {
      const at = this.pieces.at(e.confetti.at)?.pos ?? squareCenter(e.confetti.at);
      this.particles.burst({ at: { ...at, z: 0.6 }, count: 30 * e.confetti.level, color: ['#ff3040', '#ffd54a', '#30ff60', '#40a0ff', '#ffffff'], shape: 'confetti', size: 0.07, speed: 3, up: 4, gravity: 7, life: 1.6 });
    }
  }

  celebrate(): void {
    for (let i = 0; i < 5; i++)
      window.setTimeout(() => {
        const at = { x: 1 + Math.random() * 6, y: 1 + Math.random() * 6, z: 1 };
        this.particles.burst({ at, count: 50, color: ['#ff3040', '#ffd54a', '#30ff60', '#ffffff'], shape: 'confetti', size: 0.08, speed: 4, up: 5, gravity: 6, life: 2 });
        this.particles.burst({ at, count: 20, color: ['#ffd54a', '#ffffff'], shape: 'star', glow: true, size: 0.06, speed: 3, up: 4, gravity: 4 });
      }, i * 250);
  }

  // ------------------------------------------------------------------ frame

  frame(dt: number): void {
    const sdt = dt * animator.speed;
    this.time += sdt;
    const fade = this.settings().goreFadeSec;
    this.decals.fadeSec = this.particles.fadeSec = fade;
    this.particles.update(sdt);
    this.decals.update(sdt);
    this.fadeStains(sdt, fade);
    if (this.shakeAmp > 0.001) {
      const a = this.shakeAmp * this.unitBase;
      this.shakeX = (Math.random() - 0.5) * a;
      this.shakeY = (Math.random() - 0.5) * a;
      this.shakeAmp *= Math.pow(0.004, dt);
    } else this.shakeX = this.shakeY = 0;
    this.zoom *= Math.pow(0.02, dt);
    for (const f of this.snow) {
      f.y += f.v * dt;
      f.x += Math.sin(this.time + f.drift) * 12 * dt;
      if (f.y > this.h + 4) Object.assign(f, this.flake(-4));
    }
    this.draw();
  }

  private draw(): void {
    const g = this.g;
    const pr = this.pr();
    this.screenTransform();
    // night sky
    const sky = g.createLinearGradient(0, 0, 0, this.h);
    sky.addColorStop(0, '#0b1730');
    sky.addColorStop(1, '#04070f');
    g.fillStyle = sky;
    g.fillRect(0, 0, this.w, this.h);
    this.drawFarSnow();

    // board, decals, highlights
    this.boardTransform();
    g.shadowColor = 'rgba(0,0,0,0.6)';
    g.shadowBlur = 30 * this.dpr;
    g.shadowOffsetY = 10 * this.dpr;
    g.drawImage(this.boardImg, -BOARD_SPAN / 2, -BOARD_SPAN / 2, BOARD_SPAN, BOARD_SPAN);
    g.shadowColor = 'transparent';
    g.shadowBlur = 0;
    g.shadowOffsetY = 0;
    if (this.decals.dirty) g.drawImage(this.decals.canvas, -4, -4, 8, 8);
    this.drawHighlights();

    this.screenTransform();
    this.drawGarland(pr);
    this.drawLabels(pr);
    for (const o of this.below) o(g, pr, this.time);
    this.particles.drawSettled(g, pr);
    this.drawPieces(pr);
    this.particles.drawLive(g, pr);
    this.boardTransform();
    this.drawArrows();
    this.drawMarkers();
    this.screenTransform();
    for (const o of this.above) o(g, pr, this.time);
    this.drawFlashes();
    this.drawNearSnow();
  }

  /** Bloody pieces clean up with the rest of the gore. */
  private fadeStains(dt: number, hold: number): void {
    for (const s of this.pieces.drawn()) {
      if (s.stain <= 0) {
        this.stainAge.delete(s);
        continue;
      }
      if (hold <= 0) continue;
      let r = this.stainAge.get(s);
      // first seen, or freshly re-bloodied by another kill: restart the clock
      if (!r || s.stain > r.cur + 1e-3) this.stainAge.set(s, (r = { age: 0, level: s.stain, cur: s.stain }));
      r.age += dt;
      s.stain = r.cur = r.level * fadeAlpha(r.age, hold);
      if (s.stain <= 0.01) {
        s.stain = 0;
        this.stainAge.delete(s);
      }
    }
  }

  private drawFarSnow(): void {
    const g = this.g;
    g.fillStyle = 'rgba(255,255,255,0.35)';
    for (const f of this.snow)
      if (f.r < 1.8) {
        g.beginPath();
        g.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        g.fill();
      }
  }

  private drawNearSnow(): void {
    const g = this.g;
    g.fillStyle = 'rgba(255,255,255,0.75)';
    for (const f of this.snow)
      if (f.r >= 1.8) {
        g.beginPath();
        g.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        g.fill();
      }
  }

  private sq(sq: Square, fill: string): void {
    this.g.fillStyle = fill;
    this.g.fillRect((sq & 7) - 4, 3 - (sq >> 3), 1, 1);
  }

  private drawHighlights(): void {
    const h = this.highlights;
    const g = this.g;
    if (h.lastMove) for (const s of h.lastMove) this.sq(s, 'rgba(255,205,60,0.42)');
    if (h.selected !== undefined) this.sq(h.selected, 'rgba(255,236,90,0.6)');
    if (h.check !== undefined) {
      const x = (h.check & 7) - 3.5;
      const y = 3.5 - (h.check >> 3);
      const grad = g.createRadialGradient(x, y, 0, x, y, 0.75);
      grad.addColorStop(0, 'rgba(255,30,30,0.95)');
      grad.addColorStop(0.5, 'rgba(255,0,0,0.45)');
      grad.addColorStop(1, 'rgba(255,0,0,0)');
      g.fillStyle = grad;
      g.fillRect(x - 0.5, y - 0.5, 1, 1);
    }
    if (h.hover) {
      g.lineWidth = 0.07;
      g.strokeStyle = h.hover.legal === undefined ? 'rgba(255,255,255,0.85)' : h.hover.legal ? '#2bff6a' : '#ff4040';
      g.strokeRect((h.hover.square & 7) - 4 + 0.035, 3 - (h.hover.square >> 3) + 0.035, 0.93, 0.93);
    }
  }

  /** Move dots / capture rings drawn over the pieces so they stay visible. */
  private drawMarkers(): void {
    const h = this.highlights;
    const g = this.g;
    const k = 0.5 + 0.5 * Math.sin(this.time * 5);
    const caps = new Set(h.captureDests ?? []);
    for (const s of h.dests ?? []) {
      const x = (s & 7) - 3.5;
      const y = 3.5 - (s >> 3);
      g.beginPath();
      if (caps.has(s)) {
        g.arc(x, y, 0.44, 0, Math.PI * 2);
        g.lineWidth = 0.13;
        g.strokeStyle = 'rgba(4,26,11,0.8)';
        g.stroke();
        g.lineWidth = 0.075;
        g.strokeStyle = `rgba(255,64,64,${0.75 + 0.25 * k})`;
        g.stroke();
      } else {
        g.arc(x, y, 0.19 + 0.02 * k, 0, Math.PI * 2);
        g.fillStyle = 'rgba(4,26,11,0.8)';
        g.fill();
        g.beginPath();
        g.arc(x, y, 0.135 + 0.02 * k, 0, Math.PI * 2);
        g.fillStyle = `rgba(43,255,106,${0.8 + 0.2 * k})`;
        g.fill();
      }
    }
  }

  private drawArrows(): void {
    const g = this.g;
    for (const a of this.arrows) {
      const x0 = (a.from & 7) - 3.5;
      const y0 = 3.5 - (a.from >> 3);
      const x1 = (a.to & 7) - 3.5;
      const y1 = 3.5 - (a.to >> 3);
      const ang = Math.atan2(y1 - y0, x1 - x0);
      const len = Math.hypot(x1 - x0, y1 - y0);
      g.save();
      g.translate(x0, y0);
      g.rotate(ang);
      g.globalAlpha = a.opacity ?? 0.8;
      g.fillStyle = hex(a.color);
      g.beginPath();
      g.moveTo(0.15, -0.08);
      g.lineTo(len - 0.38, -0.08);
      g.lineTo(len - 0.38, -0.24);
      g.lineTo(len - 0.05, 0);
      g.lineTo(len - 0.38, 0.24);
      g.lineTo(len - 0.38, 0.08);
      g.lineTo(0.15, 0.08);
      g.closePath();
      g.fill();
      g.restore();
    }
    g.globalAlpha = 1;
  }

  private drawGarland(pr: Projector): void {
    const g = this.g;
    const d = 4.27;
    const pts: P2[] = [];
    const n = 9;
    for (let i = 0; i < n; i++) {
      const t = -d + (i / n) * 2 * d;
      pts.push({ x: t, y: -d }, { x: d, y: t }, { x: -t, y: d }, { x: -d, y: -t });
    }
    const r = pr.unit * 0.17;
    g.globalCompositeOperation = 'lighter';
    pts.forEach((p, i) => {
      const s = pr.toScreen(p.x + 4, p.y + 4);
      const tw = 0.55 + 0.45 * Math.sin(this.time * 2.2 + i * 1.7);
      g.globalAlpha = tw;
      g.drawImage(this.glows[i % this.glows.length], s.x - r, s.y - r, r * 2, r * 2);
    });
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
  }

  private drawLabels(pr: Projector): void {
    const g = this.g;
    const flipped = Math.cos(this.angle) < 0;
    const edge = flipped ? 8.27 : -0.27;
    const sideEdge = flipped ? 8.27 : -0.27;
    g.font = `bold ${Math.max(9, pr.unit * 0.22)}px system-ui, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = 'rgba(255,240,210,0.85)';
    for (let i = 0; i < 8; i++) {
      const f = pr.toScreen(i + 0.5, edge);
      g.fillText('abcdefgh'[i], f.x, f.y);
      const r = pr.toScreen(sideEdge, i + 0.5);
      g.fillText(String(i + 1), r.x, r.y);
    }
  }

  private drawPieces(pr: Projector): void {
    const g = this.g;
    const list = this.pieces.drawn().filter((s) => s.visible && s.alpha > 0);
    const R = pr.unit * 0.41;
    // shadows
    for (const s of list) {
      const b = pr.toScreen(s.x, s.y);
      const lift = Math.max(0, s.z);
      g.globalAlpha = (0.38 * s.alpha) / (1 + lift * 2);
      g.fillStyle = '#000';
      g.beginPath();
      g.ellipse(b.x + R * 0.1 + lift * R * 0.4, b.y + R * 0.2 + lift * R * 0.25, R * s.sx * (1 + lift * 0.4), R * 0.92 * (1 + lift * 0.4), 0, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
    const order = list
      .map((s) => ({ s, y: pr.toScreen(s.x, s.y).y }))
      .sort((a, b) => Number(a.s.lifted) - Number(b.s.lifted) || a.y - b.y);
    for (const { s } of order) this.drawSprite(s, pr, R);
  }

  private drawSprite(s: Sprite, pr: Projector, R: number): void {
    const g = this.g;
    const p = pr.toScreen(s.x, s.y, s.z);
    const th = R * 0.17;
    g.save();
    g.globalAlpha = s.alpha;
    // squash/stretch and tilt about the coin's bottom edge
    g.translate(p.x, p.y + R);
    g.rotate(s.rot);
    g.scale(s.sx, s.sy);
    g.translate(0, -R);
    // coin side (2.5D thickness)
    g.fillStyle = tokenEdge(s.color);
    g.beginPath();
    g.arc(0, th, R, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = 'rgba(0,0,0,0.25)';
    g.beginPath();
    g.arc(0, th, R, 0, Math.PI);
    g.fill();
    g.drawImage(tokenImage(s.color, s.role, this.decor), -R, -R, R * 2, R * 2);
    if (s.stain > 0) this.drawStain(s, R);
    if (s.tint && s.tint.amount > 0) {
      g.globalAlpha = s.alpha * Math.min(1, s.tint.amount);
      g.fillStyle = s.tint.color;
      g.beginPath();
      g.arc(0, 0, R, 0, Math.PI * 2);
      g.fill();
      g.globalAlpha = s.alpha;
    }
    for (const d of s.deco) d(g, R, s, this.time);
    g.restore();
  }

  private drawStain(s: Sprite, R: number): void {
    const g = this.g;
    g.save();
    g.beginPath();
    g.arc(0, 0, R, 0, Math.PI * 2);
    g.clip();
    g.globalAlpha *= Math.min(1, s.stain) * 0.85;
    g.fillStyle = '#7a0010';
    for (let i = 0; i < 6; i++) {
      const a = (s.id * 2.39 + i * 1.7) % (Math.PI * 2);
      const d = R * (0.2 + ((s.id * 7 + i * 13) % 10) / 14);
      g.beginPath();
      g.arc(Math.cos(a) * d, Math.sin(a) * d, R * (0.12 + (i % 3) * 0.07), 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
  }

  private drawFlashes(): void {
    const g = this.g;
    this.flashes = this.flashes.filter((f) => f.age < f.ms);
    for (const f of this.flashes) {
      f.age += 16 * animator.speed;
      g.globalAlpha = 1 - f.age / f.ms;
      g.fillStyle = f.color;
      g.fillRect(0, 0, this.w, this.h);
    }
    g.globalAlpha = 1;
  }
}
