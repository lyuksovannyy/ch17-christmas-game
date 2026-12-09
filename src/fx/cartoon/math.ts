import { Vector3 } from 'three';

/** Pure geometry helpers for the cartoon set (no scene access, unit-tested). */

/** Horizontal scale that keeps volume when the vertical scale is `y`. */
export const squashXZ = (y: number): number => 1 / Math.sqrt(Math.max(y, 0.01));

/** Unit direction from `a` to `b` on the board plane; `fallback` (+z) when they coincide. */
export function flatDir(a: Vector3, b: Vector3, out = new Vector3()): Vector3 {
  out.set(b.x - a.x, 0, b.z - a.z);
  return out.lengthSq() < 1e-8 ? out.set(0, 0, 1) : out.normalize();
}

/** Yaw (rotation.y) that points an object's local +z along `dir`. */
export const yawOf = (dir: Vector3): number => Math.atan2(dir.x, dir.z);

/** First point along `dir` from `start` where |x| or |z| reaches `edge` (off the board). */
export function exitPoint(start: Vector3, dir: Vector3, edge = 6.5): Vector3 {
  const hits = [
    [dir.x, start.x],
    [dir.z, start.z],
  ]
    .filter(([d]) => Math.abs(d) > 1e-6)
    .map(([d, s]) => (Math.sign(d) * edge - s) / d);
  const s = Math.max(0, Math.min(...hits));
  return start.clone().addScaledVector(dir, s).setY(start.y);
}

/** Duration scaled by travel distance, matching plain `slide` pacing. */
export const travelMs = (base: number, dist: number): number => base * (0.7 + Math.min(1, dist / 6) * 0.6);
