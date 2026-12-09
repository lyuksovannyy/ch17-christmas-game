import type { Color, Role } from 'chessops/types';
import { GLYPH } from '../core/glyphs';

/** Christmas token faces for the 2D board, drawn once per colour/role on a canvas and cached. */

export const TOKEN_PX = 256;

const STYLE = {
  white: { disc: ['#ffffff', '#dfe8f4'], rim: '#c8102e', dash: '#c8102e', glyph: '#1d2433', glyphStroke: '#ffffff', edge: '#9a0c22' },
  black: { disc: ['#2f4a37', '#0d1a12'], rim: '#d4a017', dash: '#f4e2a1', glyph: '#fff4d6', glyphStroke: '#0d1a12', edge: '#7a5a08' },
} as const;

/** Colour of the coin's side (the 2.5D thickness drawn below the face). */
export const tokenEdge = (color: Color): string => STYLE[color].edge;

function drawToken(color: Color, role: Role, decor: boolean): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = TOKEN_PX;
  const g = c.getContext('2d')!;
  const st = STYLE[color];
  const mid = TOKEN_PX / 2;
  // disc
  const grad = g.createRadialGradient(mid - 30, mid - 40, 10, mid, mid, 120);
  grad.addColorStop(0, st.disc[0]);
  grad.addColorStop(1, st.disc[1]);
  g.beginPath();
  g.arc(mid, mid, 116, 0, Math.PI * 2);
  g.fillStyle = grad;
  g.fill();
  g.lineWidth = 12;
  g.strokeStyle = st.rim;
  g.stroke();
  // candy-cane dashed inner ring
  g.setLineDash([10, 10]);
  g.lineWidth = 5;
  g.strokeStyle = st.dash;
  g.beginPath();
  g.arc(mid, mid, 98, 0, Math.PI * 2);
  g.stroke();
  g.setLineDash([]);
  // snow speckles
  g.fillStyle = color === 'white' ? 'rgba(120,150,200,0.35)' : 'rgba(255,255,255,0.35)';
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + 0.3;
    g.beginPath();
    g.arc(mid + Math.cos(a) * 84, mid + Math.sin(a) * 84, 3, 0, Math.PI * 2);
    g.fill();
  }
  // glyph (filled black-set glyphs read best on both discs)
  g.font = '150px "Segoe UI Symbol", "Apple Symbols", "Noto Sans Symbols2", "DejaVu Sans", serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  g.lineWidth = 10;
  g.strokeStyle = st.glyphStroke;
  g.strokeText(GLYPH.black[role], mid, mid + 8);
  g.fillStyle = st.glyph;
  g.fillText(GLYPH.black[role], mid, mid + 8);
  // christmas touches
  if (!decor) return c;
  if (role === 'king') {
    g.fillStyle = '#c8102e';
    g.beginPath();
    g.moveTo(mid - 34, mid - 52);
    g.lineTo(mid + 30, mid - 58);
    g.lineTo(mid + 52, mid - 100);
    g.closePath();
    g.fill();
    g.fillStyle = '#ffffff';
    g.fillRect(mid - 38, mid - 62, 72, 14);
    g.beginPath();
    g.arc(mid + 54, mid - 100, 11, 0, Math.PI * 2);
    g.fill();
  } else if (role === 'queen') {
    g.fillStyle = '#1d6b2c';
    for (const dx of [-22, 22]) {
      g.beginPath();
      g.ellipse(mid + dx, mid + 64, 20, 9, dx > 0 ? -0.4 : 0.4, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = '#e0102e';
    for (const dx of [-7, 7, 0]) {
      g.beginPath();
      g.arc(mid + dx, mid + (dx === 0 ? 56 : 66), 7, 0, Math.PI * 2);
      g.fill();
    }
  }
  return c;
}

const cache = new Map<string, HTMLCanvasElement>();

/** `decor`: santa hat / holly (off in matchmaking). */
export function tokenImage(color: Color, role: Role, decor = true): HTMLCanvasElement {
  const key = `${color}-${role}-${decor}`;
  let c = cache.get(key);
  if (!c) cache.set(key, (c = drawToken(color, role, decor)));
  return c;
}
