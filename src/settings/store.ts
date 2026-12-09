/** Settings SSOT. Cartoon and Gore are one enum, so they can never both be on. */

export type FxMode = 'none' | 'cartoon' | 'gore';
export type Quality = 'low' | 'high';

export interface Settings {
  fx: FxMode;
  /** only meaningful with fx === 'gore' */
  realisticAnatomy: boolean;
  adhd: boolean;
  sfxVolume: number;
  musicVolume: number;
  showEvalBar: boolean;
  autoFlip: boolean;
  quality: Quality;
}

export const DEFAULT_SETTINGS: Readonly<Settings> = Object.freeze({
  fx: 'cartoon',
  realisticAnatomy: false,
  adhd: false,
  sfxVolume: 0.7,
  musicVolume: 0.35,
  showEvalBar: false,
  autoFlip: true,
  quality: 'high',
});

const clamp01 = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : d);
const bool = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d);
const oneOf = <T extends string>(v: unknown, opts: readonly T[], d: T): T => (opts.includes(v as T) ? (v as T) : d);

/** Validate arbitrary input into a consistent Settings object. */
export function normalizeSettings(raw: unknown): Settings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const d = DEFAULT_SETTINGS;
  const fx = oneOf(r.fx, ['none', 'cartoon', 'gore'] as const, d.fx);
  return {
    fx,
    realisticAnatomy: fx === 'gore' && bool(r.realisticAnatomy, d.realisticAnatomy),
    adhd: bool(r.adhd, d.adhd),
    sfxVolume: clamp01(r.sfxVolume, d.sfxVolume),
    musicVolume: clamp01(r.musicVolume, d.musicVolume),
    showEvalBar: bool(r.showEvalBar, d.showEvalBar),
    autoFlip: bool(r.autoFlip, d.autoFlip),
    quality: oneOf(r.quality, ['low', 'high'] as const, d.quality),
  };
}

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const KEY = 'xmas-chess.settings.v1';

export class SettingsStore {
  private value: Settings;
  private subs = new Set<(s: Settings, prev: Settings) => void>();

  constructor(private readonly storage?: KeyValueStorage) {
    let parsed: unknown;
    try {
      const raw = storage?.getItem(KEY);
      parsed = raw ? JSON.parse(raw) : undefined;
    } catch {
      parsed = undefined;
    }
    this.value = normalizeSettings(parsed);
  }

  get(): Settings {
    return this.value;
  }

  update(patch: Partial<Settings>): Settings {
    const prev = this.value;
    // keeping anatomy when leaving gore would resurrect it on return; normalize clears it
    this.value = normalizeSettings({ ...prev, ...patch });
    try {
      this.storage?.setItem(KEY, JSON.stringify(this.value));
    } catch {
      // storage full / disabled: settings stay in memory
    }
    this.subs.forEach((fn) => fn(this.value, prev));
    return this.value;
  }

  subscribe(fn: (s: Settings, prev: Settings) => void): () => void {
    this.subs.add(fn);
    return () => this.subs.delete(fn);
  }
}
