import type { P2 } from '../../sprites';

/** Pure geometry helpers for the 2D cartoon set (no canvas/anim access, unit-tested). */

/** Horizontal scale that keeps area when the vertical scale is `y`. */
export const squashXZ = (y: number): number => 1 / Math.sqrt(Math.max(y, 0.01));

/** Unit direction from `a` to `b` on the board; falls back to +y when they coincide. */
export function flatDir(a: P2, b: P2): P2 {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l = Math.hypot(dx, dy);
  return l < 1e-8 ? { x: 0, y: 1 } : { x: dx / l, y: dy / l };
}

/** Screen angle (radians) that points along `dir`. */
export const angleOf = (dir: P2): number => Math.atan2(dir.y, dir.x);

/** First point along `dir` from `start` that clears the 0..8 board by `margin` squares. */
export function exitPoint(start: P2, dir: P2, margin = 1.5): P2 {
  const hi = 8 + margin;
  const lo = -margin;
  const ts: number[] = [];
  if (Math.abs(dir.x) > 1e-6) ts.push(((dir.x > 0 ? hi : lo) - start.x) / dir.x);
  if (Math.abs(dir.y) > 1e-6) ts.push(((dir.y > 0 ? hi : lo) - start.y) / dir.y);
  const t = Math.max(0, Math.min(...ts));
  return { x: start.x + dir.x * t, y: start.y + dir.y * t };
}

/** Duration scaled by travel distance, matching plain `slide2d` pacing. */
export const travelMs = (base: number, dist: number): number => base * (0.7 + Math.min(1, dist / 6) * 0.6);

export const lerpP = (a: P2, b: P2, t: number): P2 => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
