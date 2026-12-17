import { integrateBall } from '../sim/physics';
import type { Ball } from '../sim/types';

export type Timing = 'early' | 'perfect' | 'late';

/** |offset| at or below this counts as perfect timing. */
export const PERFECT_WINDOW = 0.25;

export const TIMING_TEXT: Record<Timing, string> = { early: '太早', perfect: '完美！', late: '太晚' };

/** Timing of a hit from the sim's swing offset (-1 earliest .. 1 latest, 0 = sweet spot). */
export function timingOf(offset: number): Timing {
  if (Math.abs(offset) <= PERFECT_WINDOW) return 'perfect';
  return offset < 0 ? 'early' : 'late';
}

/** Where the ball next touches the floor, projected with the shared physics; null if not within `maxTicks`. */
export function predictLanding(ball: Ball, maxTicks = 300): { x: number; z: number } | null {
  const body = { p: { ...ball.p }, v: { ...ball.v }, spin: { ...ball.spin }, heat: ball.heat };
  for (let k = 0; k < maxTicks; k++) {
    for (const c of integrateBall(body)) if (c.kind === 'floor') return { x: c.x, z: c.z };
  }
  return null;
}

/** Hit-stop length for a local hit, in wall-clock milliseconds. */
export const HIT_STOP_MS = 70;
