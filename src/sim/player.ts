import {
  CLEAR_MOVE_SPEED, CLEAR_TICKS, COLLIDE_BRUSH_FACTOR, COLLIDE_HARD_FACTOR, COLLIDE_HARD_SPEED, DIVE_ARM_TICKS,
  LATERAL_SPEED_FACTOR, LUNGE_ARM_TICKS, SETTLE_FULL, SETTLE_MIN, SETTLE_SPEED, SPLIT_MAX_BOOST, SPLIT_TICKS,
  STAMINA_CLEAR_COST, STAMINA_COLLIDE_COST, STAMINA_DIVE_COST, STAMINA_LOW, STAMINA_LUNGE_COST, STAMINA_MAX,
  STAMINA_RALLY_REGEN, STAMINA_RUN_DRAIN, STAMINA_SPEED_AT_ZERO, STAMINA_SPRINT,
  COURT_L, COURT_W, DIVE_MAX_Y, DIVE_REACH, DIVE_RECOVER_TICKS, DIVE_STEP, DT, LUNGE_MAX_Y, LUNGE_REACH,
  LUNGE_RECOVER_SPEED, LUNGE_RECOVER_TICKS, LUNGE_STEP, PLAYER_ACCEL, PLAYER_BRAKE, PLAYER_RADIUS, PLAYER_SPEED,
  REACH, REACH_MAX_Y, REACH_MIN_Y, SKID_BRAKE, SKID_SPEED, SKID_TICKS, SWING_COOLDOWN, SWING_MOVE_FACTOR,
  SWING_TICKS, TURN_RATE,
} from './constants';
import { IN_BACK, IN_DIVE, IN_FORWARD, IN_LEFT, IN_LUNGE, IN_RIGHT, IN_VARIANT, pressed, pressedShotKey } from './input';
import type { Player, Reach, Vec3 } from './types';

export function idlePlayer(x: number, z: number, active: boolean): Player {
  return {
    x, z, vx: 0, vz: 0, swingT: -1, cooldown: 0, swingHit: false, prevBits: 0, active,
    facing: 0, skid: 0, reach: 'normal', recover: 0, fore: true, serving: false, anim: 'idle', animT: 0,
    key: 'drive', variantHeld: false, stamina: STAMINA_MAX, momentum: 0, lungeArm: 0, diveArm: 0, clearT: 0,
    settle: 0, split: 0, splitBoost: 1,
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

/** Speed multiplier from leg strength: 1 at or above STAMINA_LOW, down to STAMINA_SPEED_AT_ZERO when empty. */
export function staminaSpeed(stamina: number): number {
  if (stamina >= STAMINA_LOW) return 1;
  return STAMINA_SPEED_AT_ZERO + (1 - STAMINA_SPEED_AT_ZERO) * Math.max(0, stamina) / STAMINA_LOW;
}

/** What a player knows about the court this tick besides its own input. */
export interface MoveContext {
  /** True while it is this player's turn to hit (or no rally is running). */
  myTurn: boolean;
  /** Opponent position, null when there is no active opponent. */
  opp: { x: number; z: number } | null;
  /** A rally is in play (stamina drains and regenerates only then). */
  rally: boolean;
}

const NO_CONTEXT: MoveContext = { myTurn: true, opp: null, rally: false };

function steerClear(pl: Player, ctx: MoveContext): void {
  const from = ctx.opp ?? { x: pl.x, z: pl.z + 1 };
  let dx = pl.x - from.x;
  let dz = pl.z - from.z;
  const d = Math.hypot(dx, dz);
  if (d < 1e-6) {
    dx = 0;
    dz = 1;
  } else {
    dx /= d;
    dz /= d;
  }
  pl.vx += (dx * CLEAR_MOVE_SPEED - pl.vx) * 0.45;
  pl.vz += (dz * CLEAR_MOVE_SPEED - pl.vz) * 0.45;
}

function steer(pl: Player, bits: number, locked: boolean, ctx: MoveContext): void {
  if (pl.clearT > 0 && pl.swingT < 0) {
    pl.skid = 0;
    steerClear(pl, ctx);
    return;
  }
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
  const slow = (pl.swingT >= 0 ? SWING_MOVE_FACTOR : 1) * (pl.recover > 0 ? LUNGE_RECOVER_SPEED : 1)
    * staminaSpeed(pl.stamina);
  const tx = dx * PLAYER_SPEED * LATERAL_SPEED_FACTOR * slow * diag;
  const tz = dz * PLAYER_SPEED * slow * diag;
  const braking = (dx === 0 && dz === 0) || tx * pl.vx + tz * pl.vz < 0;
  if (braking && speedOf(pl) > SKID_SPEED) {
    pl.skid = SKID_TICKS - 1;
    pl.vx *= 1 - SKID_BRAKE;
    pl.vz *= 1 - SKID_BRAKE;
    return;
  }
  const k = braking ? PLAYER_BRAKE : Math.min(0.6, PLAYER_ACCEL * (pl.split > 0 ? pl.splitBoost : 1));
  pl.vx += (tx - pl.vx) * k;
  pl.vz += (tz - pl.vz) * k;
}

function advanceSwing(pl: Player, bits: number, ball: Vec3): void {
  const key = pressedShotKey(bits, pl.prevBits);
  const rising = key !== null;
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
    pl.key = key;
    pl.variantHeld = (bits & IN_VARIANT) !== 0;
    pl.swingHit = false;
    pl.serving = false;
    pl.fore = ballOnForehand(pl, ball);
  }
}

/** Lunge key: arms a lunge on your turn, starts a clear-away on the opponent's. Dive key arms a dive. */
function footworkKeys(pl: Player, bits: number, ctx: MoveContext): boolean {
  let cleared = false;
  if (pressed(bits, pl.prevBits, IN_LUNGE)) {
    if (ctx.myTurn) pl.lungeArm = LUNGE_ARM_TICKS;
    else if (ctx.rally && pl.clearT === 0 && pl.recover === 0) {
      pl.clearT = CLEAR_TICKS;
      pl.stamina = Math.max(0, pl.stamina - STAMINA_CLEAR_COST);
      cleared = true;
    }
  }
  if (pressed(bits, pl.prevBits, IN_DIVE) && ctx.myTurn) pl.diveArm = DIVE_ARM_TICKS;
  return cleared;
}

function updateTimers(pl: Player, ctx: MoveContext): void {
  if (pl.recover > 0) pl.recover -= 1;
  if (pl.lungeArm > 0) pl.lungeArm -= 1;
  if (pl.diveArm > 0) pl.diveArm -= 1;
  if (pl.clearT > 0) pl.clearT -= 1;
  if (pl.split > 0) pl.split -= 1;
  const speed = speedOf(pl);
  pl.settle = speed < SETTLE_SPEED ? Math.min(SETTLE_FULL, pl.settle + 1) : 0;
  if (!ctx.rally) return;
  if (speed > STAMINA_SPRINT * PLAYER_SPEED * LATERAL_SPEED_FACTOR) pl.stamina = Math.max(0, pl.stamina - STAMINA_RUN_DRAIN);
  else pl.stamina = Math.min(STAMINA_MAX, pl.stamina + STAMINA_RALLY_REGEN);
}

/** Opponent struck: a settled player gets a split-step first-step boost. Mutates `pl`. */
export function splitStep(pl: Player): void {
  if (pl.settle < SETTLE_MIN) return;
  const t = (pl.settle - SETTLE_MIN) / Math.max(1, SETTLE_FULL - SETTLE_MIN);
  pl.split = SPLIT_TICKS;
  pl.splitBoost = 1 + (SPLIT_MAX_BOOST - 1) * Math.max(0, Math.min(1, 0.4 + 0.6 * t));
}

/**
 * One tick of footwork, facing and swing timing for one player. Mutates `pl`.
 * Returns true when the lunge key started a clear-away this tick.
 */
export function movePlayer(pl: Player, bits: number, locked: boolean, ball: Vec3, ctx: MoveContext = NO_CONTEXT): boolean {
  const cleared = locked ? false : footworkKeys(pl, bits, ctx);
  steer(pl, bits, locked, ctx);
  updateTimers(pl, ctx);
  pl.x = Math.max(PLAYER_RADIUS, Math.min(COURT_W - PLAYER_RADIUS, pl.x + pl.vx * DT));
  pl.z = Math.max(0.6, Math.min(COURT_L - PLAYER_RADIUS, pl.z + pl.vz * DT));
  const moving = speedOf(pl) > 0.15 && pl.swingT < 0;
  const target = moving ? angleOf(pl.vx, pl.vz) : angleOf(ball.x - pl.x, ball.z - pl.z);
  pl.facing = turnToward(pl.facing, target);
  advanceSwing(pl, bits, ball);
  pl.prevBits = bits;
  return cleared;
}

/**
 * Pushes overlapping players apart, half the overlap each. Running into each other (closing faster than
 * COLLIDE_HARD_SPEED) slows both hard; brushing past slows both a little. Mutates both.
 * Returns 'hard', 'brush' or null when they do not touch.
 */
export function separatePlayers(a: Player, b: Player): 'hard' | 'brush' | null {
  if (!a.active || !b.active) return null;
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const d = Math.sqrt(dx * dx + dz * dz);
  const min = PLAYER_RADIUS * 2;
  if (d >= min) return null;
  const nx = d > 1e-6 ? dx / d : 1;
  const nz = d > 1e-6 ? dz / d : 0;
  const push = (min - d) / 2;
  a.x -= nx * push;
  a.z -= nz * push;
  b.x += nx * push;
  b.z += nz * push;
  const closing = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
  const hard = closing > COLLIDE_HARD_SPEED;
  const f = hard ? COLLIDE_HARD_FACTOR : COLLIDE_BRUSH_FACTOR;
  for (const p of [a, b]) {
    p.vx *= f;
    p.vz *= f;
    if (hard) p.stamina = Math.max(0, p.stamina - STAMINA_COLLIDE_COST);
  }
  return hard ? 'hard' : 'brush';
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
  pl.stamina = Math.max(0, pl.stamina - (reach === 'dive' ? STAMINA_DIVE_COST : STAMINA_LUNGE_COST));
  pl.lungeArm = 0;
  pl.diveArm = 0;
}

/** Reach the swing may use: lunge needs the lunge or dive key armed (or held), dive needs the dive key armed. */
export function allowedReach(pl: Player, ball: Vec3, bits: number): Reach | null {
  const r = reachFor(pl, ball);
  if (r === 'lunge') return pl.lungeArm > 0 || pl.diveArm > 0 || (bits & (IN_LUNGE | IN_DIVE)) !== 0 ? 'lunge' : null;
  if (r === 'dive') return pl.diveArm > 0 || (bits & IN_DIVE) !== 0 ? 'dive' : null;
  return r;
}
