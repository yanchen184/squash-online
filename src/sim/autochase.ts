import { REACH } from './constants';
import { T_SPOT } from './court';
import { predictIntercept, viewFor } from './ai';
import { IN_BACK, IN_FORWARD, IN_LEFT, IN_RIGHT } from './input';
import type { MatchState, Side } from './types';

/** Auto-chase top speed as a fraction of the player's manual top speed. */
export const AUTO_SPEED_FACTOR = 0.6;
/** Ticks after a hit before auto-chase starts to run. */
export const AUTO_REACT_TICKS = 24;
/** Per-axis distance (m) inside which auto-chase presses no key on that axis. */
export const AUTO_DEAD = 0.2;
/** Seconds of current speed to coast before the target, so the run ends on it instead of overshooting. */
const AUTO_LOOKAHEAD = 0.13;
/** Distance (m) from the predicted contact point at which auto-chase stands: inside the normal reach. */
export const AUTO_STAND_OFF = REACH * 0.6;

export interface AutoSpot {
  readonly x: number;
  readonly z: number;
}

/**
 * Where auto-chase runs this tick: beside the predicted contact point of a ball coming to `side`,
 * or the T while the ball is going to the opponent. Null outside a rally.
 */
export function autoTarget(s: MatchState, side: Side): AutoSpot | null {
  if (s.phase !== 'rally') return null;
  const pl = s.players[side];
  const incoming = s.mode === 'practice' || s.ball.lastHitter !== side;
  if (!incoming) return T_SPOT;
  const view = viewFor(s, side);
  const slow = { ...view, me: { ...view.me, topSpeed: view.me.topSpeed * AUTO_SPEED_FACTOR } };
  const hit = predictIntercept(slow, pl);
  if (hit === null) return T_SPOT;
  const dx = pl.x - hit.ball.x;
  const dz = pl.z - hit.ball.z;
  const d = Math.hypot(dx, dz);
  if (d <= AUTO_STAND_OFF) return { x: pl.x, z: pl.z };
  return { x: hit.ball.x + (dx / d) * AUTO_STAND_OFF, z: hit.ball.z + (dz / d) * AUTO_STAND_OFF };
}

function axisBit(delta: number, v: number, plus: number, minus: number): number {
  if (Math.abs(delta) < AUTO_DEAD) return 0;
  if (v * delta > 0 && Math.abs(delta) <= Math.abs(v) * AUTO_LOOKAHEAD) return 0;
  return delta > 0 ? plus : minus;
}

/** Direction bits for one tick of auto-chase toward `target`. */
export function autoBits(pl: { x: number; z: number; vx: number; vz: number }, target: AutoSpot): number {
  return axisBit(target.x - pl.x, pl.vx, IN_RIGHT, IN_LEFT) | axisBit(target.z - pl.z, pl.vz, IN_BACK, IN_FORWARD);
}
