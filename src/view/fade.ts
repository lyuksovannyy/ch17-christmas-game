/** How long gore leftovers take to fade once their hold time is over (seconds). */
export const FADE_OUT_SEC = 0.8;

/**
 * Opacity of a leftover `age` seconds old that is held `holdSec`, then fades over `fadeSec`.
 * `holdSec` 0 = keep forever (always 1).
 */
export function fadeAlpha(age: number, holdSec: number, fadeSec = FADE_OUT_SEC): number {
  if (holdSec <= 0 || age <= holdSec) return 1;
  if (fadeSec <= 0) return 0;
  return Math.max(0, 1 - (age - holdSec) / fadeSec);
}
