import type { P2, SpriteDeco } from '../../sprites';
import type { Overlay } from '../types';

/**
 * Prop drawing, split two ways:
 *  - sprite-local deco (token space: origin = coin centre, `r` = radius, already rotated/squashed
 *    with the token) for anything that should travel with a piece.
 *  - screen-space overlays (via `Projector`) for anything that lives at a board position
 *    independent of any one sprite (candy cane, snowman, gift box, snowball, comic bubble).
 * Every factory takes a small mutable state object that the calling animation updates each frame.
 */

function star(g: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
  g.beginPath();
  for (let k = 0; k < 10; k++) {
    const rr = k % 2 ? r * 0.45 : r;
    const a = (k / 10) * Math.PI * 2 - Math.PI / 2;
    const x = cx + Math.cos(a) * rr;
    const y = cy + Math.sin(a) * rr;
    if (k === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
  g.closePath();
  g.fill();
}

// ---------------------------------------------------------------- sprite-local deco

/** Coiled spring under the coin; `t` 0 = relaxed, 1 = fully compressed. */
export function springDeco(state: { t: number }): SpriteDeco {
  return (g, r) => {
    const coils = 4;
    const h = r * 0.9 * (1 - state.t * 0.6);
    g.save();
    g.translate(0, r * 0.95);
    g.strokeStyle = '#c8c8c8';
    g.lineWidth = Math.max(1, r * 0.07);
    g.beginPath();
    for (let i = 0; i <= coils * 2; i++) {
      const y = -(i / (coils * 2)) * h;
      const x = (i % 2 ? 1 : -1) * r * 0.32;
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.stroke();
    g.restore();
  };
}

/** Monster-truck cab + spinning wheels under the coin. */
export function truckDeco(state: { spin: number }): SpriteDeco {
  return (g, r) => {
    g.save();
    g.fillStyle = '#b8111f';
    g.fillRect(-r * 0.3, -r * 1.05, r * 0.6, r * 0.5);
    g.fillStyle = 'rgba(180,230,255,0.85)';
    g.fillRect(-r * 0.22, -r * 0.98, r * 0.44, r * 0.2);
    g.fillStyle = '#161616';
    const corners: [number, number][] = [
      [-r * 0.78, -r * 0.55],
      [r * 0.78, -r * 0.55],
      [-r * 0.78, r * 0.6],
      [r * 0.78, r * 0.6],
    ];
    for (const [x, y] of corners) {
      g.save();
      g.translate(x, y);
      g.rotate(state.spin);
      g.beginPath();
      g.arc(0, 0, r * 0.22, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = '#555';
      g.lineWidth = Math.max(1, r * 0.04);
      g.beginPath();
      g.moveTo(-r * 0.22, 0);
      g.lineTo(r * 0.22, 0);
      g.moveTo(0, -r * 0.22);
      g.lineTo(0, r * 0.22);
      g.stroke();
      g.restore();
    }
    g.restore();
  };
}

/** Tiny sleigh riding under the coin; `scale` 0..1 pops it in/out. */
export function sleighDeco(state: { scale: number }): SpriteDeco {
  return (g, r) => {
    if (state.scale <= 0) return;
    g.save();
    g.globalAlpha *= Math.min(1, state.scale);
    g.scale(state.scale, state.scale);
    g.fillStyle = '#c8102e';
    g.fillRect(-r * 0.5, r * 0.55, r, r * 0.35);
    g.fillStyle = '#ffc93c';
    for (const side of [-1, 1]) g.fillRect(side * r * 0.42 - r * 0.03, r * 0.9, r * 0.06, r * 0.22);
    g.restore();
  };
}

/** Two googly eyes that jiggle; `amount` 0..1 fades them in/out. */
export function googlyEyesDeco(state: { amount: number }): SpriteDeco {
  return (g, r, _s, timeSec) => {
    if (state.amount <= 0) return;
    g.save();
    g.globalAlpha *= state.amount;
    for (const side of [-1, 1]) {
      const ex = side * r * 0.32;
      const ey = -r * 0.25;
      g.fillStyle = '#fff';
      g.beginPath();
      g.arc(ex, ey, r * 0.22, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = 'rgba(0,0,0,0.4)';
      g.lineWidth = 1;
      g.stroke();
      const jx = Math.sin(timeSec * 23 + side * 2.1) * r * 0.08;
      const jy = Math.cos(timeSec * 19 + side) * r * 0.08;
      g.fillStyle = '#111';
      g.beginPath();
      g.arc(ex + jx, ey + jy, r * 0.09, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
  };
}

/** A single sweat drop near the top of the coin; `amount` 0..1 fades it in. */
export function sweatDropDeco(state: { amount: number }): SpriteDeco {
  return (g, r, _s, timeSec) => {
    if (state.amount <= 0) return;
    const bob = Math.sin(timeSec * 9) * r * 0.05;
    g.save();
    g.globalAlpha *= state.amount;
    g.fillStyle = '#7ec8ff';
    g.beginPath();
    g.moveTo(r * 0.55, -r * 0.85 + bob);
    g.quadraticCurveTo(r * 0.75, -r * 0.5 + bob, r * 0.55, -r * 0.35 + bob);
    g.quadraticCurveTo(r * 0.35, -r * 0.5 + bob, r * 0.55, -r * 0.85 + bob);
    g.fill();
    g.restore();
  };
}

/** Three spinning stars above the coin; `amount` 0..1 fades them in. */
export function dizzyStarsDeco(state: { amount: number }): SpriteDeco {
  return (g, r, _s, timeSec) => {
    if (state.amount <= 0) return;
    g.save();
    g.globalAlpha *= state.amount;
    g.fillStyle = '#ffd54a';
    const n = 3;
    for (let i = 0; i < n; i++) {
      const a = timeSec * 4 + (i / n) * Math.PI * 2;
      const x = Math.cos(a) * r * 0.9;
      const y = -r * 1.3 + Math.sin(a) * r * 0.25;
      star(g, x, y, r * 0.16);
    }
    g.restore();
  };
}

/** Two striped running legs under a fleeing coin; `stride` drives the alternating kick, `lift` 0..1 fades them in. */
export function legsDeco(state: { stride: number; lift: number }): SpriteDeco {
  return (g, r) => {
    if (state.lift <= 0) return;
    g.save();
    g.globalAlpha *= Math.min(1, state.lift);
    for (const side of [-1, 1]) {
      const kick = Math.sin(state.stride + (side > 0 ? Math.PI : 0)) * r * 0.4;
      const hipY = r * 0.75 * state.lift;
      const footY = r * 1.3 * state.lift;
      g.strokeStyle = side > 0 ? '#c8102e' : '#ffffff';
      g.lineWidth = Math.max(1.5, r * 0.12);
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(side * r * 0.22, hipY);
      g.lineTo(side * r * 0.22 + kick * 0.5, footY);
      g.stroke();
      g.fillStyle = '#161616';
      g.beginPath();
      g.ellipse(side * r * 0.22 + kick * 0.5, footY, r * 0.14, r * 0.08, 0, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
  };
}

// ---------------------------------------------------------------- screen-space overlays

/** A candy cane swung like a hammer; `pos`/`z` place the handle, `angle` its swing, `scale` 0..1 pops it in/out. */
export function caneOverlay(state: { pos: P2; z: number; angle: number; scale: number }): Overlay {
  return (g, pr) => {
    if (state.scale <= 0) return;
    const p = pr.toScreen(state.pos.x, state.pos.y, state.z);
    const u = pr.unit;
    g.save();
    g.translate(p.x, p.y);
    g.rotate(state.angle);
    g.scale(state.scale, state.scale);
    const len = u * 0.9;
    const segs = 6;
    for (let i = 0; i < segs; i++) {
      g.fillStyle = i % 2 ? '#ffffff' : '#d4002a';
      g.fillRect(-u * 0.05, -((i + 1) / segs) * len, u * 0.1, len / segs);
    }
    g.strokeStyle = '#d4002a';
    g.lineWidth = u * 0.1;
    g.beginPath();
    g.arc(u * 0.12, -len, u * 0.12, Math.PI, Math.PI * 2);
    g.stroke();
    g.restore();
  };
}

/** A three-ball snowman swallowing the victim's square; `squish` flattens it as it melts. */
export function snowmanOverlay(state: { pos: P2; scale: number; alpha: number; squish: number }): Overlay {
  return (g, pr) => {
    if (state.alpha <= 0) return;
    const p = pr.toScreen(state.pos.x, state.pos.y, 0);
    const u = pr.unit;
    g.save();
    g.globalAlpha = state.alpha;
    g.translate(p.x, p.y);
    g.scale(state.scale * (1 + state.squish * 0.4), state.scale * Math.max(0.05, 1 - state.squish));
    const balls: [number, number][] = [
      [0.42, 0],
      [0.3, -0.62],
      [0.21, -1.0],
    ];
    for (const [r, dy] of balls) {
      g.fillStyle = '#f4f8ff';
      g.beginPath();
      g.arc(0, dy * u, r * u, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = 'rgba(0,0,0,0.12)';
      g.stroke();
    }
    g.fillStyle = '#ff7a1a';
    g.beginPath();
    g.moveTo(0, -1.0 * u);
    g.lineTo(0.22 * u, -0.97 * u);
    g.lineTo(0, -0.93 * u);
    g.closePath();
    g.fill();
    g.fillStyle = '#111';
    g.beginPath();
    g.arc(-0.07 * u, -1.05 * u, 0.03 * u, 0, Math.PI * 2);
    g.arc(0.07 * u, -1.05 * u, 0.03 * u, 0, Math.PI * 2);
    g.fill();
    g.restore();
  };
}

/** A wrapped gift box; `wobble` drives a comic shiver, `color` is a CSS colour for the box. */
export function giftBoxOverlay(state: { pos: P2; scale: number; alpha: number; wobble: number; color: string }): Overlay {
  return (g, pr, timeSec) => {
    if (state.alpha <= 0) return;
    const p = pr.toScreen(state.pos.x, state.pos.y, 0);
    const u = pr.unit * 0.55 * state.scale;
    g.save();
    g.globalAlpha = state.alpha;
    g.translate(p.x, p.y - u * 0.5);
    g.rotate(Math.sin(timeSec * 10) * state.wobble * 0.15);
    g.fillStyle = state.color;
    g.fillRect(-u * 0.5, -u * 0.5, u, u);
    g.fillStyle = '#ffc93c';
    g.fillRect(-u * 0.08, -u * 0.5, u * 0.16, u);
    g.fillRect(-u * 0.5, -u * 0.08, u, u * 0.16);
    g.beginPath();
    g.ellipse(-u * 0.18, -u * 0.5, u * 0.16, u * 0.09, -0.5, 0, Math.PI * 2);
    g.ellipse(u * 0.18, -u * 0.5, u * 0.16, u * 0.09, 0.5, 0, Math.PI * 2);
    g.fill();
    g.restore();
  };
}

/** A lobbed snowball; `scale` 0..1 pops it in/out. */
export function snowballOverlay(state: { pos: P2; z: number; scale: number }): Overlay {
  return (g, pr) => {
    if (state.scale <= 0) return;
    const p = pr.toScreen(state.pos.x, state.pos.y, state.z);
    const r = pr.unit * 0.13 * state.scale;
    g.fillStyle = '#f4f8ff';
    g.beginPath();
    g.arc(p.x, p.y, r, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = 'rgba(0,0,0,0.12)';
    g.stroke();
  };
}

/** A jagged "POW!"-style comic speech bubble. */
export function comicBubbleOverlay(state: { pos: P2; z: number; scale: number; alpha: number; text: string }): Overlay {
  return (g, pr) => {
    if (state.alpha <= 0 || state.scale <= 0) return;
    const p = pr.toScreen(state.pos.x, state.pos.y, state.z);
    const u = pr.unit;
    g.save();
    g.globalAlpha = state.alpha;
    g.translate(p.x, p.y);
    g.scale(state.scale, state.scale);
    g.rotate(-0.08);
    const w = u * 0.9;
    const h = u * 0.5;
    g.fillStyle = '#fff6c8';
    g.strokeStyle = '#1a1a1a';
    g.lineWidth = Math.max(1.5, u * 0.045);
    g.beginPath();
    const spikes = 10;
    for (let i = 0; i < spikes; i++) {
      const a = (i / spikes) * Math.PI * 2;
      const rr = i % 2 ? 0.92 : 1.12;
      const x = Math.cos(a) * w * 0.5 * rr;
      const y = Math.sin(a) * h * 0.5 * rr;
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.closePath();
    g.fill();
    g.stroke();
    g.fillStyle = '#c8102e';
    g.font = `bold ${h * 0.55}px system-ui, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(state.text, 0, 0);
    g.restore();
  };
}
