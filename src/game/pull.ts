import { CENTER_X } from '../sim/constants';
import { IN_BACK, IN_FORWARD, IN_LEFT, IN_RIGHT, IN_WOBBLE_SHIFT, SHOT_KEY_BITS, type ShotKey } from '../sim/input';
import { DEFAULT_TUNE, lengthCurve, powerCurve, snapAngle, type PullTune } from './pulltune';

/** Pull speed (radii per second) at a given power under a tune: the inverse of the power curve. */
export function speedForPower(power: number, t: PullTune = DEFAULT_TUNE): number {
  return t.speedDead - t.speedK * Math.log(1 - Math.min(0.999, power));
}

/** Default-tune speeds (radii per second) at which a pull turns mid and fast, and lengths at which it turns mid and high. */
export const PULL_SLOW = speedForPower(DEFAULT_TUNE.midPower);
export const PULL_FAST = speedForPower(DEFAULT_TUNE.fastPower);
export const PULL_SHORT = DEFAULT_TUNE.midLength;
export const PULL_LONG = DEFAULT_TUNE.highLength;
/** Angle from straight up (degrees) beyond which a pull plays a boast. */
const SIDE_ANGLE = 60;
/** Angle from straight up (degrees) beyond which a pull aims left or right. */
const LATERAL_ANGLE = 15;
/** Angle from straight up (degrees) beyond which a pull toward the player plays a back-wall boast. */
const BACK_ANGLE = 120;

/** A pull in screen space: dx to the right, dy downwards, in px; speed in px per second at release. */
export interface Pull {
  readonly dx: number;
  readonly dy: number;
  readonly speed: number;
  /** Swipe wobble level 0..3: how far the finger strayed from a straight line. */
  readonly wobble?: number;
}

export type PullHeight = 'low' | 'mid' | 'high';
export type PullPace = 'slow' | 'mid' | 'fast';

/** What a pull plays: the shot key to press and the direction bits to hold until contact. */
export interface PullShot {
  readonly key: ShotKey;
  /** Lateral and lift bits read by the sim at contact. */
  readonly bits: number;
  readonly height: PullHeight;
  readonly pace: PullPace;
  /** Pull length as a share of the radius, 0..1. */
  readonly length: number;
  /** Pull speed as a share of a fast pull, 0..1. */
  readonly power: number;
  /** True when the lateral bit aims across the court. */
  readonly cross: boolean;
  /** Aim after snapping, degrees from straight up, right positive. */
  readonly angle: number;
  /** True when the pull points back at the player: a back-wall boast once the ball is behind the short line. */
  readonly back: boolean;
}

const paceOf = (power: number, t: PullTune): PullPace => (power < t.midPower ? 'slow' : power < t.fastPower ? 'mid' : 'fast');
const heightOf = (length: number, t: PullTune): PullHeight => (length < t.midLength ? 'low' : length < t.highLength ? 'mid' : 'high');

/** True when a pull with horizontal component `dx` points at the side wall nearer the ball. */
function towardNearWall(dx: number, ballX: number): boolean {
  return ballX < CENTER_X ? dx < 0 : dx > 0;
}

function keyFor(side: boolean, nearWall: boolean, height: PullHeight, pace: PullPace): { key: ShotKey; lift: number } {
  if (side) return { key: nearWall ? 'boast' : 'rboast', lift: 0 };
  if (height === 'low') {
    if (pace === 'slow') return { key: 'drop', lift: 0 };
    if (pace === 'fast') return { key: 'kill', lift: 0 };
    return { key: 'drive', lift: IN_FORWARD };
  }
  if (height === 'mid') return { key: 'drive', lift: 0 };
  return pace === 'fast' ? { key: 'drive', lift: IN_BACK } : { key: 'lob', lift: 0 };
}

/**
 * Maps a pull to a shot. The direction is the ball's direction (screen up is the front wall),
 * the speed sets the pace (slow drop, fast kill) and the length sets the height (short low, long high).
 * Sideways pulls play a boast into the side wall they point at: the near wall a boast, the far wall a reverse boast.
 * Pulls back toward the player play a back-wall boast (boast key with the back bit); leaning left or right picks the front-wall side.
 * `radius` is the pull length (px) that counts as a full pull; `snap` is the aim-assist strength 0..1.
 */
export function shotFromPull(pull: Pull, ballX: number, radius: number, tune: PullTune = DEFAULT_TUNE, snap = 0): PullShot {
  const length = lengthCurve(Math.hypot(pull.dx, pull.dy), radius, tune);
  const power = powerCurve(pull.speed / radius, tune);
  const angle = snapAngle((Math.atan2(pull.dx, -pull.dy) * 180) / Math.PI, tune, snap);
  const side = Math.abs(angle) > SIDE_ANGLE;
  const dx = Math.sin((angle * Math.PI) / 180);
  const nearWall = Math.abs(dx) < 0.01 || towardNearWall(dx, ballX);
  const height = heightOf(length, tune);
  const pace = paceOf(power, tune);
  const wobble = Math.max(0, Math.min(3, Math.round(pull.wobble ?? 0))) << IN_WOBBLE_SHIFT;
  if (Math.abs(angle) > BACK_ANGLE) {
    const lean = 180 - Math.abs(angle) > LATERAL_ANGLE ? (dx > 0 ? IN_RIGHT : IN_LEFT) : 0;
    return { key: 'boast', bits: lean | IN_BACK | wobble, height, pace, length, power, cross: false, angle, back: true };
  }
  const { key, lift } = keyFor(side, nearWall, height, pace);
  const lateral = !side && Math.abs(angle) > LATERAL_ANGLE ? (dx > 0 ? IN_RIGHT : IN_LEFT) : 0;
  return { key, bits: lateral | lift | wobble, height, pace, length, power, cross: lateral !== 0 && !towardNearWall(dx, ballX), angle, back: false };
}

/** Rising-edge bit of the shot key a pull plays. */
export const pullKeyBit = (shot: PullShot): number => SHOT_KEY_BITS[shot.key];

const KEY_TEXT: Record<ShotKey, string> = { drive: '抽球', drop: '短球', lob: '高球', kill: '殺球', boast: '反角', rboast: '逆反角' };
const HEIGHT_TEXT: Record<PullHeight, string> = { low: '低', mid: '中', high: '高' };
const PACE_TEXT: Record<PullPace, string> = { slow: '慢', mid: '中速', fast: '快' };

/** Label drawn next to the pull arrow, e.g. 「斜線抽球．高．快」. */
export function pullLabel(shot: PullShot): string {
  const name = shot.back ? '後牆球' : shot.key === 'drive' && shot.cross ? '斜線抽球' : KEY_TEXT[shot.key];
  return `${name}．${HEIGHT_TEXT[shot.height]}．${PACE_TEXT[shot.pace]}`;
}

/** Pointer samples newer than this (ms) set the release speed. */
const SPEED_WINDOW_MS = 90;

/** Largest sideways stray from the straight start-to-end line, as a share of the pull length, for each wobble level 1..3. */
const WOBBLE_STEPS = [0.1, 0.2, 0.32];
/** Pulls shorter than this (px) count as straight. */
const WOBBLE_MIN_PX = 24;
const PATH_MAX = 64;

/** Wobble level 0..3 of a finger path. */
export function wobbleLevel(path: readonly { x: number; y: number }[]): number {
  const a = path[0];
  const b = path[path.length - 1];
  if (!a || !b) return 0;
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  if (len < WOBBLE_MIN_PX) return 0;
  const nx = -(b.y - a.y) / len;
  const ny = (b.x - a.x) / len;
  let stray = 0;
  for (const p of path) stray = Math.max(stray, Math.abs((p.x - a.x) * nx + (p.y - a.y) * ny));
  const share = stray / len;
  return WOBBLE_STEPS.filter((step) => share >= step).length;
}

/** Tracks one pull: where it started, the recent samples that give its speed, and the path for its wobble. */
export class PullTracker {
  private samples: { x: number; y: number; t: number }[] = [];
  private path: { x: number; y: number }[] = [];

  constructor(readonly x0: number, readonly y0: number, t0: number) {
    this.samples = [{ x: x0, y: y0, t: t0 }];
    this.path = [{ x: x0, y: y0 }];
  }

  add(x: number, y: number, t: number): void {
    this.samples = [...this.samples.filter((s) => t - s.t <= SPEED_WINDOW_MS * 2), { x, y, t }];
    this.path = this.path.length >= PATH_MAX ? [...this.path.filter((_, i) => i % 2 === 0), { x, y }] : [...this.path, { x, y }];
  }

  /** Finger path so far, oldest first. */
  get points(): readonly { x: number; y: number }[] {
    return this.path;
  }

  /** Pull at time `t`: offset from the start and speed over the last SPEED_WINDOW_MS. */
  pull(t: number): Pull {
    const last = this.samples[this.samples.length - 1]!;
    const from = this.samples.find((s) => last.t - s.t <= SPEED_WINDOW_MS) ?? last;
    const still = t - last.t > SPEED_WINDOW_MS || from === last;
    const speed = still ? 0 : (Math.hypot(last.x - from.x, last.y - from.y) * 1000) / Math.max(16, last.t - from.t);
    return { dx: last.x - this.x0, dy: last.y - this.y0, speed, wobble: wobbleLevel(this.path) };
  }
}
