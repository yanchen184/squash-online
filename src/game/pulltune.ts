import type { Difficulty } from '../sim/ai';

/** Every number that shapes how a pull feels. `?tune=1` edits a copy stored in localStorage. */
export interface PullTune {
  /** Drag (px) below which the finger is still a tap and no pull starts. */
  deadPx: number;
  /** Exponent of the length curve: length = ((dist − deadPx) / (radius − deadPx)) ^ lengthGamma, capped at 1. */
  lengthGamma: number;
  /** Pull speed (radii per second) ignored as hand shake before it adds power. */
  speedDead: number;
  /** Speed scale of the saturating power curve: power = 1 − exp(−(speed − speedDead) / speedK). */
  speedK: number;
  /**
   * Power from which the pace is mid, and from which it is fast. A short slow pull is a drop;
   * a long pull is a lob unless it is fast, then a kill.
   */
  midPower: number;
  fastPower: number;
  /** Length from which the height is mid, and from which it is high. */
  midLength: number;
  highLength: number;
  /** Half-width (degrees) of the window around a canonical line inside which the aim snaps toward it. */
  snapDeg: number;
  /** Snap strength 0..1 per difficulty: 1 snaps fully onto the line, 0 leaves the aim as pulled. */
  snap: Record<Difficulty, number>;
  /** Longest wait (ms) between an early release and the swing that meets the ball at its sweet tick. */
  bufferMs: number;
}

export const DEFAULT_TUNE: PullTune = {
  deadPx: 14,
  lengthGamma: 0.8,
  speedDead: 0.6,
  speedK: 6,
  midPower: 0.21,
  fastPower: 0.6,
  midLength: 0.45,
  highLength: 0.75,
  snapDeg: 10,
  snap: { easy: 1, normal: 0.6, hard: 0.25 },
  bufferMs: 150,
};

/** Angles (degrees from straight up, right positive) a pull snaps toward: straight, cross-court to the front corners, boasts. */
export const SNAP_LINES = [0, 35, -35, 80, -80] as const;

const STORE_KEY = 'wallrally.pulltune.v1';

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

function isTune(v: unknown): v is Partial<PullTune> {
  return typeof v === 'object' && v !== null;
}

/** Defaults merged with the overrides saved from the tune panel; unknown or non-numeric fields are ignored. */
export function loadTune(): PullTune {
  const raw = storage()?.getItem(STORE_KEY);
  if (!raw) return structuredClone(DEFAULT_TUNE);
  try {
    const saved: unknown = JSON.parse(raw);
    if (!isTune(saved)) return structuredClone(DEFAULT_TUNE);
    const out = structuredClone(DEFAULT_TUNE);
    for (const k of Object.keys(out) as (keyof PullTune)[]) {
      const v = saved[k];
      if (k === 'snap') {
        if (isTune(v)) for (const d of ['easy', 'normal', 'hard'] as const) {
          const n = (v as Record<string, unknown>)[d];
          if (typeof n === 'number' && Number.isFinite(n)) out.snap[d] = n;
        }
      } else if (typeof v === 'number' && Number.isFinite(v)) {
        (out[k] as number) = v;
      }
    }
    return out;
  } catch {
    return structuredClone(DEFAULT_TUNE);
  }
}

export function saveTune(t: PullTune): void {
  storage()?.setItem(STORE_KEY, JSON.stringify(t));
}

export function resetTune(): PullTune {
  storage()?.removeItem(STORE_KEY);
  return structuredClone(DEFAULT_TUNE);
}

/** Pull length 0..1 from the drag distance: nothing inside the dead zone, a gentle curve, capped at a full pull. */
export function lengthCurve(dist: number, radius: number, t: PullTune): number {
  const span = Math.max(1, radius - t.deadPx);
  const x = Math.max(0, Math.min(1, (dist - t.deadPx) / span));
  return x ** t.lengthGamma;
}

/** Pull power 0..1 from the release speed in radii per second: shake ignored, then rising and saturating. */
export function powerCurve(speedR: number, t: PullTune): number {
  const x = Math.max(0, speedR - t.speedDead);
  return 1 - Math.exp(-x / Math.max(0.1, t.speedK));
}

/** Pulls the aim toward the nearest canonical line inside the snap window by `strength`. */
export function snapAngle(angle: number, t: PullTune, strength: number): number {
  let best = angle;
  let bestGap = Infinity;
  for (const line of SNAP_LINES) {
    const gap = Math.abs(angle - line);
    if (gap <= t.snapDeg && gap < bestGap) {
      bestGap = gap;
      best = line;
    }
  }
  const k = Math.max(0, Math.min(1, strength));
  return angle + (best - angle) * k;
}
