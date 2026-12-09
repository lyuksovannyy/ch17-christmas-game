import { ADHD_OPTIONS, GORE_FADE_MAX, type FxMode, type SettingsStore } from '../settings/store';
import { field, h, modal, toggle } from './dom';

const FX: [FxMode, string, string][] = [
  ['none', '✨ Classic', 'Clean slides and fades.'],
  ['cartoon', '🤪 Cartoon', 'Goofy per-piece moves and kills.'],
  ['gore', '🩸 Gore', 'Pieces shatter and bleed. Debris stays on the board.'],
];

export function openSettings(store: SettingsStore): void {
  const body = h('div', {});
  const render = () => {
    const s = store.get();
    const vol = (v: number, set: (n: number) => void) => {
      const r = h('input', { type: 'range', min: 0, max: 100, value: Math.round(v * 100), oninput: () => set(Number(r.value) / 100) });
      return r;
    };
    const check = (label: string, on: boolean, set: (v: boolean) => void, disabled = false, hint?: string) =>
      h('label', { class: `check ${disabled ? 'disabled' : ''}` }, toggle(on, (v) => (set(v), render()), disabled), h('span', {}, label), hint ? h('small', { style: 'opacity:.6' }, hint) : null);
    const fadeText = (v: number) => (v === 0 ? 'stays forever' : `fades after ${v}s`);
    const fadeLabel = h('span', {}, fadeText(s.goreFadeSec));
    body.replaceChildren(
      h('h2', {}, '⚙ Settings'),
      field(
        'Board view',
        h('div', { class: 'seg' }, ...([['3d', '🧊 3D'], ['2d', '🗺 2D']] as const).map(([id, label]) => h('button', { class: s.view === id ? 'on' : '', onclick: () => (store.update({ view: id }), render()) }, label))),
        'Effects, modes and drag-and-drop work in both views.',
      ),
      field(
        'Kill & move effects',
        h('div', { class: 'seg' }, ...FX.map(([id, label]) => h('button', { class: s.fx === id ? 'on' : '', title: FX.find((f) => f[0] === id)![2], onclick: () => (store.update({ fx: id }), render()) }, label))),
        FX.find((f) => f[0] === s.fx)![2] + ' Cartoon and Gore are separate effect sets: one at a time.',
      ),
      check('Realistic anatomy (gore)', s.realisticAnatomy, (v) => store.update({ realisticAnatomy: v }), s.fx !== 'gore', s.fx !== 'gore' ? 'needs Gore' : undefined),
      s.fx === 'gore'
        ? field(
            'Gore cleanup',
            h('div', { class: 'row' },
              h('input', { type: 'range', min: 0, max: GORE_FADE_MAX, step: 0.5, value: s.goreFadeSec, oninput: (e: Event) => {
                const v = Number((e.target as HTMLInputElement).value);
                fadeLabel.textContent = fadeText(v);
                store.update({ goreFadeSec: v });
              } }),
              fadeLabel,
            ),
            'Blood, debris and bloody pieces fade away after this long. 0 = they stay all game.',
          )
        : '',
      check('⚡ ADHD mode', s.adhd, (v) => store.update({ adhd: v }), false, 'pick the parts you want below'),
      h('div', { class: 'subopts' },
        ...ADHD_OPTIONS.map((o) => check(o.label, s.adhdFx[o.key], (v) => store.update({ adhdFx: { ...s.adhdFx, [o.key]: v } }), !s.adhd)),
      ),
      check('Show eval bar during play', s.showEvalBar, (v) => store.update({ showEvalBar: v })),
      check('Auto-flip board in local 2-player', s.autoFlip, (v) => store.update({ autoFlip: v })),
      check('High graphics quality (bloom, shadows)', s.quality === 'high', (v) => store.update({ quality: v ? 'high' : 'low' })),
      h('div', { class: 'grid2' },
        field('Sound effects', vol(s.sfxVolume, (v) => store.update({ sfxVolume: v }))),
        field('Music (Jingle Bells)', vol(s.musicVolume, (v) => store.update({ musicVolume: v }))),
      ),
      h('div', { class: 'actions' }, h('button', { onclick: () => close() }, 'Done')),
    );
  };
  render();
  const close = modal(body, { dismissable: true });
}
