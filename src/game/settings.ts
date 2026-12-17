export interface Settings {
  /** Master volume, 0..1. */
  readonly volume: number;
  readonly muted: boolean;
  /** Turns off hit-stop and camera shake. */
  readonly reduceMotion: boolean;
}

export const SETTINGS_KEY = 'wallrally.settings.v1';

export function defaultSettings(prefersReducedMotion: boolean): Settings {
  return { volume: 0.7, muted: false, reduceMotion: prefersReducedMotion };
}

/** Parses stored settings; any missing or invalid field falls back to `fallback`. */
export function parseSettings(raw: string | null, fallback: Settings): Settings {
  if (!raw) return fallback;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return fallback;
  }
  if (typeof data !== 'object' || data === null) return fallback;
  const o = data as Record<string, unknown>;
  const volume = typeof o.volume === 'number' && Number.isFinite(o.volume) ? Math.max(0, Math.min(1, o.volume)) : fallback.volume;
  return {
    volume,
    muted: typeof o.muted === 'boolean' ? o.muted : fallback.muted,
    reduceMotion: typeof o.reduceMotion === 'boolean' ? o.reduceMotion : fallback.reduceMotion,
  };
}
