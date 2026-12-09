import type { P2 } from '../../sprites';

/** Max decal stamps per slide, so a long diagonal doesn't flood the board. */
const MAX_STEPS = 10;

/** Direction pointing away from `origin`; falls back to +x when the points coincide. */
export function awayFrom(at: P2, origin: P2): P2 {
  const dx = at.x - origin.x;
  const dy = at.y - origin.y;
  const len = Math.hypot(dx, dy);
  return len < 1e-6 ? { x: 1, y: 0 } : { x: dx / len, y: dy / len };
}

export interface FootprintStep {
  /** decal position, offset to one side of the travel line */
  at: P2;
  /** facing angle (radians) along the line of travel */
  angle: number;
  /** 0..1 fraction along the move, for timing the stamp with the slide */
  t: number;
}

/**
 * Bloody footprint marks along a slide from `from` to `to`: alternating left/right of the line,
 * roughly `perSquare` per board square, capped so long moves stay cheap to draw.
 */
export function footprintSteps(from: P2, to: P2, perSquare = 3): FootprintStep[] {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-3) return [];
  const ux = dx / len;
  const uy = dy / len;
  const angle = Math.atan2(uy, ux);
  const steps = Math.min(MAX_STEPS, Math.max(2, Math.round(len * perSquare)));
  const out: FootprintStep[] = [];
  for (let i = 0; i < steps; i++) {
    const t = (i + 0.5) / steps;
    const side = (i % 2 ? 1 : -1) * 0.09;
    out.push({ at: { x: from.x + dx * t - uy * side, y: from.y + dy * t + ux * side }, angle, t });
  }
  return out;
}
