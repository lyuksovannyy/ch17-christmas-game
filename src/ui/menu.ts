import { TIME_PRESETS } from '../core/clock';
import type { GameConfig, Mode } from '../core/game';
import { VARIANTS, type Variant } from '../core/rules';
import { engineAvailable, engineKindFor } from '../engine/engine';
import { ELO_DEFAULT, ELO_MAX, ELO_MIN, eloLabel, ENGINE_ELO } from '../engine/uci';
import { field, h, modal, select, toggle } from './dom';

const KEY = 'xmas-chess.lastGame.v2';

interface MenuState {
  mode: Mode;
  variant: Variant;
  color: 'white' | 'black' | 'random';
  elo: number;
  timeId: string;
  customBase: number;
  customInc: number;
  idx960: number;
  luck: boolean;
}

const DEFAULT: MenuState = { mode: 'engine', variant: 'standard', color: 'white', elo: ELO_DEFAULT, timeId: 'none', customBase: 5, customInc: 3, idx960: 518, luck: false };

function load(): MenuState {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<MenuState>;
    const s = { ...DEFAULT, ...raw };
    if (!VARIANTS.some((v) => v.id === s.variant)) s.variant = DEFAULT.variant;
    s.elo = Math.min(ELO_MAX, Math.max(ELO_MIN, Math.round(Number(s.elo) / 50) * 50 || DEFAULT.elo));
    s.luck = s.luck === true;
    s.idx960 = Math.min(959, Math.max(0, Math.floor(Number(s.idx960)) || 0));
    return s;
  } catch {
    return { ...DEFAULT };
  }
}

/** Start screen. Resolves with the chosen game config. */
export function showMenu(): Promise<GameConfig> {
  const s = load();
  return new Promise((resolve) => {
    const body = h('div', {});
    let close = () => {};
    const render = () => {
      body.replaceChildren();
      const seg = <T extends string>(opts: [T, string][], cur: T, set: (v: T) => void) =>
        h('div', { class: 'seg' }, ...opts.map(([v, l]) => h('button', { class: v === cur ? 'on' : '', onclick: () => (set(v), render()) }, l)));
      const variantInfo = VARIANTS.find((v) => v.id === s.variant)!;
      const engineOk = engineAvailable(s.variant);
      const range = ENGINE_ELO[engineKindFor(s.variant)];
      const eloNote = () =>
        s.elo >= range.max ? 'full strength' : s.elo < range.min ? `approximate (engine floor ${range.min})` : 'native UCI_Elo';
      const elo = h('input', { type: 'range', min: ELO_MIN, max: ELO_MAX, step: 50, value: s.elo, oninput: () => {
        s.elo = Number(elo.value);
        eloText.textContent = eloLabel(s.elo);
        eloHint.textContent = eloNote();
      } });
      const eloText = h('span', {}, eloLabel(s.elo));
      const eloHint = h('small', { style: 'display:block;opacity:.6' }, eloNote());
      const idx = h('input', { type: 'number', min: 0, max: 959, value: s.idx960, style: 'width:6em', onchange: () => {
        s.idx960 = Math.min(959, Math.max(0, Math.floor(Number(idx.value)) || 0));
        idx.value = String(s.idx960);
      } });
      const base = h('input', { type: 'number', min: 0.5, max: 180, step: 0.5, value: s.customBase, style: 'width:5em', onchange: () => (s.customBase = Math.max(0.5, Number(base.value) || 5)) });
      const inc = h('input', { type: 'number', min: 0, max: 60, value: s.customInc, style: 'width:5em', onchange: () => (s.customInc = Math.max(0, Number(inc.value) || 0)) });

      body.append(
        h('h1', {}, '🎄 Christmas Chess'),
        h('div', { class: 'grid2' },
          field('Opponent', seg<Mode>([['engine', '🤖 Stockfish'], ['local', '👥 Local 2P']], s.mode, (v) => (s.mode = v))),
          field('Variant', select(VARIANTS.map((v) => ({ value: v.id, label: v.label })), s.variant, (v) => ((s.variant = v), render())), variantInfo.blurb),
          s.variant === 'chess960'
            ? field('Chess960 position (0–959)', h('div', { class: 'row' }, idx, h('button', { class: 'ghost', onclick: () => ((s.idx960 = Math.floor(Math.random() * 960)), render()) }, '🎲 Random')))
            : null,
          s.mode === 'engine' ? field('Play as', seg<MenuState['color']>([['white', '⚪ White'], ['black', '⚫ Black'], ['random', '🎲']], s.color, (v) => (s.color = v))) : null,
          s.mode === 'engine' ? field('Stockfish strength', h('div', {}, elo, h('div', {}, eloText, eloHint))) : null,
          field(
            'DnD mode',
            h('label', { class: 'check' }, toggle(s.luck, (v) => (s.luck = v)), h('span', {}, '🎲 Luck roll on every move')),
            'Moves can fail, misclick to a nearby square, or the piece dies of a heart attack (kings are immune). Applies to both sides.',
          ),
          field('Time control', select([...TIME_PRESETS.map((p) => ({ value: p.id, label: p.label })), { value: 'custom', label: 'Custom…' }], s.timeId, (v) => ((s.timeId = v), render()))),
          s.timeId === 'custom' ? field('Minutes + increment (s)', h('div', { class: 'row' }, base, '+', inc)) : null,
        ),
        s.mode === 'engine' && !engineOk
          ? h('p', { class: 'warn' }, '⚠ Variant engine needs cross-origin isolation (COOP/COEP headers). Run via `npm run dev` / `npm run preview`.')
          : '',
        h('div', { class: 'actions' },
          h('button', { class: 'green', disabled: s.mode === 'engine' && !engineOk, onclick: start }, '🎁 Start game'),
        ),
      );
    };
    const start = () => {
      localStorage.setItem(KEY, JSON.stringify(s));
      const humanColor = s.color === 'random' ? (Math.random() < 0.5 ? 'white' : 'black') : s.color;
      const preset = TIME_PRESETS.find((p) => p.id === s.timeId);
      const timeControl = s.timeId === 'custom' ? { baseMs: s.customBase * 60_000, incMs: s.customInc * 1000 } : preset?.tc;
      close();
      resolve({
        mode: s.mode,
        variant: s.variant,
        chess960Index: s.variant === 'chess960' ? s.idx960 : undefined,
        humanColor,
        engineElo: s.elo,
        timeControl,
        luck: s.luck,
      });
    };
    render();
    close = modal(body, { cls: 'menu' });
  });
}
