/** Settings SSOT. Cartoon and Gore are one enum, so they can never both be on. */

export type FxMode = 'none' | 'cartoon' | 'gore';
export type Quality = 'low' | 'high';
export type ViewMode = '3d' | '2d';

/** Individually toggleable parts of ADHD mode (all apply only while `adhd` is on). */
export const ADHD_OPTIONS = [
  { key: 'popups', label: 'Hype popups (DOUBLE KILL!, FORK!…)' },
  { key: 'combo', label: 'Combo counter' },
  { key: 'shake', label: 'Screen shake' },
  { key: 'zoom', label: 'Camera zoom punch' },
  { key: 'rotation', label: 'Camera rotation (sway)' },
  { key: 'confetti', label: 'Confetti bursts' },
  { key: 'sounds', label: 'Hype sounds' },
  { key: 'glow', label: 'Pulsing turn glow' },
  { key: 'fastPacing', label: 'Faster animations' },
] as const;

export type AdhdOption = (typeof ADHD_OPTIONS)[number]['key'];
export type AdhdFx = Record<AdhdOption, boolean>;

export interface Settings {
  fx: FxMode;
  /** only meaningful with fx === 'gore' */
  realisticAnatomy: boolean;
  /** gore leftovers stay this many seconds, then fade out; 0 = keep forever */
  goreFadeSec: number;
  adhd: boolean;
  adhdFx: AdhdFx;
  sfxVolume: number;
  musicVolume: number;
  showEvalBar: boolean;
  autoFlip: boolean;
  quality: Quality;
  /** 3D scene or top-down 2D board (same effects, flat tokens) */
  view: ViewMode;
}

export const DEFAULT_SETTINGS: Readonly<Settings> = Object.freeze({
  fx: 'cartoon',
  realisticAnatomy: false,
  goreFadeSec: 1,
  adhd: false,
  adhdFx: Object.freeze(Object.fromEntries(ADHD_OPTIONS.map((o) => [o.key, true])) as AdhdFx),
  sfxVolume: 0.7,
  musicVolume: 0.35,
  showEvalBar: false,
  autoFlip: true,
  quality: 'high',
  view: '3d',
});

export const GORE_FADE_MAX = 30;
const clamp01 = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : d);
const bool = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d);
const oneOf = <T extends string>(v: unknown, opts: readonly T[], d: T): T => (opts.includes(v as T) ? (v as T) : d);

function normalizeAdhdFx(raw: unknown): AdhdFx {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return Object.fromEntries(ADHD_OPTIONS.map((o) => [o.key, bool(r[o.key], DEFAULT_SETTINGS.adhdFx[o.key])])) as AdhdFx;
}

/** True when ADHD mode is on and this part of it is enabled. */
export const adhdOn = (s: Settings, key: AdhdOption): boolean => s.adhd && s.adhdFx[key];

/** Validate arbitrary input into a consistent Settings object. */
export function normalizeSettings(raw: unknown): Settings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const d = DEFAULT_SETTINGS;
  const fx = oneOf(r.fx, ['none', 'cartoon', 'gore'] as const, d.fx);
  return {
    fx,
    realisticAnatomy: fx === 'gore' && bool(r.realisticAnatomy, d.realisticAnatomy),
    goreFadeSec: typeof r.goreFadeSec === 'number' && Number.isFinite(r.goreFadeSec) ? Math.min(GORE_FADE_MAX, Math.max(0, Math.round(r.goreFadeSec * 2) / 2)) : d.goreFadeSec,
    adhd: bool(r.adhd, d.adhd),
    adhdFx: normalizeAdhdFx(r.adhdFx),
    sfxVolume: clamp01(r.sfxVolume, d.sfxVolume),
    musicVolume: clamp01(r.musicVolume, d.musicVolume),
    showEvalBar: bool(r.showEvalBar, d.showEvalBar),
    autoFlip: bool(r.autoFlip, d.autoFlip),
    quality: oneOf(r.quality, ['low', 'high'] as const, d.quality),
    view: oneOf(r.view, ['3d', '2d'] as const, d.view),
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
