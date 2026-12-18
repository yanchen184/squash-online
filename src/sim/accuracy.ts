import { PLAYER_SPEED, REACH } from './constants';
import { IN_WOBBLE_SHIFT } from './input';
import { STAMINA_STYLES } from './stamina';
import type { PlayStyle, Reach } from './types';

/** Landing-circle radius multiplier per style; lower is more accurate. */
export const SPREAD_CONTROL: Record<PlayStyle, number> = { allround: 1, power: 1.15, speed: 1.05, control: 0.7 };
/** Radius (m) of a clean contact by an all-round player at full stamina. */
export const SPREAD_BASE = 0.07;
export const SPREAD_MIN = 0.06;
export const SPREAD_MAX = 1.3;
/** Contact distance as a fraction of REACH that counts as clean. */
const SWEET_DISTANCE = 0.65;
/** Extra radius from a tired player: this much at zero stamina. */
const TIRED_SPREAD = 0.7;
/** Radius multiplier at a full sprint is 1 + RUN_SPREAD; standing still adds nothing. */
export const RUN_SPREAD = 1.3;

export interface SpreadInput {
  style: PlayStyle;
  stamina: number;
  /** Swing timing, -1 (early) .. 1 (late). */
  offset: number;
  /** Horizontal distance from the player to the ball at contact (m), before any lunge step. */
  distance: number;
  reach: Reach;
  /** Swipe wobble level 0..3 from the input bits. */
  wobble: number;
  /** Player speed at contact (m/s). */
  speed: number;
}

/** Wobble level 0..3 carried in the input bits. */
export function wobbleOf(bits: number): number {
  return (bits >> IN_WOBBLE_SHIFT) & 3;
}

/** Control rating 0..1 shown to players: 1 for the most accurate style. */
export function controlRating(style: PlayStyle): number {
  const best = Math.min(...Object.values(SPREAD_CONTROL));
  const worst = Math.max(...Object.values(SPREAD_CONTROL));
  return (worst - SPREAD_CONTROL[style]) / (worst - best);
}

/** Speed as a share (0..1) of the style's fresh forward top speed. */
export function runShare(style: PlayStyle, speed: number): number {
  return Math.max(0, Math.min(1, speed / (PLAYER_SPEED * STAMINA_STYLES[style].speed)));
}

/** Radius (m) of the circle the first bounce lands in. */
export function spreadRadius(i: SpreadInput): number {
  const timing = Math.min(1, Math.abs(i.offset)) ** 2 * 6;
  const distance = Math.abs(i.distance / REACH - SWEET_DISTANCE) * 1.2;
  const stretch = i.reach === 'dive' ? 1.2 : i.reach === 'lunge' ? 0.5 : 0;
  const wobble = Math.max(0, Math.min(3, i.wobble)) * 1.2;
  const max = STAMINA_STYLES[i.style].max;
  const fatigue = 1 + TIRED_SPREAD * (1 - Math.max(0, Math.min(max, i.stamina)) / max);
  const run = 1 + RUN_SPREAD * runShare(i.style, i.speed);
  const r = SPREAD_BASE * (1 + timing + distance + stretch + wobble) * SPREAD_CONTROL[i.style] * fatigue * run;
  return Math.max(SPREAD_MIN, Math.min(SPREAD_MAX, r));
}

/** Uniform point in a disk of `radius` from two uniform [0,1) draws. */
export function scatterIn(radius: number, u1: number, u2: number): { dx: number; dz: number } {
  const r = radius * Math.sqrt(u1);
  const a = u2 * Math.PI * 2;
  return { dx: r * Math.cos(a), dz: r * Math.sin(a) };
}
