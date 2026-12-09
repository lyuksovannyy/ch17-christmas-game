import type { Sfx } from '../audio/sfx';
import { LUCK_META, LUCK_OUTCOMES, type LuckOutcome } from '../core/luck';
import { h, uiRoot } from './dom';

/** DnD mode roll visuals. The result is decided before the spin; the animation just lands on it. */

export interface SpinOpts {
  /** "White", "Stockfish", "You"… shown above the wheel */
  who: string;
  /** ADHD mode: a 3-reel slot machine instead of the wheel */
  slots: boolean;
  /** animation speed multiplier (ADHD fast pacing) */
  speed: number;
  sfx: Sfx;
}

const SLICE = (Math.PI * 2) / LUCK_OUTCOMES.length;
const easeOut = (t: number) => 1 - (1 - t) ** 4;

const frames = (ms: number, step: (t: number) => void): Promise<void> =>
  new Promise((resolve) => {
    const t0 = performance.now();
    const tick = () => {
      const t = Math.min(1, (performance.now() - t0) / ms);
      step(t);
      if (t < 1) requestAnimationFrame(tick);
      else resolve();
    };
    requestAnimationFrame(tick);
  });

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Angle (radians, clockwise from the top pointer) that puts a random point of `outcome`'s slice under the pointer. */
export function wheelStopAngle(outcome: LuckOutcome, turns: number, jitter: number): number {
  const i = LUCK_OUTCOMES.indexOf(outcome);
  const inside = SLICE * (0.15 + 0.7 * Math.min(1, Math.max(0, jitter)));
  return turns * Math.PI * 2 + i * SLICE + inside;
}

function drawWheel(c: HTMLCanvasElement): void {
  const g = c.getContext('2d')!;
  const r = c.width / 2;
  g.clearRect(0, 0, c.width, c.height);
  LUCK_OUTCOMES.forEach((o, i) => {
    // slices laid out clockwise starting at the top
    const a0 = -Math.PI / 2 - (i + 1) * SLICE;
    const a1 = -Math.PI / 2 - i * SLICE;
    g.beginPath();
    g.moveTo(r, r);
    g.arc(r, r, r - 6, a0, a1);
    g.closePath();
    g.fillStyle = LUCK_META[o].color;
    g.fill();
    g.strokeStyle = '#ffd54a';
    g.lineWidth = 4;
    g.stroke();
    const mid = (a0 + a1) / 2;
    g.save();
    g.translate(r + Math.cos(mid) * r * 0.58, r + Math.sin(mid) * r * 0.58);
    g.rotate(mid + Math.PI / 2);
    g.fillStyle = '#fff';
    g.textAlign = 'center';
    g.font = `${Math.round(r * 0.22)}px system-ui`;
    g.fillText(LUCK_META[o].icon, 0, 0);
    g.font = `bold ${Math.round(r * 0.1)}px system-ui`;
    g.fillText(LUCK_META[o].label.toUpperCase(), 0, r * 0.17);
    g.restore();
  });
  g.beginPath();
  g.arc(r, r, r * 0.12, 0, Math.PI * 2);
  g.fillStyle = '#c8102e';
  g.fill();
  g.strokeStyle = '#fff';
  g.lineWidth = 3;
  g.stroke();
}

async function spinWheel(panel: HTMLElement, outcome: LuckOutcome, o: SpinOpts): Promise<void> {
  const canvas = h('canvas', { class: 'luck-wheel', width: 280, height: 280 });
  panel.append(h('div', { class: 'luck-pointer' }, '▼'), canvas);
  drawWheel(canvas);
  const target = wheelStopAngle(outcome, 4, Math.random());
  let lastSlice = 0;
  await frames(2200 / o.speed, (t) => {
    const a = target * easeOut(t);
    // slices are laid out counter-clockwise from the top; turning the wheel clockwise by `a` brings slice i under the pointer
    canvas.style.transform = `rotate(${(a * 180) / Math.PI}deg)`;
    const slice = Math.floor(a / SLICE);
    if (slice !== lastSlice) {
      lastSlice = slice;
      o.sfx.play('tick');
    }
  });
}

async function spinSlots(panel: HTMLElement, outcome: LuckOutcome, o: SpinOpts): Promise<void> {
  const ICON_H = 64;
  const strip = Array.from({ length: 24 }, (_, i) => LUCK_OUTCOMES[i % LUCK_OUTCOMES.length]);
  const reels = [0, 1, 2].map(() => {
    const inner = h('div', { class: 'reel-strip' }, ...[...strip, ...strip].map((x) => h('div', { class: 'reel-icon' }, LUCK_META[x].icon)));
    const reel = h('div', { class: 'reel' }, inner);
    return { reel, inner };
  });
  panel.append(h('div', { class: 'slots' }, ...reels.map((r) => r.reel)));
  // land on a copy of `outcome` in the second half of the strip
  const stopIndex = strip.length + LUCK_OUTCOMES.indexOf(outcome) + LUCK_OUTCOMES.length * 2;
  await Promise.all(
    reels.map(async (r, i) => {
      const spinMs = (1000 + i * 450) / o.speed;
      const dist = stopIndex * ICON_H;
      await frames(spinMs, (t) => {
        r.inner.style.transform = `translateY(${-(dist * easeOut(t)) % (strip.length * ICON_H * 2)}px)`;
      });
      r.reel.classList.add('stopped');
      o.sfx.play('bonk', 0.7);
    }),
  );
  panel.querySelector('.slots')?.classList.add('jackpot');
  o.sfx.play(outcome === 'success' ? 'sparkle' : 'hype');
}

/** Show the roll for `outcome` and resolve when the result has been shown. */
export async function showLuckRoll(outcome: LuckOutcome, o: SpinOpts): Promise<void> {
  const title = h('div', { class: 'luck-who' }, `🎲 ${o.who} rolls…`);
  const panel = h('div', { class: `luck-panel ${o.slots ? 'is-slots' : 'is-wheel'}` }, title);
  const result = h('div', { class: 'luck-result' });
  const layer = h('div', { class: 'luck-layer' }, panel);
  uiRoot().append(layer);
  try {
    if (o.slots) await spinSlots(panel, outcome, o);
    else await spinWheel(panel, outcome, o);
    const meta = LUCK_META[outcome];
    result.textContent = `${meta.icon} ${meta.label}!`;
    result.style.background = meta.color;
    panel.append(result);
    if (!o.slots) o.sfx.play(outcome === 'success' ? 'pop' : outcome === 'heart' ? 'lose' : 'boing');
    await sleep(650 / o.speed);
  } finally {
    layer.classList.add('out');
    window.setTimeout(() => layer.remove(), 250);
  }
}
