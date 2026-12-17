import { BACK_OUT, BOX, CENTER_X, COURT_L, COURT_W, FRONT_OUT, SHORT_LINE } from './constants';
import type { BoxSide, Side } from './types';

/** Height of the side-wall out line at distance z from the front wall. */
export function sideOutHeight(z: number): number {
  const t = Math.min(1, Math.max(0, z / COURT_L));
  return FRONT_OUT + (BACK_OUT - FRONT_OUT) * t;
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
