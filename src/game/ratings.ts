import { tr } from '../i18n';
import { SPREAD_CONTROL } from '../sim/accuracy';
import { STAMINA_MAX } from '../sim/constants';
import { STAMINA_STYLES } from '../sim/stamina';
import type { PlayStyle } from '../sim/types';
import { STYLE_SCALES } from './characters';

export const RATING_MIN = 1;
export const RATING_MAX = 10;
/** Score of a style whose multipliers are all 1 (the all-round baseline). */
const RATING_BASE = 6;

export type RatingKey = 'speed' | 'power' | 'accuracy' | 'stamina';

interface RatingDef {
  key: RatingKey;
  label: string;
  /** Multiplier against the all-round baseline; above 1 is better. */
  ratio: (style: PlayStyle) => number;
  /** Points per 1.0 of ratio above or below 1. */
  gain: number;
}

const RATINGS: readonly RatingDef[] = [
  { key: 'speed', label: tr('速度'), ratio: (s) => STAMINA_STYLES[s].speed, gain: 20 },
  { key: 'power', label: tr('力量'), ratio: (s) => STYLE_SCALES[s].power / STAMINA_STYLES[s].heavyHit, gain: 6 },
  { key: 'accuracy', label: tr('準度'), ratio: (s) => 1 / SPREAD_CONTROL[s], gain: 6 },
  {
    key: 'stamina',
    label: tr('體力'),
    ratio: (s) => (STAMINA_STYLES[s].max / STAMINA_MAX) * STAMINA_STYLES[s].regen / STAMINA_STYLES[s].runDrain,
    gain: 8,
  },
];

export interface Rating {
  key: RatingKey;
  label: string;
  /** Integer RATING_MIN..RATING_MAX. */
  score: number;
}

function toScore(ratio: number, gain: number): number {
  const raw = Math.round(RATING_BASE + gain * (ratio - 1));
  return Math.max(RATING_MIN, Math.min(RATING_MAX, raw));
}

/**
 * 1–10 attribute scores shown to players, derived from the sim tables:
 * speed ← step speed; power ← swing scale over heavy-hit stamina cost;
 * accuracy ← inverse landing-circle size; stamina ← max × regen ÷ run drain.
 */
export function ratingsOf(style: PlayStyle): Rating[] {
  return RATINGS.map((r) => ({ key: r.key, label: r.label, score: toScore(r.ratio(style), r.gain) }));
}
