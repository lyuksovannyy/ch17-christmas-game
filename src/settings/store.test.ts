import { describe, expect, it } from 'vitest';
import { ADHD_OPTIONS, adhdOn, DEFAULT_SETTINGS, normalizeSettings, SettingsStore, type KeyValueStorage } from './store';

const mem = (init?: string): KeyValueStorage & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  if (init !== undefined) data.set('xmas-chess.settings.v1', init);
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
};

describe('normalizeSettings', () => {
  it('defaults for garbage', () => {
    expect(normalizeSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(normalizeSettings('x')).toEqual(DEFAULT_SETTINGS);
    expect(normalizeSettings({ fx: 'both', sfxVolume: 'loud', quality: 9 })).toEqual(DEFAULT_SETTINGS);
  });
  it('anatomy requires gore', () => {
    expect(normalizeSettings({ fx: 'cartoon', realisticAnatomy: true }).realisticAnatomy).toBe(false);
    expect(normalizeSettings({ fx: 'gore', realisticAnatomy: true }).realisticAnatomy).toBe(true);
  });
  it('gore fade seconds: default 1, clamped 0..30, half-second steps, garbage falls back', () => {
    expect(normalizeSettings({}).goreFadeSec).toBe(1);
    expect(normalizeSettings({ goreFadeSec: 0 }).goreFadeSec).toBe(0);
    expect(normalizeSettings({ goreFadeSec: 99 }).goreFadeSec).toBe(30);
    expect(normalizeSettings({ goreFadeSec: -3 }).goreFadeSec).toBe(0);
    expect(normalizeSettings({ goreFadeSec: 2.3 }).goreFadeSec).toBe(2.5);
    expect(normalizeSettings({ goreFadeSec: 'x' }).goreFadeSec).toBe(1);
    expect(normalizeSettings({ goreFadeSec: Number.NaN }).goreFadeSec).toBe(1);
  });
  it('clamps volumes', () => {
    const s = normalizeSettings({ sfxVolume: 4, musicVolume: -1 });
    expect([s.sfxVolume, s.musicVolume]).toEqual([1, 0]);
    expect(normalizeSettings({ sfxVolume: Number.NaN }).sfxVolume).toBe(DEFAULT_SETTINGS.sfxVolume);
  });
});

describe('SettingsStore', () => {
  it('cartoon and gore are mutually exclusive', () => {
    const s = new SettingsStore(mem());
    s.update({ fx: 'gore', realisticAnatomy: true });
    expect(s.get().fx).toBe('gore');
    s.update({ fx: 'cartoon' });
    expect(s.get()).toMatchObject({ fx: 'cartoon', realisticAnatomy: false });
  });
  it('persists and restores', () => {
    const st = mem();
    new SettingsStore(st).update({ adhd: true, fx: 'none' });
    expect(new SettingsStore(st).get()).toMatchObject({ adhd: true, fx: 'none' });
  });
  it('survives corrupt storage and throwing storage', () => {
    expect(new SettingsStore(mem('{nope')).get()).toEqual(DEFAULT_SETTINGS);
    const bad: KeyValueStorage = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('quota');
      },
    };
    const s = new SettingsStore(bad);
    expect(s.update({ adhd: true }).adhd).toBe(true);
  });
  it('notifies subscribers with prev value', () => {
    const s = new SettingsStore();
    const seen: string[] = [];
    const off = s.subscribe((n, p) => seen.push(`${p.fx}->${n.fx}`));
    s.update({ fx: 'gore' });
    off();
    s.update({ fx: 'none' });
    expect(seen).toEqual(['cartoon->gore']);
  });
});

describe('ADHD options', () => {
  it('all sub-options default on, master off', () => {
    const s = normalizeSettings(undefined);
    expect(s.adhd).toBe(false);
    expect(ADHD_OPTIONS.every((o) => s.adhdFx[o.key])).toBe(true);
    expect(adhdOn(s, 'rotation')).toBe(false);
  });
  it('one option can be disabled while the rest stay on', () => {
    const st = new SettingsStore();
    st.update({ adhd: true });
    st.update({ adhdFx: { ...st.get().adhdFx, rotation: false } });
    expect(adhdOn(st.get(), 'rotation')).toBe(false);
    expect(adhdOn(st.get(), 'shake')).toBe(true);
    expect(adhdOn(st.get(), 'popups')).toBe(true);
  });
  it('master switch gates every option', () => {
    const s = normalizeSettings({ adhd: false, adhdFx: { shake: true } });
    expect(ADHD_OPTIONS.some((o) => adhdOn(s, o.key))).toBe(false);
  });
  it('fills missing / invalid option values from defaults (old saved settings)', () => {
    const s = normalizeSettings({ adhd: true, adhdFx: { rotation: false, shake: 'no', bogus: false } });
    expect(s.adhdFx.rotation).toBe(false);
    expect(s.adhdFx.shake).toBe(true);
    expect('bogus' in s.adhdFx).toBe(false);
    expect(normalizeSettings({ adhd: true, adhdFx: null }).adhdFx).toEqual(DEFAULT_SETTINGS.adhdFx);
  });
  it('persists sub-options', () => {
    const st = mem();
    const a = new SettingsStore(st);
    a.update({ adhd: true, adhdFx: { ...a.get().adhdFx, rotation: false, zoom: false } });
    expect(new SettingsStore(st).get().adhdFx).toMatchObject({ rotation: false, zoom: false, shake: true });
  });
});

describe('view mode', () => {
  it('defaults to 3d, accepts 2d, rejects junk', () => {
    expect(normalizeSettings({}).view).toBe('3d');
    expect(normalizeSettings({ view: '2d' }).view).toBe('2d');
    expect(normalizeSettings({ view: 'vr' }).view).toBe('3d');
  });
  it('switching view keeps every other setting', () => {
    const st = new SettingsStore();
    st.update({ fx: 'gore', adhd: true });
    st.update({ view: '2d' });
    expect(st.get()).toMatchObject({ view: '2d', fx: 'gore', adhd: true });
  });
});
