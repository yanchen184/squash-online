import {
  BALL_RADIUS, CENTER_X, COURT_L, COURT_W, SERVICE_LINE, SHORT_LINE, SHOT_MAX_SPEED,
} from './constants';
import { integrateBall, solveLaunch } from './physics';
import { IN_BACK, IN_FORWARD, IN_LEFT, IN_RIGHT } from './input';
import type { BoxSide, Quality, ServeKind, ShotKeyName, ShotType, Spin, Variant, Vec3 } from './types';

/** The boast key with back held plays off the back wall from this depth on; shallower it stays a side-wall boast. */
export const BACK_BOAST_FROM = SHORT_LINE;

/** Ball this far behind the player's centre (toward the back wall) can only be retrieved. */
export const BEHIND_Z = 0.35;
/** Contact above this height is an overhead. */
export const OVERHEAD_Y = 1.45;

/** Lateral direction held at contact: -1 left, 1 right, 0 none. */
function lateral(bits: number): number {
  return ((bits & IN_RIGHT) ? 1 : 0) - ((bits & IN_LEFT) ? 1 : 0);
}

/** Forward = lower and shorter, back = higher and deeper. */
export function liftOf(bits: number): number {
  return ((bits & IN_BACK) ? 1 : 0) - ((bits & IN_FORWARD) ? 1 : 0);
}

/** True when the lateral direction points away from the near side wall (across the court). */
export function isCross(bits: number, ballX: number): boolean {
  const l = lateral(bits);
  if (l === 0) return false;
  return ballX < CENTER_X ? l > 0 : l < 0;
}

/**
 * The shot a key plays. Drive + a direction across the court is a cross-court drive.
 * A ball already behind the player can only be retrieved.
 */
export function shotTypeFor(key: ShotKeyName, bits: number, ball: Vec3, playerZ: number): ShotType {
  if (key === 'boast' && (bits & IN_BACK) && ball.z >= BACK_BOAST_FROM) return 'bwboast';
  if (ball.z > playerZ + BEHIND_Z) return 'retrieve';
  if (key === 'drive') return isCross(bits, ball.x) ? 'cross' : 'drive';
  return key;
}

interface ShotSpec {
  /** Where the first bounce should land after the front wall: x across, z depth. */
  aimX: number;
  aimZ: number;
  /** Height on the front wall. */
  frontY: number;
}

function nearWallX(ballX: number, inset: number): number {
  return ballX < CENTER_X ? inset : COURT_W - inset;
}

function farWallX(ballX: number, inset: number): number {
  return ballX < CENTER_X ? COURT_W - inset : inset;
}

function spec(type: ShotType, ball: Vec3, cross: boolean): ShotSpec {
  switch (type) {
    case 'cross':
      return { aimX: farWallX(ball.x, 0.75), aimZ: SHORT_LINE + 1.3, frontY: 1.2 };
    case 'drop':
      return { aimX: cross ? farWallX(ball.x, 0.6) : nearWallX(ball.x, 0.45), aimZ: 2.0, frontY: 0.72 };
    case 'lob':
      return { aimX: cross ? farWallX(ball.x, 1.3) : nearWallX(ball.x, 1.0), aimZ: COURT_L - 1.9, frontY: 2.2 };
    case 'kill':
      return { aimX: cross ? farWallX(ball.x, 0.4) : nearWallX(ball.x, 0.3), aimZ: 3.4, frontY: 0.66 };
    case 'boast':
      return { aimX: farWallX(ball.x, 1.2), aimZ: 3.4, frontY: 0.95 };
    case 'rboast':
      return { aimX: nearWallX(ball.x, 1.3), aimZ: 3.6, frontY: 1.05 };
    case 'retrieve':
      return { aimX: CENTER_X + (ball.x < CENTER_X ? 0.5 : -0.5), aimZ: 6.2, frontY: 2.1 };
    case 'bwboast':
      return { aimX: CENTER_X, aimZ: 5.4, frontY: 1.5 };
    case 'drive':
    default:
      return { aimX: nearWallX(ball.x, 0.45), aimZ: SHORT_LINE + 1.5, frontY: 1.2 };
  }
}

/** Metres the front-wall height moves per unit of timing error: [late (lower), early (higher)]. */
const HEIGHT_ERROR: Record<ShotType, [number, number]> = {
  serve: [0.6, 0.45],
  drive: [0.95, 0.55],
  cross: [0.95, 0.55],
  drop: [0.6, 0.5],
  lob: [0.6, 2.6],
  kill: [0.45, 0.6],
  boast: [0.95, 0.6],
  rboast: [0.8, 0.6],
  bwboast: [0.5, 0.6],
  retrieve: [0.6, 0.8],
};

/**
 * Half-width of the perfect timing zone in swing-offset units (offset runs -1..1 across the active swing).
 * Drop and kill are the strictest; drive, lob and the retrieve are the most forgiving.
 */
export const PERFECT_WINDOW: Record<ShotType, number> = {
  serve: 1,
  drive: 0.3,
  cross: 0.27,
  lob: 0.32,
  retrieve: 0.32,
  boast: 0.24,
  rboast: 0.2,
  bwboast: 0.24,
  drop: 0.16,
  kill: 0.14,
};
/** The good zone is this many times the perfect zone; outside it the shot is loose. */
export const GOOD_FACTOR = 2.4;
/** Within this distance of a side wall the perfect zone shrinks by TIGHT_FACTOR; also near the front or back wall by CORNER_FACTOR. */
export const TIGHT_DIST = 0.4;
export const TIGHT_FACTOR = 0.65;
export const CORNER_DIST = 1.2;
export const CORNER_FACTOR = 0.5;

/** Perfect-zone multiplier for where the ball is (tight to a side wall, or in a corner). */
export function placementFactor(ball: Vec3): number {
  const tight = Math.min(ball.x, COURT_W - ball.x) < TIGHT_DIST;
  if (!tight) return 1;
  const corner = ball.z < CORNER_DIST || ball.z > COURT_L - CORNER_DIST;
  return corner ? CORNER_FACTOR : TIGHT_FACTOR;
}

export function qualityOf(offset: number, window: number): Quality {
  const q = Math.abs(offset);
  if (q <= window) return 'perfect';
  if (q <= window * GOOD_FACTOR) return 'good';
  return 'loose';
}

/** Extra front-wall height of a loose ball: none for a lob, little for the touch shots, 0.45 m otherwise. */
const LOOSE_LIFT: Partial<Record<ShotType, number>> = { lob: 0, drop: 0.15, kill: 0.15 };

/** One level looser. */
export function loosen(q: Quality): Quality {
  return q === 'perfect' ? 'good' : 'loose';
}

/** Momentum each variant costs. */
export const VARIANT_COST: Record<Variant, number> = { slice: 20, disguise: 25, smash: 30, deception: 35 };

/** The variant a shot plays when the variant key is held. Overheads become a jumping smash. */
export function variantFor(type: ShotType, overhead: boolean): Variant | null {
  if (type === 'retrieve' || type === 'serve') return null;
  if (overhead && (type === 'drive' || type === 'cross' || type === 'kill')) return 'smash';
  if (type === 'drive' || type === 'cross' || type === 'kill') return 'slice';
  if (type === 'drop') return 'disguise';
  return 'deception';
}

/** Mirror construction: the front-wall x where a straight path from the ball reflects toward (aimX, aimZ). */
function frontWallX(ball: Vec3, aimX: number, aimZ: number): number {
  return ball.x + ((aimX - ball.x) * ball.z) / (ball.z + aimZ);
}

/** Spin each shot carries off the racket: drives roll forward, drops, kills and boasts are cut (backspin). */
export const SHOT_SPIN: Record<ShotType, Spin> = {
  serve: { top: 0.1, side: 0 },
  drive: { top: 0.2, side: 0 },
  cross: { top: 0.2, side: 0 },
  drop: { top: -0.8, side: 0 },
  lob: { top: 0.15, side: 0 },
  kill: { top: -0.4, side: 0 },
  boast: { top: -0.3, side: 0 },
  rboast: { top: -0.3, side: 0 },
  bwboast: { top: 0, side: 0 },
  retrieve: { top: 0.1, side: 0 },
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

interface WallPath {
  /** First front-wall contact, or null when the ball lands first. */
  front: { x: number; y: number } | null;
  /** Height of the first back-wall contact, or null. */
  backY: number | null;
}

function pathOf(from: Vec3, v: Vec3, spin: Spin, heat: number): WallPath {
  const body = { p: { ...from }, v: { ...v }, spin: { ...spin }, heat };
  let backY: number | null = null;
  for (let i = 0; i < 400; i++) {
    for (const c of integrateBall(body)) {
      if (c.kind === 'back') backY ??= c.y;
      else if (c.kind === 'front') return { front: { x: c.x, y: c.y }, backY };
      else if (c.kind === 'floor' || c.kind === 'ceiling') return { front: null, backY };
    }
  }
  return { front: null, backY };
}

/**
 * Back-wall boast: hit toward the back wall so the rebound carries to the front wall at (frontX, frontY).
 * Horizontal pace `pace` is fixed; the launch climb is bisected over the shared physics for the front-wall height,
 * and the back-wall aim is corrected for where the rebound meets the front wall.
 */
export function launchOffBackWall(from: Vec3, frontX: number, frontY: number, pace: number, spin: Spin, heat = 0): Vec3 {
  const toBack = Math.max(0.2, COURT_L - from.z);
  const spread = Math.max(0.4, toBack * 1.2);
  const lowX = Math.max(0.3, from.x - spread);
  const highX = Math.min(COURT_W - 0.3, from.x + spread);
  const clampAim = (x: number): number => Math.max(lowX, Math.min(highX, x));
  const gain = toBack / (toBack + COURT_L);
  let aimX = clampAim(from.x + (frontX - from.x) * gain);
  const launch = (vy: number): Vec3 => {
    const dx = aimX - from.x;
    const len = Math.hypot(dx, toBack);
    return { x: (dx / len) * pace, y: vy, z: (toBack / len) * pace };
  };
  let lo = -2;
  let hi = 14;
  for (let i = 0; i < 16; i++) {
    const mid = (lo + hi) / 2;
    const path = pathOf(from, launch(mid), spin, heat);
    if (path.front) aimX = clampAim(aimX + (frontX - path.front.x) * gain);
    if (!path.front || path.front.y < frontY) lo = mid;
    else hi = mid;
  }
  return launch((lo + hi) / 2);
}

export interface ShotPlan {
  type: ShotType;
  /** Swing timing relative to the sweet spot, -1 (early) .. 1 (late). */
  offset: number;
  quality: Quality;
  /** Direction bits held at contact: lateral picks straight or cross, forward/back sets height and depth. */
  bits: number;
  variant: Variant | null;
  /** Offset (m) of the landing point inside the accuracy circle. */
  scatter?: { dx: number; dz: number };
}

/** Horizontal pace (m/s) of a back-wall boast at full power. */
const BACK_BOAST_PACE = 17;

/** Pace multiplier and top speed per shot. */
const SHOT_SPEED: Partial<Record<ShotType, number>> = { kill: 23, retrieve: 15 };

/** Front-wall height change (m) per metre of depth scatter: a short miss also flies lower, toward the tin. */
export const SCATTER_HEIGHT = 0.5;
/** Extra front-wall clearance (m) on aimed shots; the landing circle spends it, so only a wide circle reaches the tin. */
export const AIM_CLEARANCE = 0.08;

function shaped(type: ShotType, ball: Vec3, plan: ShotPlan): ShotSpec {
  const cross = isCross(plan.bits, ball.x);
  const base = spec(type, ball, cross);
  const lift = liftOf(plan.bits);
  let { aimX, aimZ, frontY } = base;
  if (type !== 'lob' && type !== 'retrieve') frontY += AIM_CLEARANCE;
  if (type !== 'retrieve') {
    frontY += lift > 0 ? 0.35 : lift < 0 ? -0.18 : 0;
    aimZ += lift * (type === 'drop' || type === 'kill' ? 0.4 : 0.7);
  }
  const towardWall = aimX < CENTER_X ? -1 : 1;
  if (plan.quality === 'perfect' && type !== 'retrieve') aimX += towardWall * 0.2;
  if (plan.variant === 'slice') {
    frontY -= type === 'kill' ? 0.06 : 0.16;
    aimX += towardWall * 0.12;
  } else if (plan.variant === 'disguise') {
    aimX += towardWall * 0.1;
    frontY -= 0.04;
  } else if (plan.variant === 'smash') {
    frontY = 0.8;
    aimZ = 4.6;
    aimX = nearWallX(ball.x, 0.35);
  }
  if (plan.quality === 'loose') {
    aimX += (CENTER_X - aimX) * 0.65;
    aimZ += (5.9 - aimZ) * 0.6;
    frontY += LOOSE_LIFT[type] ?? 0.45;
  }
  if (plan.scatter) {
    aimX += plan.scatter.dx;
    aimZ += plan.scatter.dz;
    frontY += plan.scatter.dz * SCATTER_HEIGHT;
  }
  aimX = Math.max(0.25, Math.min(COURT_W - 0.25, aimX));
  aimZ = Math.max(1.2, Math.min(COURT_L - 0.4, aimZ));
  return { aimX, aimZ, frontY };
}

/**
 * Launch velocity for a shot. Perfect timing hugs the wall with almost no timing error; good timing applies
 * the timing error (early lifts the ball and pulls it left, late flattens it toward the tin and pushes it right);
 * a loose ball drifts toward the middle, higher and softer.
 */
export function planShot(type: ShotType, ball: Vec3, offset: number, heat = 0, extra?: Partial<ShotPlan>): Launch {
  const plan: ShotPlan = { type, offset, quality: 'good', bits: 0, variant: null, ...extra };
  const raw = Math.max(-1, Math.min(1, plan.offset));
  const o = plan.quality === 'perfect' ? raw * 0.25 : raw;
  const q = Math.abs(o);
  const power = (q < 0.18 ? 1.05 : 1 - 0.3 * q) * (plan.quality === 'loose' ? 0.9 : 1);
  const [late, early] = HEIGHT_ERROR[type];
  const heightShift = o > 0 ? -late * q : early * q;
  const angleShift = o * 0.95;
  const s = shaped(type, ball, plan);
  const depth = s.aimZ * power;
  const spin = { ...SHOT_SPIN[type] };
  if (plan.variant === 'slice') spin.top = -0.5;
  if (plan.quality === 'loose') spin.top = Math.max(spin.top, 0);
  const top = (plan.variant === 'smash' ? 25 : SHOT_SPEED[type] ?? SHOT_MAX_SPEED) * power;
  if (type === 'bwboast') {
    const lateralAim = lateral(plan.bits);
    const side = lateralAim !== 0 ? lateralAim : ball.x < CENTER_X ? 1 : -1;
    const fx = CENTER_X + side * 1.1 + angleShift * 0.4 + (plan.scatter?.dx ?? 0);
    const fy = s.frontY + heightShift * 0.6 + (plan.quality === 'loose' ? 0.4 : 0);
    const clampedX = Math.max(0.4, Math.min(COURT_W - 0.4, fx));
    return { v: launchOffBackWall(ball, clampedX, fy, BACK_BOAST_PACE * power, spin, heat), spin };
  }
  if (type === 'boast' || type === 'rboast') {
    // Side wall first: aim at the front-wall point mirrored behind that side wall (near wall for a boast, far wall for a reverse boast).
    const reach = Math.max(0.3, (type === 'boast' ? 0.9 : 0.7) + angleShift * 0.3);
    const nearLeft = ball.x < CENTER_X;
    const leftWall = type === 'boast' ? nearLeft : !nearLeft;
    const mirrored = leftWall ? -reach : COURT_W + reach;
    return { v: launchForDepth(ball, mirrored, s.frontY + heightShift, depth, spin, heat, top), spin };
  }
  const fx = Math.max(0.3, Math.min(COURT_W - 0.3, frontWallX(ball, s.aimX, depth) + angleShift));
  return { v: launchForDepth(ball, fx, s.frontY + heightShift, depth, spin, heat, top), spin };
}

export const SERVE_KINDS: ServeKind[] = ['lob', 'hard', 'slice', 'body', 'angle'];

/** Serve kind per shot key: lob key = high lob, drive = low hard, drop = wall-hugging slice, kill = at the body, boasts = short angle. */
export function serveKindFor(key: ShotKeyName): ServeKind {
  switch (key) {
    case 'lob': return 'lob';
    case 'drop': return 'slice';
    case 'kill': return 'body';
    case 'boast':
    case 'rboast': return 'angle';
    case 'drive':
    default: return 'hard';
  }
}

interface ServeSpec {
  aimX: number;
  aimZ: number;
  frontY: number;
  spin: Spin;
  /** Front-wall x override (angle serve aims near the far side wall). */
  frontX?: number;
}

/** Target of each serve, before direction adjustment, for a server in `box` at `from`. */
function serveSpec(box: BoxSide, from: Vec3, kind: ServeKind): ServeSpec {
  // The receiving quarter is on the far side: x near the far wall, z behind the short line.
  const far = box === 'R' ? 0 : COURT_W;
  const sx = (inset: number) => (box === 'R' ? far + inset : far - inset);
  switch (kind) {
    case 'lob':
      return { aimX: sx(1.35), aimZ: COURT_L - 1.3, frontY: 4.0, spin: { top: 0.1, side: 0 } };
    case 'slice':
      return { aimX: sx(0.55), aimZ: SHORT_LINE + 2.4, frontY: SERVICE_LINE + 0.55, spin: { top: -0.35, side: 0 } };
    case 'body':
      return { aimX: sx(1.75), aimZ: SHORT_LINE + 1.3, frontY: SERVICE_LINE + 0.4, spin: { top: 0.2, side: 0 } };
    case 'angle':
      return {
        aimX: sx(0.9), aimZ: SHORT_LINE + 0.7, frontY: SERVICE_LINE + 0.75, spin: { top: 0, side: 0 },
        frontX: from.x + (box === 'R' ? -1.4 : 1.4),
      };
    case 'hard':
    default:
      return { aimX: sx(1.35), aimZ: SHORT_LINE + 1.5, frontY: SERVICE_LINE + 0.45, spin: { top: 0.1, side: 0 } };
  }
}

/** Serve launch toward the back quarter opposite the server's box. Direction bits shift it across (±0.35 m) and deeper/shorter (±0.6 m). */
export function planServe(box: BoxSide, from: Vec3, kind: ServeKind, heat = 0, bits = 0): Launch {
  const s = serveSpec(box, from, kind);
  const l = lateral(bits);
  const lift = liftOf(bits);
  const aimX = Math.max(0.3, Math.min(COURT_W - 0.3, s.aimX + l * 0.35));
  const aimZ = Math.max(SHORT_LINE + 0.35, Math.min(COURT_L - 0.5, s.aimZ + lift * 0.6));
  const frontX = s.frontX !== undefined ? s.frontX + l * 0.25 : frontWallX(from, aimX, aimZ);
  const spin = { ...s.spin };
  return { v: launchForDepth(from, frontX, s.frontY, aimZ, spin, heat), spin };
}
