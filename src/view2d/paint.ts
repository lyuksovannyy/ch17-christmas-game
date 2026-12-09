/** Static Christmas board art for the 2D view, painted once into an offscreen canvas. */

/** Frame width around the 8×8 squares, in squares. */
export const FRAME = 0.55;
export const BOARD_SPAN = 8 + FRAME * 2;

export const LIGHT_SQ = '#f2e8d0';
export const DARK_SQ = '#3f7a52';

const PX = 80;

function holly(g: CanvasRenderingContext2D, x: number, y: number, s: number, rot: number): void {
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  g.scale(s, s);
  g.fillStyle = '#1f6b34';
  g.strokeStyle = '#0d3b1b';
  g.lineWidth = 0.02;
  for (const a of [-0.5, 0.5]) {
    g.save();
    g.rotate(a);
    g.beginPath();
    g.moveTo(0, 0);
    g.quadraticCurveTo(0.12, -0.2, 0, -0.5);
    g.quadraticCurveTo(-0.12, -0.2, 0, 0);
    g.fill();
    g.stroke();
    g.restore();
  }
  g.fillStyle = '#d1122e';
  for (const [bx, by] of [[0, 0], [0.07, 0.05], [-0.07, 0.05]]) {
    g.beginPath();
    g.arc(bx, by, 0.065, 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = 'rgba(255,255,255,0.7)';
  g.beginPath();
  g.arc(-0.02, -0.02, 0.018, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

/** Board centred on the origin, 1 unit = 1 square, +y down (screen orientation for White). */
export function paintBoard(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = Math.round(BOARD_SPAN * PX);
  const g = c.getContext('2d')!;
  g.scale(PX, PX);
  g.translate(BOARD_SPAN / 2, BOARD_SPAN / 2);
  const half = BOARD_SPAN / 2;

  // wooden frame
  const wood = g.createLinearGradient(-half, -half, half, half);
  wood.addColorStop(0, '#6b3a1c');
  wood.addColorStop(0.5, '#4a2410');
  wood.addColorStop(1, '#6b3a1c');
  g.fillStyle = wood;
  g.beginPath();
  g.roundRect(-half, -half, BOARD_SPAN, BOARD_SPAN, 0.28);
  g.fill();
  // wood grain
  g.strokeStyle = 'rgba(0,0,0,0.12)';
  g.lineWidth = 0.015;
  for (let i = 0; i < 40; i++) {
    const y = -half + (i / 40) * BOARD_SPAN;
    g.beginPath();
    g.moveTo(-half, y);
    g.bezierCurveTo(-1.5, y + 0.06, 1.5, y - 0.06, half, y + 0.03);
    g.stroke();
  }
  // candy-cane band just outside the squares
  const band = 0.13;
  g.save();
  g.beginPath();
  g.rect(-4 - band, -4 - band, 8 + band * 2, 8 + band * 2);
  g.rect(4, -4, -8, 8);
  g.clip('evenodd');
  g.fillStyle = '#ffffff';
  g.fillRect(-half, -half, BOARD_SPAN, BOARD_SPAN);
  g.strokeStyle = '#d1122e';
  g.lineWidth = 0.09;
  for (let d = -12; d <= 12; d += 0.22) {
    g.beginPath();
    g.moveTo(d - 6, -6);
    g.lineTo(d + 6, 6);
    g.stroke();
  }
  g.restore();

  // squares
  for (let r = 0; r < 8; r++)
    for (let f = 0; f < 8; f++) {
      const light = (r + f) % 2 === 1;
      const x = f - 4;
      const y = 3 - r;
      const grad = g.createLinearGradient(x, y, x + 1, y + 1);
      if (light) {
        grad.addColorStop(0, '#fbf4e2');
        grad.addColorStop(1, LIGHT_SQ);
      } else {
        grad.addColorStop(0, '#4b8a5f');
        grad.addColorStop(1, DARK_SQ);
      }
      g.fillStyle = grad;
      g.fillRect(x, y, 1, 1);
      // frost speckles
      g.fillStyle = light ? 'rgba(140,170,210,0.12)' : 'rgba(255,255,255,0.08)';
      for (let k = 0; k < 6; k++) {
        const sx = x + ((f * 37 + r * 11 + k * 23) % 97) / 97;
        const sy = y + ((f * 13 + r * 41 + k * 59) % 89) / 89;
        g.beginPath();
        g.arc(sx, sy, 0.02 + (k % 3) * 0.008, 0, Math.PI * 2);
        g.fill();
      }
    }
  g.strokeStyle = 'rgba(0,0,0,0.35)';
  g.lineWidth = 0.025;
  g.strokeRect(-4, -4, 8, 8);

  // holly in the corners, snow caps on the frame edges
  const k = half - 0.27;
  holly(g, -k, -k, 0.55, -0.8);
  holly(g, k, -k, 0.55, 0.8);
  holly(g, -k, k, 0.55, -2.3);
  holly(g, k, k, 0.55, 2.3);
  g.fillStyle = 'rgba(255,255,255,0.9)';
  for (let i = 0; i < 26; i++) {
    const t = -3.6 + (i / 25) * 7.2;
    const rr = 0.07 + ((i * 7) % 5) * 0.012;
    for (const [x, y] of [[t, -half + 0.06], [t, half - 0.06], [-half + 0.06, t], [half - 0.06, t]]) {
      g.beginPath();
      g.arc(x, y, rr, 0, Math.PI * 2);
      g.fill();
    }
  }
  return c;
}

/** A soft glowing bulb sprite for the garland. */
export function paintGlow(color: string): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.18, color);
  grad.addColorStop(0.45, `${color}66`);
  grad.addColorStop(1, `${color}00`);
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return c;
}
