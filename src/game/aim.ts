import { ticksUntilReach, viewFor, LUNGE_ZONE, NORMAL_ZONE } from '../sim/ai';
import { SWING_ACTIVE_TO } from '../sim/constants';
import { step } from '../sim/match';
import { IN_DIVE, IN_LUNGE } from '../sim/input';
import { integrateBall } from '../sim/physics';
import type { MatchState, Side, Spin, Vec3 } from '../sim/types';
import { pullKeyBit, type PullShot } from './pull';
import { newPress, pressTick, type PressPlan } from './press';
import type { Spot } from './steer';

/** First floor bounce after the front wall of a ball leaving `from` with velocity `v`; null if it never reaches the front wall. */
export function landingOf(from: Vec3, v: Vec3, spin: Spin, heat: number): Spot | null {
  const body = { p: { ...from }, v: { ...v }, spin: { ...spin }, heat };
  let front = false;
  for (let i = 0; i < 400; i++) {
    for (const c of integrateBall(body)) {
      if (c.kind === 'front') front = true;
      else if (c.kind === 'floor') return front ? { x: c.x, z: c.z } : null;
    }
  }
  return null;
}

/** Ticks a landing preview looks ahead for the contact. */
const PREVIEW_TICKS = 90;

/**
 * Where a pull released now would land the ball. Runs the sim itself forward from `s` with the same per-tick input the simple
 * controls send for a released pull (`pressTick`: pre-pull buffer, running on to `heading`, reach bits), the opponent standing
 * still, until this player's hit, then flies the ball to its first bounce after the front wall.
 * Null outside a rally, or when the swing would miss, be dropped or end the rally first.
 */
export function predictLanding(s: MatchState, me: Side, shot: PullShot, bufferTicks = 0, heading: Spot | null = null): Spot | null {
  if (s.phase !== 'rally') return null;
  let press: PressPlan | null = newPress(pullKeyBit(shot), shot.bits, bufferTicks);
  let st = s;
  for (let i = 0; i < PREVIEW_TICKS && press; i++) {
    const tick = pressTick(st, me, press, heading);
    press = tick.press;
    st = step(st, me === 0 ? [tick.bits, 0] : [0, tick.bits]);
    for (const e of st.events) {
      if (e.type === 'hit' && e.side === me) return landingOf(st.ball.p, st.ball.v, st.ball.spin, st.ball.heat);
      if (e.type === 'rallyEnd') return null;
    }
  }
  return null;
}

/** Ticks until the ball is first playable from where the player stands (normal or lunge reach); -1 if not within `maxTicks`. */
export function ticksToContact(s: MatchState, me: Side, maxTicks = 60): number {
  const view = viewFor(s, me);
  const pl = s.players[me];
  const normal = ticksUntilReach(view, pl, maxTicks, NORMAL_ZONE);
  const lunge = ticksUntilReach(view, pl, maxTicks, LUNGE_ZONE);
  if (normal < 0) return lunge;
  if (lunge < 0) return normal;
  return Math.min(normal, lunge);
}

/**
 * Reach bits for a swing in simple controls: none while the ball will still come within normal reach before the swing ends,
 * a lunge while only a lunge gets there in time, and a dive as the last resort. Lunges and dives play looser, so they wait.
 */
export function reachBits(s: MatchState, me: Side): number {
  const view = viewFor(s, me);
  const pl = s.players[me];
  const left = Math.max(0, SWING_ACTIVE_TO - pl.swingT);
  if (ticksUntilReach(view, pl, left, NORMAL_ZONE) >= 0) return 0;
  if (ticksUntilReach(view, pl, left, LUNGE_ZONE) >= 0) return IN_LUNGE;
  return IN_LUNGE | IN_DIVE;
}
