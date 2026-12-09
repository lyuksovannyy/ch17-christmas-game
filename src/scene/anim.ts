/** Promise-based tweening driven by the render loop. `speed` scales every duration (ADHD fast pacing). */

export type Ease = (t: number) => number;

export const ease = {
  linear: (t: number) => t,
  inQuad: (t: number) => t * t,
  outQuad: (t: number) => 1 - (1 - t) * (1 - t),
  inOutCubic: (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
  outCubic: (t: number) => 1 - (1 - t) ** 3,
  outBack: (t: number) => {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2;
  },
  outElastic: (t: number) =>
    t === 0 || t === 1 ? t : 2 ** (-10 * t) * Math.sin((t * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1,
  outBounce: (t: number) => {
    const n1 = 7.5625;
    const d1 = 2.75;
    if (t < 1 / d1) return n1 * t * t;
    if (t < 2 / d1) return n1 * (t -= 1.5 / d1) * t + 0.75;
    if (t < 2.5 / d1) return n1 * (t -= 2.25 / d1) * t + 0.9375;
    return n1 * (t -= 2.625 / d1) * t + 0.984375;
  },
} satisfies Record<string, Ease>;

/** Parabolic hop height for t in 0..1. */
export const arc = (t: number, h: number) => 4 * h * t * (1 - t);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

interface Job {
  elapsed: number;
  duration: number;
  fn: (t: number) => void;
  ease: Ease;
  resolve: () => void;
}

type Ticker = (dtSec: number, timeSec: number) => boolean | void;

export class Animator {
  speed = 1;
  time = 0;
  private jobs = new Set<Job>();
  private tickers = new Set<Ticker>();

  update(dtSec: number): void {
    this.time += dtSec;
    const dtMs = dtSec * 1000 * this.speed;
    for (const j of [...this.jobs]) {
      j.elapsed += dtMs;
      const t = Math.min(1, j.elapsed / j.duration);
      j.fn(j.ease(t));
      if (t >= 1) {
        this.jobs.delete(j);
        j.resolve();
      }
    }
    for (const tk of [...this.tickers]) if (tk(dtSec * this.speed, this.time) === false) this.tickers.delete(tk);
  }

  tween(ms: number, fn: (t: number) => void, e: Ease = ease.inOutCubic): Promise<void> {
    return new Promise((resolve) => {
      if (ms <= 0) {
        fn(1);
        resolve();
        return;
      }
      fn(e(0));
      this.jobs.add({ elapsed: 0, duration: ms, fn, ease: e, resolve });
    });
  }

  wait(ms: number): Promise<void> {
    return this.tween(ms, () => undefined, ease.linear);
  }

  /** Per-frame callback (dt already speed-scaled); return false to stop. Returns an unsubscribe. */
  every(fn: Ticker): () => void {
    this.tickers.add(fn);
    return () => this.tickers.delete(fn);
  }

  /** Jump all running tweens to the end. */
  finishAll(): void {
    for (const j of [...this.jobs]) {
      j.fn(j.ease(1));
      this.jobs.delete(j);
      j.resolve();
    }
  }
}

export const animator = new Animator();
