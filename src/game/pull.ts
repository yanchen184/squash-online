import { CENTER_X } from '../sim/constants';
import { IN_BACK, IN_FORWARD, IN_LEFT, IN_RIGHT, SHOT_KEY_BITS, type ShotKey } from '../sim/input';

/** A drag shorter than this (px) is a tap, not a pull. */
export const PULL_MIN_PX = 16;
/** Pull speed (pull radii per second) below which a pull counts as slow. */
export const PULL_SLOW = 4;
/** Pull speed (pull radii per second) from which a pull counts as fast. */
export const PULL_FAST = 9;
/** Pull length (share of the pull radius) below which the shot stays short and low. */
export const PULL_SHORT = 0.4;
/** Pull length (share of the pull radius) from which the shot goes high. */
export const PULL_LONG = 0.75;
/** Angle from straight up (degrees) beyond which a pull plays a boast. */
const SIDE_ANGLE = 60;
/** Angle from straight up (degrees) beyond which a pull aims left or right. */
const LATERAL_ANGLE = 15;

/** A pull in screen space: dx to the right, dy downwards, in px; speed in px per second at release. */
export interface Pull {
  readonly dx: number;
  readonly dy: number;
  readonly speed: number;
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
}

const paceOf = (speedR: number): PullPace => (speedR < PULL_SLOW ? 'slow' : speedR < PULL_FAST ? 'mid' : 'fast');
const heightOf = (length: number): PullHeight => (length < PULL_SHORT ? 'low' : length < PULL_LONG ? 'mid' : 'high');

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
 * Sideways or backward pulls play a boast into the side wall they point at: the near wall a boast, the far wall a reverse boast.
 * `radius` is the pull length (px) that counts as a full pull.
 */
export function shotFromPull(pull: Pull, ballX: number, radius: number): PullShot {
  const dist = Math.hypot(pull.dx, pull.dy);
  const length = Math.min(1, dist / radius);
  const speedR = pull.speed / radius;
  const angle = (Math.atan2(pull.dx, -pull.dy) * 180) / Math.PI;
  const side = Math.abs(angle) > SIDE_ANGLE;
  const nearWall = Math.abs(pull.dx) < 1 || towardNearWall(pull.dx, ballX);
  const height = heightOf(length);
  const pace = paceOf(speedR);
  const { key, lift } = keyFor(side, nearWall, height, pace);
  const lateral = !side && Math.abs(angle) > LATERAL_ANGLE ? (pull.dx > 0 ? IN_RIGHT : IN_LEFT) : 0;
  return {
    key,
    bits: lateral | lift,
    height,
    pace,
    length,
    power: Math.min(1, speedR / (PULL_FAST * 1.4)),
    cross: lateral !== 0 && !towardNearWall(pull.dx, ballX),
  };
}

/** Rising-edge bit of the shot key a pull plays. */
export const pullKeyBit = (shot: PullShot): number => SHOT_KEY_BITS[shot.key];

const KEY_TEXT: Record<ShotKey, string> = { drive: '抽球', drop: '短球', lob: '高球', kill: '殺球', boast: '反角', rboast: '逆反角' };
const HEIGHT_TEXT: Record<PullHeight, string> = { low: '低', mid: '中', high: '高' };
const PACE_TEXT: Record<PullPace, string> = { slow: '慢', mid: '中速', fast: '快' };

/** Label drawn next to the pull arrow, e.g. 「斜線抽球．高．快」. */
export function pullLabel(shot: PullShot): string {
  const name = shot.key === 'drive' && shot.cross ? '斜線抽球' : KEY_TEXT[shot.key];
  return `${name}．${HEIGHT_TEXT[shot.height]}．${PACE_TEXT[shot.pace]}`;
}

/** Pointer samples newer than this (ms) set the release speed. */
const SPEED_WINDOW_MS = 90;

/** Tracks one pull: where it started and the recent samples that give its speed. */
export class PullTracker {
  private samples: { x: number; y: number; t: number }[] = [];

  constructor(readonly x0: number, readonly y0: number, t0: number) {
    this.samples = [{ x: x0, y: y0, t: t0 }];
  }

  add(x: number, y: number, t: number): void {
    this.samples = [...this.samples.filter((s) => t - s.t <= SPEED_WINDOW_MS * 2), { x, y, t }];
  }

  /** Pull at time `t`: offset from the start and speed over the last SPEED_WINDOW_MS. */
  pull(t: number): Pull {
    const last = this.samples[this.samples.length - 1]!;
    const from = this.samples.find((s) => last.t - s.t <= SPEED_WINDOW_MS) ?? last;
    const still = t - last.t > SPEED_WINDOW_MS || from === last;
    const speed = still ? 0 : (Math.hypot(last.x - from.x, last.y - from.y) * 1000) / Math.max(16, last.t - from.t);
    return { dx: last.x - this.x0, dy: last.y - this.y0, speed };
  }
}
