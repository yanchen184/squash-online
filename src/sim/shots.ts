import { BALL_RADIUS, CENTER_X, COURT_L, COURT_W, SERVICE_LINE, SHORT_LINE, SHOT_MAX_SPEED } from './constants';
import { integrateBall, solveLaunch } from './physics';
import { IN_BACK, IN_FORWARD, IN_LEFT, IN_RIGHT } from './input';
import type { BoxSide, ShotType, Spin, Vec3 } from './types';

/** Within this distance of a side wall, forward + swing becomes a boast. */
export const BOAST_ZONE = 1.25;

/**
 * Maps the direction held at contact to a shot.
 * none = drive (straight down the near wall), left/right = cross-court (to the far side), forward = drop, back = lob, forward near a side wall = boast.
 */
export function shotTypeFor(bits: number, playerX: number): ShotType {
  const fwd = (bits & IN_FORWARD) !== 0;
  const back = (bits & IN_BACK) !== 0;
  if (fwd && !back) {
    const nearWall = playerX < BOAST_ZONE || playerX > COURT_W - BOAST_ZONE;
    return nearWall ? 'boast' : 'drop';
  }
  if (back && !fwd) return 'lob';
  if ((bits & (IN_LEFT | IN_RIGHT)) !== 0) return 'cross';
  return 'drive';
}

interface ShotSpec {
  /** Where the first bounce should land after the front wall: x across, z depth. */
  aimX: number;
  aimZ: number;
  /** Height on the front wall. */
  frontY: number;
}

function spec(type: ShotType, ball: Vec3): ShotSpec {
  const onLeft = ball.x < CENTER_X;
  const wallSide = onLeft ? 0.45 : COURT_W - 0.45;
  switch (type) {
    case 'cross':
      return { aimX: onLeft ? COURT_W - 0.75 : 0.75, aimZ: SHORT_LINE + 1.3, frontY: 1.2 };
    case 'drop':
      return { aimX: wallSide, aimZ: 2.0, frontY: 0.72 };
    case 'lob':
      return { aimX: onLeft ? COURT_W - 1.3 : 1.3, aimZ: COURT_L - 1.9, frontY: 2.2 };
    case 'boast':
      return { aimX: onLeft ? COURT_W - 1.2 : 1.2, aimZ: 3.4, frontY: 0.95 };
    case 'drive':
    default:
      return { aimX: wallSide, aimZ: SHORT_LINE + 1.5, frontY: 1.2 };
  }
}

/** Metres the front-wall height moves per unit of timing error: [late (lower), early (higher)]. */
const HEIGHT_ERROR: Record<ShotType, [number, number]> = {
  serve: [0.6, 0.45],
  drive: [0.95, 0.55],
  cross: [0.95, 0.55],
  drop: [0.6, 0.5],
  lob: [0.6, 2.6],
  boast: [0.95, 0.6],
};

/** Mirror construction: the front-wall x where a straight path from the ball reflects toward (aimX, aimZ). */
function frontWallX(ball: Vec3, aimX: number, aimZ: number): number {
  return ball.x + ((aimX - ball.x) * ball.z) / (ball.z + aimZ);
}

/** Spin each shot carries off the racket: drives and crosses roll forward, drops and boasts are cut (backspin). */
export const SHOT_SPIN: Record<ShotType, Spin> = {
  serve: { top: 0.1, side: 0 },
  drive: { top: 0.2, side: 0 },
  cross: { top: 0.2, side: 0 },
  drop: { top: -0.8, side: 0 },
  lob: { top: 0.15, side: 0 },
  boast: { top: -0.3, side: 0 },
};

export interface Launch {
  v: Vec3;
  spin: Spin;
}

/**
 * Depth of the first floor bounce after the front wall for a launch, using the shared physics.
 * A ball that reaches the back wall on the full is measured along its unfolded path (2 × COURT_L − bounce z),
 * so the depth keeps growing with pace.
 */
export function firstBounceDepth(from: Vec3, v: Vec3, spin: Spin = { top: 0, side: 0 }, heat = 0): number {
  const body = { p: { ...from }, v: { ...v }, spin: { ...spin }, heat };
  let front = false;
  let back = false;
  for (let i = 0; i < 400; i++) {
    for (const c of integrateBall(body)) {
      if (c.kind === 'front') front = true;
      else if (c.kind === 'back' && front) back = true;
      else if (c.kind === 'floor') return !front ? -1 : back ? 2 * COURT_L - c.z : c.z;
    }
  }
  return body.p.z;
}

/**
 * Pace that sends the ball off the front wall at height `frontY` and lands its first bounce at depth `depth`.
 * Bisection over the shared physics, so the result already includes drag and wall friction.
 */
export function launchForDepth(
  from: Vec3, frontX: number, frontY: number, depth: number,
  spin: Spin = { top: 0, side: 0 }, heat = 0, maxSpeed = SHOT_MAX_SPEED,
): Vec3 {
  const target: Vec3 = { x: frontX, y: frontY, z: BALL_RADIUS };
  let lo = 3;
  let hi = maxSpeed;
  for (let i = 0; i < 18; i++) {
    const mid = (lo + hi) / 2;
    const d = firstBounceDepth(from, solveLaunch(from, target, mid), spin, heat);
    if (d < 0 || d < depth) lo = mid;
    else hi = mid;
  }
  return solveLaunch(from, target, (lo + hi) / 2);
}

/**
 * Launch velocity for a shot. `offset` in [-1, 1] is swing timing relative to the sweet spot
 * (negative = early, positive = late). Early lifts the ball and pulls it left, late flattens it toward the tin and pushes it right;
 * both lose pace.
 */
export function planShot(type: ShotType, ball: Vec3, offset: number, heat = 0): Launch {
  const o = Math.max(-1, Math.min(1, offset));
  const q = Math.abs(o);
  const power = q < 0.18 ? 1.05 : 1 - 0.3 * q;
  const [late, early] = HEIGHT_ERROR[type];
  const heightShift = o > 0 ? -late * q : early * q;
  const angleShift = o * 0.95;
  const s = spec(type, ball);
  const depth = s.aimZ * power;
  const spin = { ...SHOT_SPIN[type] };
  if (type === 'boast') {
    // Side wall first: aim at the front-wall point mirrored behind the near side wall.
    const reach = Math.max(0.3, 0.9 + angleShift * 0.3);
    const mirrored = ball.x < CENTER_X ? -reach : COURT_W + reach;
    return { v: launchForDepth(ball, mirrored, s.frontY + heightShift, depth, spin, heat, SHOT_MAX_SPEED * power), spin };
  }
  const fx = Math.max(0.3, Math.min(COURT_W - 0.3, frontWallX(ball, s.aimX, depth) + angleShift));
  return { v: launchForDepth(ball, fx, s.frontY + heightShift, depth, spin, heat, SHOT_MAX_SPEED * power), spin };
}

export type ServeKind = 'normal' | 'hard' | 'lob';

export function serveKindFor(bits: number): ServeKind {
  if ((bits & IN_FORWARD) !== 0) return 'hard';
  if ((bits & IN_BACK) !== 0) return 'lob';
  return 'normal';
}

/** Serve launch toward the back quarter opposite the server's box. */
export function planServe(box: BoxSide, from: Vec3, kind: ServeKind, heat = 0): Launch {
  const aimX = box === 'R' ? 1.35 : COURT_W - 1.35;
  const aimZ = kind === 'lob' ? COURT_L - 1.3 : kind === 'hard' ? SHORT_LINE + 1.5 : SHORT_LINE + 2.2;
  const frontY = kind === 'lob' ? 4.0 : kind === 'hard' ? SERVICE_LINE + 0.45 : SERVICE_LINE + 1.05;
  const spin = { ...SHOT_SPIN.serve };
  return { v: launchForDepth(from, frontWallX(from, aimX, aimZ), frontY, aimZ, spin, heat), spin };
}
