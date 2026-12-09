import { fadeAlpha } from '../view/fade';
import type { Decals2D } from './decals';
import type { P2 } from './sprites';

/** What a 2D view hands to its drawing helpers: board space → screen px. */
export interface Projector {
  toScreen(x: number, y: number, z?: number): P2;
  /** px per board square (zoom included) */
  readonly unit: number;
}

export type ParticleShape = 'dot' | 'square' | 'confetti' | 'drop' | 'shard' | 'star';

export interface Burst2D {
  at: P2 & { z?: number };
  count: number;
  /** CSS colours, picked at random */
  color: string[];
  /** horizontal speed, squares/s */
  speed?: number;
  /** extra upward speed, squares/s */
  up?: number;
  /** size in squares */
  size?: number;
  /** seconds */
  life?: number;
  /** squares/s² pulling z down */
  gravity?: number;
  /** start-position jitter radius, squares */
  spread?: number;
  /** additive blending */
  glow?: boolean;
  shape?: ParticleShape;
  /** bias the horizontal direction (normalised internally) */
  dir?: P2;
  /** 0..1, how much `dir` dominates over random direction */
  dirWeight?: number;
  /** land and stay on the board until reset (debris) */
  persist?: boolean;
  /** on landing, paint a decal of this radius (squares) in the particle's colour */
  stain?: number;
}

interface Particle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rot: number;
  vr: number;
  size: number;
  color: string;
  life: number;
  age: number;
  gravity: number;
  glow: boolean;
  shape: ParticleShape;
  persist: boolean;
  stain: number;
  /** shard outline, unit-size polygon */
  poly?: P2[];
}

const pick = <T>(a: T[]): T => a[Math.floor(Math.random() * a.length)];

/** Board-space particles with height. Persistent ones settle as debris. */
export class Particles2D {
  private live: Particle[] = [];
  private settled: Particle[] = [];
  /** cap on persistent debris so long gore games stay fast */
  maxSettled = 900;
  /** seconds settled debris stays before fading; 0 = forever */
  fadeSec = 0;

  constructor(private readonly decals: Decals2D) {}

  burst(o: Burst2D): void {
    const speed = o.speed ?? 2;
    let dx = 0;
    let dy = 0;
    if (o.dir) {
      const l = Math.hypot(o.dir.x, o.dir.y) || 1;
      dx = o.dir.x / l;
      dy = o.dir.y / l;
    }
    const w = o.dir ? (o.dirWeight ?? 0.6) : 0;
    for (let i = 0; i < o.count; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.3 + Math.random() * 0.7);
      const rx = Math.cos(a) * (1 - w) + dx * w;
      const ry = Math.sin(a) * (1 - w) + dy * w;
      const sp = o.spread ?? 0.05;
      const shape = o.shape ?? 'dot';
      const p: Particle = {
        x: o.at.x + (Math.random() - 0.5) * 2 * sp,
        y: o.at.y + (Math.random() - 0.5) * 2 * sp,
        z: Math.max(0, (o.at.z ?? 0.3) + (Math.random() - 0.5) * sp),
        vx: rx * s,
        vy: ry * s,
        vz: (o.up ?? 2) * (0.4 + Math.random() * 0.8),
        rot: Math.random() * Math.PI * 2,
        vr: (Math.random() - 0.5) * 14,
        size: (o.size ?? 0.06) * (0.6 + Math.random() * 0.8),
        color: pick(o.color),
        life: (o.life ?? 1.2) * (0.7 + Math.random() * 0.6),
        age: 0,
        gravity: o.gravity ?? 9,
        glow: !!o.glow,
        shape,
        persist: !!o.persist,
        stain: o.stain ?? 0,
      };
      if (shape === 'shard') {
        const n = 3 + Math.floor(Math.random() * 3);
        p.poly = Array.from({ length: n }, (_, k) => {
          const ang = (k / n) * Math.PI * 2 + Math.random() * 0.8;
          const rr = 0.6 + Math.random() * 0.5;
          return { x: Math.cos(ang) * rr, y: Math.sin(ang) * rr };
        });
      }
      this.live.push(p);
    }
  }

  update(dt: number): void {
    const keep: Particle[] = [];
    for (const p of this.live) {
      p.age += dt;
      p.vz -= p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.rot += p.vr * dt;
      if (p.z <= 0 && p.vz < 0) {
        p.z = 0;
        if (p.stain > 0) this.decals.splat(p, p.stain * (0.7 + Math.random() * 0.6), p.color, { drops: 2 });
        if (p.persist) {
          p.vx = p.vy = p.vz = p.vr = 0;
          p.age = 0;
          this.settled.push(p);
          if (this.settled.length > this.maxSettled) this.settled.shift();
          continue;
        }
        if (p.stain > 0) continue;
        // bounce, lose energy, slide to a stop
        p.vz *= -0.3;
        p.vx *= 0.6;
        p.vy *= 0.6;
        p.vr *= 0.5;
      }
      if (p.age < p.life) keep.push(p);
    }
    this.live = keep;
    if (this.fadeSec > 0 && this.settled.length) {
      for (const p of this.settled) p.age += dt;
      this.settled = this.settled.filter((p) => fadeAlpha(p.age, this.fadeSec) > 0);
    }
  }

  /** Settled debris, drawn below the pieces. */
  drawSettled(g: CanvasRenderingContext2D, pr: Projector): void {
    for (const p of this.settled) this.drawOne(g, pr, p, fadeAlpha(p.age, this.fadeSec));
  }

  /** Flying particles, drawn above the pieces. */
  drawLive(g: CanvasRenderingContext2D, pr: Projector): void {
    for (const p of this.live) {
      const fade = p.persist || p.stain > 0 ? 1 : Math.min(1, (p.life - p.age) / Math.min(0.4, p.life * 0.5));
      this.drawOne(g, pr, p, fade);
    }
  }

  private drawOne(g: CanvasRenderingContext2D, pr: Projector, p: Particle, alpha: number): void {
    if (alpha <= 0) return;
    const s = pr.toScreen(p.x, p.y, p.z);
    const r = Math.max(0.8, p.size * pr.unit);
    g.globalAlpha = alpha;
    g.globalCompositeOperation = p.glow ? 'lighter' : 'source-over';
    g.fillStyle = p.color;
    switch (p.shape) {
      case 'dot':
        g.beginPath();
        g.arc(s.x, s.y, r, 0, Math.PI * 2);
        g.fill();
        break;
      case 'square':
        g.fillRect(s.x - r, s.y - r, r * 2, r * 2);
        break;
      case 'confetti': {
        g.save();
        g.translate(s.x, s.y);
        g.rotate(p.rot);
        g.fillRect(-r, -r * 0.45 * Math.abs(Math.cos(p.rot * 1.7)), r * 2, r * 0.9 * Math.abs(Math.cos(p.rot * 1.7)) + 0.5);
        g.restore();
        break;
      }
      case 'drop': {
        const v = pr.toScreen(p.x + p.vx * 0.03, p.y + p.vy * 0.03, p.z + p.vz * 0.03);
        g.beginPath();
        g.arc(s.x, s.y, r, 0, Math.PI * 2);
        g.fill();
        g.lineWidth = r * 1.4;
        g.strokeStyle = p.color;
        g.lineCap = 'round';
        g.beginPath();
        g.moveTo(s.x, s.y);
        g.lineTo(v.x, v.y);
        g.stroke();
        break;
      }
      case 'shard': {
        g.save();
        g.translate(s.x, s.y);
        g.rotate(p.rot);
        g.beginPath();
        p.poly!.forEach((q, i) => (i ? g.lineTo(q.x * r, q.y * r) : g.moveTo(q.x * r, q.y * r)));
        g.closePath();
        g.fill();
        g.strokeStyle = 'rgba(0,0,0,0.35)';
        g.lineWidth = 1;
        g.stroke();
        g.restore();
        break;
      }
      case 'star': {
        g.save();
        g.translate(s.x, s.y);
        g.rotate(p.rot * 0.3);
        g.beginPath();
        for (let k = 0; k < 8; k++) {
          const rr = k % 2 ? r * 0.35 : r * 1.3;
          const a = (k / 8) * Math.PI * 2;
          g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
        }
        g.closePath();
        g.fill();
        g.restore();
        break;
      }
    }
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
  }

  /** Drop flying particles; keep settled debris. */
  clearLive(): void {
    this.live = [];
  }

  clear(): void {
    this.live = [];
    this.settled = [];
  }
}
