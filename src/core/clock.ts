import type { Color } from 'chessops/types';

export interface TimeControl {
  baseMs: number;
  incMs: number;
}

export const TIME_PRESETS: readonly { id: string; label: string; tc: TimeControl | undefined }[] = [
  { id: 'none', label: 'Untimed', tc: undefined },
  { id: '1+0', label: 'Bullet 1+0', tc: { baseMs: 60_000, incMs: 0 } },
  { id: '3+2', label: 'Blitz 3+2', tc: { baseMs: 180_000, incMs: 2_000 } },
  { id: '5+0', label: 'Blitz 5+0', tc: { baseMs: 300_000, incMs: 0 } },
  { id: '10+5', label: 'Rapid 10+5', tc: { baseMs: 600_000, incMs: 5_000 } },
  { id: '15+10', label: 'Rapid 15+10', tc: { baseMs: 900_000, incMs: 10_000 } },
];

/** Chess clock with Fischer increment. Time source is injected for testability. */
export class Clock {
  private left: Record<Color, number>;
  private running: Color | undefined;
  private since = 0;

  constructor(readonly tc: TimeControl) {
    if (tc.baseMs <= 0 || tc.incMs < 0) throw new RangeError('invalid time control');
    this.left = { white: tc.baseMs, black: tc.baseMs };
  }

  get active(): Color | undefined {
    return this.running;
  }

  start(color: Color, now: number): void {
    this.running = color;
    this.since = now;
  }

  /** The side that just moved hits the clock: gains increment, opponent starts. */
  press(now: number): void {
    const c = this.running;
    if (!c) return;
    this.left[c] = this.remaining(c, now) + this.tc.incMs;
    this.start(c === 'white' ? 'black' : 'white', now);
  }

  pause(now: number): void {
    const c = this.running;
    if (!c) return;
    this.left[c] = this.remaining(c, now);
    this.running = undefined;
  }

  remaining(color: Color, now: number): number {
    const base = this.left[color];
    return Math.max(0, this.running === color ? base - (now - this.since) : base);
  }

  /** Add time to a side's clock (tournament penalty compensation). */
  addTime(color: Color, ms: number): void {
    this.left[color] += ms;
  }

  flagged(now: number): Color | undefined {
    const c = this.running;
    return c && this.remaining(c, now) <= 0 ? c : undefined;
  }
}

export function formatClock(ms: number): string {
  const total = Math.max(0, ms);
  if (total < 10_000) return (total / 1000).toFixed(1);
  const s = Math.ceil(total / 1000);
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}
