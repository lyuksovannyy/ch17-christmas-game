import { CLASS_META, type Classification, type PlyAnalysis, type Recap } from '../analysis/analyse';
import { h, modal } from './dom';

export const whiteWin = (p: PlyAnalysis): number => (p.mover === 'white' ? p.winAfter : 100 - p.winAfter);

export function drawEvalGraph(canvas: HTMLCanvasElement, plies: PlyAnalysis[], current?: number): void {
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth || 600;
  const hgt = canvas.clientHeight || 140;
  canvas.width = w * dpr;
  canvas.height = hgt * dpr;
  const g = canvas.getContext('2d')!;
  g.scale(dpr, dpr);
  g.clearRect(0, 0, w, hgt);
  const pts = [50, ...plies.map(whiteWin)];
  const x = (i: number) => (i / Math.max(1, pts.length - 1)) * w;
  const y = (v: number) => hgt - (v / 100) * hgt;
  g.beginPath();
  g.moveTo(0, hgt);
  pts.forEach((v, i) => g.lineTo(x(i), y(v)));
  g.lineTo(w, hgt);
  g.closePath();
  g.fillStyle = 'rgba(244,248,255,0.85)';
  g.fill();
  g.strokeStyle = 'rgba(255,255,255,0.25)';
  g.beginPath();
  g.moveTo(0, hgt / 2);
  g.lineTo(w, hgt / 2);
  g.stroke();
  plies.forEach((p, i) => {
    if (!['blunder', 'mistake', 'brilliant', 'inaccuracy'].includes(p.classification)) return;
    g.fillStyle = CLASS_META[p.classification].color;
    g.beginPath();
    g.arc(x(i + 1), y(whiteWin(p)), 4, 0, Math.PI * 2);
    g.fill();
  });
  if (current !== undefined) {
    g.strokeStyle = '#ffd54a';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(x(current + 1), 0);
    g.lineTo(x(current + 1), hgt);
    g.stroke();
  }
}

/** Map a click on the graph to a ply index. */
export function graphPly(canvas: HTMLCanvasElement, ev: MouseEvent, plies: number): number {
  const r = canvas.getBoundingClientRect();
  const i = Math.round(((ev.clientX - r.left) / r.width) * plies) - 1;
  return Math.max(0, Math.min(plies - 1, i));
}

export interface RecapHandlers {
  title: string;
  subtitle: string;
  analyse(onProgress: (done: number, total: number) => void): Promise<{ plies: PlyAnalysis[]; recap: Recap }>;
  /** cached analysis, if any */
  cached?: { plies: PlyAnalysis[]; recap: Recap };
  review(ply: number): void;
  replay(): void;
  newGame(): void;
  pgn(): void;
}

const ORDER: Classification[] = ['brilliant', 'best', 'excellent', 'good', 'inaccuracy', 'mistake', 'blunder'];

export function showRecap(hd: RecapHandlers): () => void {
  const body = h('div', { class: 'recap' });
  const summary = h('div', {});
  const analyseBtn = h('button', { class: 'green', onclick: () => void run() }, '🔍 Analyze with Stockfish');
  let close: () => void = () => {};
  const go = (fn: () => void) => () => {
    close();
    fn();
  };

  const renderSummary = (plies: PlyAnalysis[], recap: Recap) => {
    analyseBtn.remove();
    const card = (label: string, s: Recap['white']) =>
      h('div', { class: 'card' },
        h('div', {}, label),
        h('div', { class: 'big' }, `${s.accuracy}%`),
        h('table', {}, ...ORDER.map((c) => h('tr', {}, h('td', {}, h('span', { class: 'badge', style: `background:${CLASS_META[c].color}` }, CLASS_META[c].symbol), ' ', CLASS_META[c].label), h('td', { style: 'text-align:right' }, s.counts[c])))),
      );
    const canvas = h('canvas', { class: 'graph', title: 'Click to jump to that move' });
    canvas.addEventListener('click', (e) => go(() => hd.review(graphPly(canvas, e, plies.length)))());
    summary.replaceChildren(
      h('div', { class: 'acc' }, card('⚪ White accuracy', recap.white), card('⚫ Black accuracy', recap.black)),
      canvas,
      recap.keyMoments.length
        ? h('div', {}, h('h3', {}, '⭐ Key moments'), h('ul', { class: 'moments' }, ...recap.keyMoments.map((k) =>
            h('li', { onclick: go(() => hd.review(k.ply)) },
              `${Math.floor(k.ply / 2) + 1}${k.mover === 'white' ? '.' : '…'} ${k.san} `,
              h('span', { class: 'badge', style: `background:${CLASS_META[k.classification].color}` }, CLASS_META[k.classification].label),
              k.bestSan && k.classification !== 'brilliant' ? h('span', { style: 'opacity:.7' }, `  best was ${k.bestSan}`) : null,
            ))))
        : h('p', {}, 'A clean game — no big swings.'),
    );
    requestAnimationFrame(() => drawEvalGraph(canvas, plies));
  };

  const run = async () => {
    analyseBtn.disabled = true;
    const bar = h('div', {});
    const label = h('small', {}, 'Stockfish is reviewing the game…');
    summary.replaceChildren(label, h('div', { class: 'progress' }, bar));
    try {
      const { plies, recap } = await hd.analyse((d, t) => {
        bar.style.width = `${(d / t) * 100}%`;
        label.textContent = `Stockfish is reviewing the game… ${d}/${t}`;
      });
      renderSummary(plies, recap);
    } catch (e) {
      summary.replaceChildren(h('p', { class: 'warn' }, `Analysis failed: ${(e as Error).message}`));
      analyseBtn.disabled = false;
    }
  };

  body.append(
    h('h1', {}, hd.title),
    h('div', { class: 'result' }, hd.subtitle),
    summary,
    h('div', { class: 'actions' },
      analyseBtn,
      h('button', { class: 'ghost', onclick: go(() => hd.review(0)) }, '🧐 Review moves'),
      h('button', { class: 'ghost', onclick: go(hd.replay) }, '🎬 Replay'),
      h('button', { class: 'ghost', onclick: hd.pgn }, '📋 PGN'),
      h('button', { onclick: go(hd.newGame) }, '🎁 New game'),
    ),
  );
  if (hd.cached) renderSummary(hd.cached.plies, hd.cached.recap);
  close = modal(body);
  return close;
}
