import {
  COURT_L, COURT_W, DIVE_MAX_Y, DIVE_REACH, DIVE_RECOVER_TICKS, DIVE_STEP, DT, LUNGE_MAX_Y, LUNGE_REACH,
  LUNGE_RECOVER_SPEED, LUNGE_RECOVER_TICKS, LUNGE_STEP, PLAYER_ACCEL, PLAYER_BRAKE, PLAYER_RADIUS, PLAYER_SPEED,
  REACH, REACH_MAX_Y, REACH_MIN_Y, SKID_BRAKE, SKID_SPEED, SKID_TICKS, SWING_COOLDOWN, SWING_MOVE_FACTOR,
  SWING_TICKS, TURN_RATE,
} from './constants';
import { IN_BACK, IN_FORWARD, IN_LEFT, IN_RIGHT, IN_SWING } from './input';
import type { Player, Reach, Vec3 } from './types';

export function idlePlayer(x: number, z: number, active: boolean): Player {
  return {
    x, z, vx: 0, vz: 0, swingT: -1, cooldown: 0, swingHit: false, prevBits: 0, active,
    facing: 0, skid: 0, reach: 'normal', recover: 0, fore: true, serving: false, anim: 'idle', animT: 0,
  };
}

export function speedOf(pl: Player): number {
  return Math.sqrt(pl.vx * pl.vx + pl.vz * pl.vz);
}

/** Facing angle that looks along (dx, dz); 0 looks at the front wall (-z), positive turns toward +x. */
function angleOf(dx: number, dz: number): number {
  return Math.atan2(dx, -dz);
}

function turnToward(from: number, to: number): number {
  let d = to - from;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  const out = from + Math.max(-TURN_RATE, Math.min(TURN_RATE, d));
  return Math.atan2(Math.sin(out), Math.cos(out));
}

/** True when the ball is on the racket (right-hand) side of the body. */
export function ballOnForehand(pl: Player, ball: Vec3): boolean {
  const rx = Math.cos(pl.facing);
  const rz = Math.sin(pl.facing);
  return (ball.x - pl.x) * rx + (ball.z - pl.z) * rz >= 0;
}

function steer(pl: Player, bits: number, locked: boolean): void {
  if (pl.reach === 'dive' && pl.recover > 0) {
    pl.vx = 0;
    pl.vz = 0;
    pl.skid = 0;
    return;
  }
  if (pl.skid > 0) {
    pl.skid -= 1;
    pl.vx *= 1 - SKID_BRAKE;
    pl.vz *= 1 - SKID_BRAKE;
    return;
  }
  const dx = locked ? 0 : ((bits & IN_RIGHT) ? 1 : 0) - ((bits & IN_LEFT) ? 1 : 0);
  const dz = locked ? 0 : ((bits & IN_BACK) ? 1 : 0) - ((bits & IN_FORWARD) ? 1 : 0);
  const diag = dx !== 0 && dz !== 0 ? Math.SQRT1_2 : 1;
  const slow = (pl.swingT >= 0 ? SWING_MOVE_FACTOR : 1) * (pl.recover > 0 ? LUNGE_RECOVER_SPEED : 1);
  const tx = dx * PLAYER_SPEED * slow * diag;
  const tz = dz * PLAYER_SPEED * slow * diag;
  const braking = (dx === 0 && dz === 0) || tx * pl.vx + tz * pl.vz < 0;
  if (braking && speedOf(pl) > SKID_SPEED) {
    pl.skid = SKID_TICKS - 1;
    pl.vx *= 1 - SKID_BRAKE;
    pl.vz *= 1 - SKID_BRAKE;
    return;
  }
  const k = braking ? PLAYER_BRAKE : PLAYER_ACCEL;
  pl.vx += (tx - pl.vx) * k;
  pl.vz += (tz - pl.vz) * k;
}

function advanceSwing(pl: Player, bits: number, ball: Vec3): void {
  const rising = (bits & IN_SWING) !== 0 && (pl.prevBits & IN_SWING) === 0;
  const grounded = pl.reach === 'dive' && pl.recover > 0;
  if (pl.swingT >= 0) {
    pl.swingT += 1;
    if (pl.swingT > SWING_TICKS) {
      pl.swingT = -1;
      pl.serving = false;
      pl.cooldown = SWING_COOLDOWN;
    }
  } else if (pl.cooldown > 0) {
    pl.cooldown -= 1;
  } else if (rising && !grounded) {
    pl.swingT = 0;
    pl.swingHit = false;
    pl.serving = false;
    pl.fore = ballOnForehand(pl, ball);
  }
}

/** One tick of footwork, facing and swing timing for one player. Mutates `pl`. */
export function movePlayer(pl: Player, bits: number, locked: boolean, ball: Vec3): void {
  steer(pl, bits, locked);
  if (pl.recover > 0) pl.recover -= 1;
  pl.x = Math.max(PLAYER_RADIUS, Math.min(COURT_W - PLAYER_RADIUS, pl.x + pl.vx * DT));
  pl.z = Math.max(0.6, Math.min(COURT_L - PLAYER_RADIUS, pl.z + pl.vz * DT));
  const moving = speedOf(pl) > 0.15 && pl.swingT < 0;
  const target = moving ? angleOf(pl.vx, pl.vz) : angleOf(ball.x - pl.x, ball.z - pl.z);
  pl.facing = turnToward(pl.facing, target);
  advanceSwing(pl, bits, ball);
  pl.prevBits = bits;
}

/** Pushes overlapping players apart, half the overlap each. Mutates both. */
export function separatePlayers(a: Player, b: Player): void {
  if (!a.active || !b.active) return;
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const d = Math.sqrt(dx * dx + dz * dz);
  const min = PLAYER_RADIUS * 2;
  if (d >= min) return;
  const nx = d > 1e-6 ? dx / d : 1;
  const nz = d > 1e-6 ? dz / d : 0;
  const push = (min - d) / 2;
  a.x -= nx * push;
  a.z -= nz * push;
  b.x += nx * push;
  b.z += nz * push;
}

/** How a swing can reach the ball, or null when it is out of every reach zone. */
export function reachFor(pl: Player, ball: Vec3): Reach | null {
  const dx = ball.x - pl.x;
  const dz = ball.z - pl.z;
  const d = Math.sqrt(dx * dx + dz * dz);
  if (ball.y < REACH_MIN_Y) return null;
  if (d <= REACH && ball.y <= REACH_MAX_Y) return 'normal';
  if (d <= LUNGE_REACH && ball.y <= LUNGE_MAX_Y) return 'lunge';
  if (d <= DIVE_REACH && ball.y <= DIVE_MAX_Y) return 'dive';
  return null;
}

/** Steps the player toward the ball for a lunge or dive and starts the recovery. Mutates `pl`. */
export function commitReach(pl: Player, ball: Vec3, reach: Reach): void {
  pl.reach = reach;
  if (reach === 'normal') return;
  const dx = ball.x - pl.x;
  const dz = ball.z - pl.z;
  const d = Math.sqrt(dx * dx + dz * dz) || 1;
  const step = reach === 'dive' ? DIVE_STEP : LUNGE_STEP;
  pl.x = Math.max(PLAYER_RADIUS, Math.min(COURT_W - PLAYER_RADIUS, pl.x + (dx / d) * step));
  pl.z = Math.max(0.6, Math.min(COURT_L - PLAYER_RADIUS, pl.z + (dz / d) * step));
  pl.vx = 0;
  pl.vz = 0;
  pl.skid = 0;
  pl.recover = reach === 'dive' ? DIVE_RECOVER_TICKS : LUNGE_RECOVER_TICKS;
}
