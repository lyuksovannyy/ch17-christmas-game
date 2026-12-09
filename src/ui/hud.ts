import type { Color } from 'chessops/types';
import { CLASS_META, type Classification } from '../analysis/analyse';
import { formatClock } from '../core/clock';
import type { MoveRecord } from '../core/game';
import { GLYPH } from '../core/glyphs';
import { h, uiRoot } from './dom';

export interface HudActions {
  onResign(): void;
  onFlip(): void;
  onToggleView(): void;
  onSettings(): void;
  onNewGame(): void;
  onPgn(): void;
}

/** In-game heads-up display: players, clocks, captures, move list, eval bar, toolbar. */
export class Hud {
  readonly el: HTMLElement;
  private cards: Record<Color, { root: HTMLElement; name: HTMLElement; clock: HTMLElement; caps: HTMLElement }>;
  private movesEl: HTMLElement;
  private statusEl: HTMLElement;
  readonly side: HTMLElement;
  private evalBar: HTMLElement;
  private evalFill: HTMLElement;
  readonly toolbar: HTMLElement;
  private viewBtn: HTMLButtonElement;

  constructor(actions: HudActions) {
    const card = () => {
      const name = h('div', { class: 'name' });
      const clock = h('div', { class: 'clock' });
      const caps = h('div', { class: 'caps' });
      return { root: h('div', { class: 'player' }, name, clock, caps), name, clock, caps };
    };
    this.cards = { white: card(), black: card() };
    this.movesEl = h('div', { class: 'moves' });
    this.statusEl = h('div', { class: 'status' });
    this.side = h('div', { class: 'side' }, this.statusEl, this.movesEl);
    this.evalFill = h('div', { class: 'fill' });
    this.evalBar = h('div', { class: 'evalbar', style: 'display:none' }, this.evalFill);
    this.viewBtn = h('button', { class: 'ghost', title: 'Switch 2D / 3D board', onclick: actions.onToggleView }, '2D');
    this.toolbar = h(
      'div',
      { class: 'toolbar' },
      this.viewBtn,
      h('button', { class: 'ghost', title: 'Flip board', onclick: actions.onFlip }, '🔄'),
      h('button', { class: 'ghost', title: 'Settings', onclick: actions.onSettings }, '⚙'),
      h('button', { class: 'ghost', title: 'Copy PGN', onclick: actions.onPgn }, '📋 PGN'),
      h('button', { class: 'ghost', title: 'Resign', onclick: actions.onResign }, '🏳 Resign'),
      h('button', { class: 'green', title: 'New game', onclick: actions.onNewGame }, '🎁 New'),
    );
    this.el = h('div', { class: 'hud' }, h('div', { class: 'hud-top' }, this.cards.white.root, this.cards.black.root), this.side, this.evalBar, this.toolbar);
    uiRoot().append(this.el);
  }

  setNames(white: string, black: string): void {
    this.cards.white.name.textContent = `⚪ ${white}`;
    this.cards.black.name.textContent = `⚫ ${black}`;
  }

  setClocks(white: number | undefined, black: number | undefined, active: Color | undefined): void {
    for (const [c, ms] of [['white', white], ['black', black]] as const) {
      const card = this.cards[c];
      card.clock.textContent = ms === undefined ? '' : formatClock(ms);
      card.clock.classList.toggle('low', ms !== undefined && ms < 10_000 && active === c);
      card.root.classList.toggle('active', active === c);
    }
  }

  setCaptured(records: MoveRecord[]): void {
    const lost: Record<Color, string[]> = { white: [], black: [] };
    for (const r of records) for (const c of r.captured) lost[c.color].push(GLYPH[c.color][c.role]);
    // each player shows what they captured (opponent's pieces)
    this.cards.white.caps.textContent = lost.black.join('');
    this.cards.black.caps.textContent = lost.white.join('');
  }

  setStatus(text: string): void {
    this.statusEl.textContent = text;
  }

  setMoves(records: { san: string }[], opts: { current?: number; classes?: Classification[]; onClick?: (ply: number) => void } = {}): void {
    const rows: HTMLElement[] = [];
    for (let i = 0; i < records.length; i += 2) {
      const cell = (ply: number) => {
        const r = records[ply];
        if (!r) return h('span', {});
        const cls = opts.classes?.[ply];
        const meta = cls ? CLASS_META[cls] : undefined;
        return h(
          'span',
          {
            class: `mv ${opts.onClick ? 'click' : ''} ${opts.current === ply ? 'cur' : ''}`,
            onclick: opts.onClick ? () => opts.onClick!(ply) : undefined,
          },
          r.san,
          meta ? h('span', { class: 'badge', style: `background:${meta.color}`, title: meta.label }, meta.symbol) : null,
        );
      };
      rows.push(h('div', { class: 'mrow' }, h('span', { style: 'opacity:.5' }, `${i / 2 + 1}.`), cell(i), cell(i + 1)));
    }
    this.movesEl.replaceChildren(...rows);
    const cur = this.movesEl.querySelector('.cur') ?? this.movesEl.lastElementChild;
    cur?.scrollIntoView({ block: 'nearest' });
  }

  /** White-POV win% 0..100, or undefined to hide. */
  setEval(winWhite: number | undefined): void {
    this.evalBar.style.display = winWhite === undefined ? 'none' : '';
    if (winWhite !== undefined) this.evalFill.style.height = `${winWhite}%`;
  }

  /** Button shows the view you would switch to. */
  setViewLabel(current: '3d' | '2d'): void {
    this.viewBtn.textContent = current === '3d' ? '🗺 2D' : '🧊 3D';
  }

  setToolbarVisible(v: boolean): void {
    this.toolbar.style.display = v ? '' : 'none';
  }

  destroy(): void {
    this.el.remove();
  }
}
