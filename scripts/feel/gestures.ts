import { PullTracker, shotFromPull, type Pull } from '../../src/game/pull';
import { DEFAULT_TUNE, type PullTune } from '../../src/game/pulltune';
import { Rng } from '../../src/sim/rng';
import type { ShotKey } from '../../src/sim/input';

/** Pull radius (px) on a 390×844 phone: 0.3 × the short side. */
export const PHONE_RADIUS = 117;
/** Touch sample interval (ms): a 60 Hz touch screen. */
const SAMPLE_MS = 1000 / 60;

/**
 * One straight swipe straight up the screen: `lengthPx` long, taking `durationMs` along a minimum-jerk profile.
 * The finger lifts at `lift` (0..1) of that motion, so a flick (lift < 1) leaves while still moving;
 * at lift 1 it stops on the spot and stays down for `dwellMs` before lifting.
 */
export interface Gesture {
  readonly lengthPx: number;
  readonly durationMs: number;
  readonly lift: number;
  readonly dwellMs: number;
}

/** Share of the distance covered at time share τ of a minimum-jerk reach. */
const minJerk = (t: number): number => 10 * t ** 3 - 15 * t ** 4 + 6 * t ** 5;

/** Feeds a gesture through the game's own tracker at 60 Hz and returns the pull read at the lift. */
export function pullOfGesture(g: Gesture): Pull {
  const x0 = 200;
  const y0 = 600;
  const tracker = new PullTracker(x0, y0, 0);
  const liftMs = g.durationMs * g.lift;
  for (let t = SAMPLE_MS; t < liftMs; t += SAMPLE_MS) tracker.add(x0, y0 - g.lengthPx * minJerk(t / g.durationMs), t);
  const end = y0 - g.lengthPx * minJerk(g.lift);
  tracker.add(x0, end, liftMs);
  const upAt = liftMs + (g.lift >= 1 ? g.dwellMs : 0);
  if (upAt > liftMs) tracker.add(x0, end, upAt);
  return tracker.pull(upAt);
}

/** Shot key a gesture plays with the ball on the left half (straight pulls). */
export function keyOfGesture(g: Gesture, tune: PullTune = DEFAULT_TUNE, radius = PHONE_RADIUS): ShotKey {
  return shotFromPull(pullOfGesture(g), 1.5, radius, tune, 0).key;
}

/** A range [min, max] a simulated person picks uniformly from. */
type Range = readonly [number, number];

/** How people swipe when they mean each shot (straight at the front wall). */
export interface GestureHabit {
  readonly lengthPx: Range;
  readonly durationMs: Range;
  readonly lift: Range;
  readonly dwellMs: Range;
}

/**
 * Swipes people make for each shot on a 390-px-wide phone:
 * drop a short, slow nudge that stops before lifting; kill a long, fast flick that lifts while moving;
 * lob a long, unhurried pull; drive a medium, brisk swipe.
 */
export const HABITS: Record<'drop' | 'kill' | 'lob' | 'drive', GestureHabit> = {
  drop: { lengthPx: [22, 50], durationMs: [200, 450], lift: [0.95, 1], dwellMs: [0, 120] },
  kill: { lengthPx: [95, 150], durationMs: [70, 150], lift: [0.75, 0.95], dwellMs: [0, 0] },
  lob: { lengthPx: [85, 140], durationMs: [250, 550], lift: [0.95, 1], dwellMs: [0, 120] },
  drive: { lengthPx: [55, 80], durationMs: [100, 220], lift: [0.85, 1], dwellMs: [0, 40] },
};

const pick = (rng: Rng, r: Range): number => rng.range(r[0], r[1]);

/** A random gesture from a habit; lift values from 0.97 up count as stopping (lift 1). */
export function gestureFrom(habit: GestureHabit, rng: Rng): Gesture {
  const lift = pick(rng, habit.lift);
  return { lengthPx: pick(rng, habit.lengthPx), durationMs: pick(rng, habit.durationMs), lift: lift >= 0.97 ? 1 : lift, dwellMs: pick(rng, habit.dwellMs) };
}

/** Share of each shot key over `n` gestures drawn from a habit. */
export function habitShare(habit: GestureHabit, n = 2000, tune: PullTune = DEFAULT_TUNE, seed = 7): Record<ShotKey, number> {
  const rng = new Rng(seed);
  const out: Record<ShotKey, number> = { drive: 0, drop: 0, lob: 0, kill: 0, boast: 0, rboast: 0 };
  for (let i = 0; i < n; i++) out[keyOfGesture(gestureFrom(habit, rng), tune)] += 1 / n;
  return out;
}
