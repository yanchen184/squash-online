import { COURT_L, COURT_W, PLAYER_RADIUS } from '../sim/constants';
import { IN_BACK, IN_FORWARD, IN_GLIDE, IN_LEFT, IN_RIGHT } from '../sim/input';

/** Distance (m) from the target at which a run to it ends. */
export const ARRIVE_RADIUS = 0.22;
/** Per-axis distance (m) inside which that axis needs no key. */
const AXIS_DEAD = 0.1;
/** Seconds of current speed to coast before the target: about the skid plus braking distance per m/s. */
const STOP_LOOKAHEAD = 0.13;

export interface Spot {
  readonly x: number;
  readonly z: number;
}

interface Mover extends Spot {
  readonly vx: number;
  readonly vz: number;
}

/** Keeps a target inside the area a player can stand on. */
export function clampSpot(s: Spot): Spot {
  return {
    x: Math.max(PLAYER_RADIUS, Math.min(COURT_W - PLAYER_RADIUS, s.x)),
    z: Math.max(0.6, Math.min(COURT_L - PLAYER_RADIUS, s.z)),
  };
}

function axisBit(delta: number, v: number, plus: number, minus: number): number {
  if (Math.abs(delta) < AXIS_DEAD) return 0;
  if (v * delta > 0 && Math.abs(delta) <= Math.abs(v) * STOP_LOOKAHEAD) return 0;
  return delta > 0 ? plus : minus;
}

/**
 * Direction bits for one tick of running to `target`, released early enough that the player stops on it.
 * IN_GLIDE rides along with any direction, so a new target mid-run curves the run instead of skidding.
 */
export function steerBits(pl: Mover, target: Spot): number {
  const dirs = axisBit(target.x - pl.x, pl.vx, IN_RIGHT, IN_LEFT) | axisBit(target.z - pl.z, pl.vz, IN_BACK, IN_FORWARD);
  return dirs === 0 ? 0 : dirs | IN_GLIDE;
}

/** True once the player stands on the target. */
export function arrived(pl: Mover, target: Spot): boolean {
  return Math.hypot(target.x - pl.x, target.z - pl.z) <= ARRIVE_RADIUS && Math.hypot(pl.vx, pl.vz) < 0.6;
}
