export interface Settings {
  /** Master volume, 0..1. */
  readonly volume: number;
  /** Sound effects on. */
  readonly sfx: boolean;
  /** Background music on. */
  readonly music: boolean;
  /** Turns off hit-stop and camera shake. */
  readonly reduceMotion: boolean;
}

export const SETTINGS_KEY = 'wallrally.settings.v1';

export function defaultSettings(prefersReducedMotion: boolean): Settings {
  return { volume: 0.7, sfx: true, music: true, reduceMotion: prefersReducedMotion };
}

const flag = (v: unknown, fallback: boolean): boolean => (typeof v === 'boolean' ? v : fallback);

/**
 * Parses stored settings; any missing or invalid field falls back to `fallback`.
 * Settings saved before the sound and music switches existed carry `muted`, which turns both off.
 */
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
  const legacyOn = o.muted === true ? false : undefined;
  return {
    volume,
    sfx: flag(o.sfx, legacyOn ?? fallback.sfx),
    music: flag(o.music, legacyOn ?? fallback.music),
    reduceMotion: flag(o.reduceMotion, fallback.reduceMotion),
  };
}
