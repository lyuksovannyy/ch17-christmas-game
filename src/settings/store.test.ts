import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, normalizeSettings, SettingsStore, type KeyValueStorage } from './store';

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
