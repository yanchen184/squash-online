import {
  LATERAL_SPEED_FACTOR, PLAYER_SPEED, STAMINA_ACCEL_AT_ZERO, STAMINA_HIT_HEAVY, STAMINA_HIT_LIGHT, STAMINA_HIT_MEDIUM,
  STAMINA_LOW, STAMINA_MAX, STAMINA_RALLY_REGEN, STAMINA_REST_REGEN,
  STAMINA_REST_RECOVER, STAMINA_REST_SPEED, STAMINA_RUN_DRAIN,
  STAMINA_SPEED_AT_ZERO, STAMINA_T_BONUS, STAMINA_T_RADIUS, STAMINA_TIRED, STAMINA_WINDOW_AT_ZERO,
} from './constants';
import { T_SPOT } from './court';
import type { PlayStyle, ShotType, Variant } from './types';

/** Per-style stamina and footwork factors; 1 = all-round. */
export interface StaminaStyle {
  /** Stamina ceiling. */
  max: number;
  /** Top speed multiplier. */
  speed: number;
  /** Running drain multiplier. */
  runDrain: number;
  /** Rest regeneration multiplier (rally and between rallies). */
  regen: number;
  /** Heavy shot (kill, overhead, smash) cost multiplier. */
  heavyHit: number;
  /** Light shot (drop, lob, boasts) cost multiplier. */
  lightHit: number;
}

export const STAMINA_STYLES: Record<PlayStyle, StaminaStyle> = {
  allround: { max: STAMINA_MAX, speed: 1, runDrain: 1, regen: 1, heavyHit: 1, lightHit: 1 },
  power: { max: 115, speed: 0.9, runDrain: 1, regen: 1, heavyHit: 0.85, lightHit: 1 },
  speed: { max: STAMINA_MAX, speed: 1.1, runDrain: 1.12, regen: 1, heavyHit: 1, lightHit: 1 },
  control: { max: STAMINA_MAX, speed: 1, runDrain: 1, regen: 1.12, heavyHit: 1, lightHit: 0.88 },
};

export function staminaMaxOf(style: PlayStyle): number {
  return STAMINA_STYLES[style].max;
}

/** Linear factor: 1 at or above STAMINA_LOW, `atZero` when empty. */
function legs(stamina: number, atZero: number): number {
  if (stamina >= STAMINA_LOW) return 1;
  return atZero + (1 - atZero) * Math.max(0, stamina) / STAMINA_LOW;
}

/** Top speed multiplier from leg strength: 1 at or above STAMINA_LOW, STAMINA_SPEED_AT_ZERO when empty. */
export function staminaSpeed(stamina: number): number {
  return legs(stamina, STAMINA_SPEED_AT_ZERO);
}

/** Acceleration and braking multiplier from leg strength. */
export function staminaAccel(stamina: number): number {
  return legs(stamina, STAMINA_ACCEL_AT_ZERO);
}

/** Perfect timing zone multiplier from leg strength. */
export function staminaWindow(stamina: number): number {
  return legs(stamina, STAMINA_WINDOW_AT_ZERO);
}

/** Forward / back top speed (m/s) for a style at this stamina. */
export function topSpeed(style: PlayStyle, stamina: number): number {
  return PLAYER_SPEED * STAMINA_STYLES[style].speed * staminaSpeed(stamina);
}

/**
 * Stamina change for one rally tick: running drains with (speed / fresh lateral top speed), standing regains,
 * faster on the T.
 */
export function rallyStaminaDelta(style: PlayStyle, speed: number, x: number, z: number): number {
  const st = STAMINA_STYLES[style];
  if (speed < STAMINA_REST_SPEED) {
    const onT = Math.hypot(x - T_SPOT.x, z - T_SPOT.z) <= STAMINA_T_RADIUS;
    return STAMINA_RALLY_REGEN * st.regen * (onT ? STAMINA_T_BONUS : 1);
  }
  const ref = PLAYER_SPEED * LATERAL_SPEED_FACTOR * st.speed;
  const f = Math.min(1.5, speed / ref);
  return -STAMINA_RUN_DRAIN * st.runDrain * f;
}

export type StaminaLevel = 'ok' | 'low' | 'tired';

/** HUD and animation band: ok from STAMINA_LOW up, low below it, tired below STAMINA_TIRED. */
export function staminaLevel(stamina: number): StaminaLevel {
  if (stamina < STAMINA_TIRED) return 'tired';
  return stamina < STAMINA_LOW ? 'low' : 'ok';
}

/** Stamina regained per tick between rallies: a floor plus a share of what is missing. */
export function restStaminaGain(style: PlayStyle, stamina: number): number {
  const missing = Math.max(0, staminaMaxOf(style) - stamina);
  return (STAMINA_REST_REGEN + STAMINA_REST_RECOVER * missing) * STAMINA_STYLES[style].regen;
}

export type HitWeight = 'heavy' | 'medium' | 'light';

/** How heavy a shot is for the legs and arm. */
export function hitWeight(type: ShotType, overhead: boolean, variant: Variant | null): HitWeight {
  if (type === 'kill' || overhead || variant === 'smash') return 'heavy';
  if (type === 'drop' || type === 'lob' || type === 'boast' || type === 'rboast' || type === 'bwboast' || type === 'serve') return 'light';
  return 'medium';
}

/**
 * Stamina cost of one shot. `power` scales the cost for inputs that set the hitting strength
 * (1 = a normal key press).
 */
export function shotStaminaCost(style: PlayStyle, weight: HitWeight, power = 1): number {
  const st = STAMINA_STYLES[style];
  const base = weight === 'heavy' ? STAMINA_HIT_HEAVY * st.heavyHit
    : weight === 'light' ? STAMINA_HIT_LIGHT * st.lightHit
      : STAMINA_HIT_MEDIUM;
  return base * Math.max(0, power);
}
