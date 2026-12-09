import { fadeAlpha } from '../view/fade';
import type { P2 } from './sprites';

/** Pixels per board square on the decal canvas. */
const PX = 96;

export interface SplatOpts {
  /** satellite droplets around the blob */
  drops?: number;
  /** 0..1 */
  alpha?: number;
}

/** One painted mark, replayable (its random shape is fixed at creation) so it can be redrawn while fading. */
interface Mark {
  age: number;
  draw: (g: CanvasRenderingContext2D, alpha: number) => void;
}

/**
 * Marks painted onto the board (blood, scorch, skid marks). One canvas in board space,
 * drawn under the pieces; cleared on reset. With `fadeSec` > 0 each mark stays that long, then fades out.
 */
export class Decals2D {
  readonly canvas: HTMLCanvasElement;
  private readonly g: CanvasRenderingContext2D;
  private marks: Mark[] = [];
  /** seconds a mark stays before fading; 0 = forever */
  fadeSec = 0;

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.canvas.height = PX * 8;
    this.g = this.canvas.getContext('2d')!;
  }

  /** anything to draw */
  get dirty(): boolean {
    return this.marks.length > 0;
  }

  private px(p: P2): P2 {
    return { x: p.x * PX, y: (8 - p.y) * PX };
  }

  private add(draw: Mark['draw']): void {
    const m = { age: 0, draw };
    this.marks.push(m);
    // bounded memory in long games: the oldest marks stay painted but are no longer tracked for fading
    if (this.marks.length > 2000) this.marks.shift();
    draw(this.g, 1);
  }

  /** Irregular blob of radius `r` squares. */
  splat(at: P2, r: number, color: string, o: SplatOpts = {}): void {
    const c = this.px(at);
    const R = r * PX;
    const n = 14;
    const outline = Array.from({ length: n + 1 }, (_, i) => {
      const a = (i / n) * Math.PI * 2;
      const rr = R * (0.65 + Math.random() * 0.5);
      return { x: c.x + Math.cos(a) * rr, y: c.y + Math.sin(a) * rr };
    });
    const drops = Array.from({ length: o.drops ?? 6 }, () => {
      const a = Math.random() * Math.PI * 2;
      const d = R * (1 + Math.random() * 1.4);
      return { x: c.x + Math.cos(a) * d, y: c.y + Math.sin(a) * d, r: R * (0.08 + Math.random() * 0.18) };
    });
    const base = o.alpha ?? 0.9;
    this.add((g, alpha) => {
      g.globalAlpha = base * alpha;
      g.fillStyle = color;
      g.beginPath();
      outline.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
      g.closePath();
      g.fill();
      for (const d of drops) {
        g.beginPath();
        g.arc(d.x, d.y, d.r, 0, Math.PI * 2);
        g.fill();
      }
      g.globalAlpha = 1;
    });
  }

  /** A streak from `a` to `b`, `w` squares wide. */
  smear(a: P2, b: P2, w: number, color: string, alpha = 0.7): void {
    const p = this.px(a);
    const q = this.px(b);
    this.add((g, k) => {
      g.globalAlpha = alpha * k;
      g.strokeStyle = color;
      g.lineCap = 'round';
      g.lineWidth = w * PX;
      g.beginPath();
      g.moveTo(p.x, p.y);
      g.lineTo(q.x, q.y);
      g.stroke();
      g.globalAlpha = 1;
    });
  }

  /**
   * Custom painting: `draw` gets the decal context and a board → decal-pixel mapper.
   * It may be called again while fading, so it must draw the same thing every time (no fresh randomness).
   */
  paint(draw: (g: CanvasRenderingContext2D, px: (p: P2) => P2, unit: number) => void): void {
    this.add((g, alpha) => {
      g.save();
      g.globalAlpha = alpha;
      draw(g, (p) => this.px(p), PX);
      g.restore();
    });
  }

  /** Age marks; redraw the canvas only while something is fading. */
  update(dt: number): void {
    if (this.fadeSec <= 0 || !this.marks.length) return;
    let changed = false;
    for (const m of this.marks) {
      m.age += dt;
      if (m.age > this.fadeSec) changed = true;
    }
    if (!changed) return;
    this.marks = this.marks.filter((m) => fadeAlpha(m.age, this.fadeSec) > 0);
    this.g.clearRect(0, 0, this.canvas.width, this.canvas.height);
    for (const m of this.marks) m.draw(this.g, fadeAlpha(m.age, this.fadeSec));
  }

  clear(): void {
    this.g.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.marks = [];
  }
}
