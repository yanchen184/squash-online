import { CHARACTER_IDS, type CharacterId, DEFAULT_CHARACTER } from './characters';
import { isWeather, type WeatherChoice } from './weather';

export const COURT_CHOICES = ['club', 'glass'] as const;
export type CourtChoice = (typeof COURT_CHOICES)[number];
export const CHARACTER_CHOICES = CHARACTER_IDS;
export type CharacterChoice = CharacterId;
/** simple：點地板跑位、按住拉出去擊球；advanced：搖桿加 8 顆鍵 */
export const CONTROLS_CHOICES = ['simple', 'advanced'] as const;
export type ControlsChoice = (typeof CONTROLS_CHOICES)[number];

export interface Settings {
  /** Master volume, 0..1. */
  readonly volume: number;
  /** Sound effects on. */
  readonly sfx: boolean;
  /** Background music on. */
  readonly music: boolean;
  /** Turns off hit-stop and camera shake. */
  readonly reduceMotion: boolean;
  /** 自動鏡頭：依取景與擊球自動拉近拉遠 */
  readonly autoCamera: boolean;
  /** 球場主題 */
  readonly court: CourtChoice;
  /** 上次選的角色，選角畫面預設選它 */
  readonly character: CharacterChoice;
  /** 天氣；random 每場重抽 */
  readonly weather: WeatherChoice;
  /** 觸控操作方式 */
  readonly controls: ControlsChoice;
  /** 這顆來球沒操作時，角色自己慢慢跑去接 */
  readonly autoChase: boolean;
}

export const SETTINGS_KEY = 'wallrally.settings.v1';

/** coarsePointer：主要指標是手指（手機、平板），預設用簡單操作 */
export function defaultSettings(prefersReducedMotion: boolean, coarsePointer = false): Settings {
  return {
    volume: 0.7,
    sfx: true,
    music: true,
    reduceMotion: prefersReducedMotion,
    autoCamera: true,
    court: 'club',
    character: DEFAULT_CHARACTER,
    weather: 'random',
    controls: coarsePointer ? 'simple' : 'advanced',
    autoChase: true,
  };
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
    autoCamera: flag(o.autoCamera, fallback.autoCamera),
    court: oneOf(COURT_CHOICES, o.court) ?? fallback.court,
    character: oneOf(CHARACTER_CHOICES, o.character) ?? fallback.character,
    weather: o.weather === 'random' || isWeather(o.weather) ? o.weather : fallback.weather,
    controls: oneOf(CONTROLS_CHOICES, o.controls) ?? fallback.controls,
    autoChase: flag(o.autoChase, fallback.autoChase),
  };
}

/** value 在 choices 內就回傳它，否則 null */
export function oneOf<T extends string>(choices: readonly T[], value: unknown): T | null {
  return typeof value === 'string' && (choices as readonly string[]).includes(value) ? (value as T) : null;
}
