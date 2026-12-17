import { BACK_OUT, BALL_RADIUS, BOX, CENTER_X, COURT_L, COURT_W, FRONT_OUT, SERVICE_LINE, SHORT_LINE, TIN } from './constants';
import type { BoxSide, Side } from './types';

/** Height of the side-wall out line at distance z from the front wall. */
export function sideOutHeight(z: number): number {
  const t = Math.min(1, Math.max(0, z / COURT_L));
  return FRONT_OUT + (BACK_OUT - FRONT_OUT) * t;
}

export type Wall = 'front' | 'left' | 'right' | 'back';
export type LineCall = 'tin' | 'out' | null;

/** Lowest point of the out line on `wall`; `z` is only used on the side walls. */
export function outHeight(wall: Wall, z = 0): number {
  if (wall === 'front') return FRONT_OUT;
  if (wall === 'back') return BACK_OUT;
  return sideOutHeight(z);
}

/** Rounding allowance so a ball placed exactly on a line edge counts as touching it. */
const TOUCH_EPS = 1e-9;

/** Vertical distance from the ball centre to the side out line when the ball just touches it. */
const SIDE_REACH = BALL_RADIUS * Math.hypot(1, (FRONT_OUT - BACK_OUT) / COURT_L);

/**
 * Line call for a ball whose centre touches `wall` at height `y` (and distance `z` from the front wall).
 * Touching a line counts: out when the top of the ball reaches the out line, tin when its bottom reaches the top of the tin.
 */
export function wallCall(wall: Wall, y: number, z = 0): LineCall {
  if (wall === 'front' && y - BALL_RADIUS <= TIN + TOUCH_EPS) return 'tin';
  const reach = wall === 'left' || wall === 'right' ? SIDE_REACH : BALL_RADIUS;
  return y + reach >= outHeight(wall, z) - TOUCH_EPS ? 'out' : null;
}

/** A serve must hit the front wall clear above the service line; touching the line is a fault. */
export function aboveServiceLine(y: number): boolean {
  return y - BALL_RADIUS > SERVICE_LINE + TOUCH_EPS;
}

/** Centre of a service box. */
export function boxCenter(box: BoxSide): { x: number; z: number } {
  return { x: box === 'R' ? COURT_W - BOX / 2 : BOX / 2, z: SHORT_LINE + BOX / 2 };
}

/** A serve from `box` must first bounce in the back quarter on the opposite side. */
export function inServeQuarter(box: BoxSide, x: number, z: number): boolean {
  if (z < SHORT_LINE || z > COURT_L) return false;
  return box === 'R' ? x <= CENTER_X : x >= CENTER_X;
}

/** Where the receiver waits: deep in the quarter the serve is aimed at. */
export function receiverSpot(box: BoxSide): { x: number; z: number } {
  return { x: box === 'R' ? 1.5 : COURT_W - 1.5, z: SHORT_LINE + 2.3 };
}

/** The T: where the short line meets the half-court line. */
export const T_SPOT = { x: CENTER_X, z: SHORT_LINE + 0.4 };

export function other(side: Side): Side {
  return side === 0 ? 1 : 0;
}
