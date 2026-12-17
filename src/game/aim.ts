import { predictIntercept, ticksUntilReach, viewFor, LUNGE_ZONE, NORMAL_ZONE } from '../sim/ai';
import { HEAT_PER_HIT, STAMINA_SPENT, SWING_ACTIVE_FROM, SWING_ACTIVE_TO, SWING_SWEET } from '../sim/constants';
import { swingOffset, timingWindow } from '../sim/match';
import { speedOf } from '../sim/player';
import { IN_DIVE, IN_LUNGE } from '../sim/input';
import { integrateBall } from '../sim/physics';
import { loosen, planShot, qualityOf, shotTypeFor } from '../sim/shots';
import type { MatchState, Quality, Side, Spin, Vec3 } from '../sim/types';
import type { PullShot } from './pull';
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

/**
 * Where a pull released now would land the ball. The swing meets the ball on the first tick it is in normal or lunge reach
 * (held back by up to `bufferTicks` when that is before the sweet tick), the contact quality follows the sim's own rules
 * (timing window, lunge, running speed, stamina; a dive is always loose), and the flight is run to the first bounce.
 * `heading` is the spot the player is running to, when there is one: reach is judged from there and the player is taken to have stopped.
 * Null outside a rally or when the ball can no longer be reached.
 */
export function predictLanding(s: MatchState, me: Side, shot: PullShot, bufferTicks = 0, heading: Spot | null = null): Spot | null {
  if (s.phase !== 'rally') return null;
  const view = viewFor(s, me);
  const pl = s.players[me];
  const at = heading ?? pl;
  const normal = ticksUntilReach(view, at, 60, NORMAL_ZONE);
  const lunge = ticksUntilReach(view, at, 60, LUNGE_ZONE);
  const contact = normal >= 0 ? normal : lunge;
  if (contact < 0) return diveLanding(s, me, shot);
  const swingT = Math.max(SWING_ACTIVE_FROM, contact - Math.min(bufferTicks, Math.max(0, contact - SWING_SWEET)));
  const ball = ballAfter(s, contact);
  const type = shotTypeFor(shot.key, shot.bits, ball, pl.z);
  const offset = swingOffset(swingT);
  let quality: Quality = qualityOf(offset, timingWindow(type, ball, pl.stamina));
  if (normal < 0) quality = loosen(quality);
  if (pl.stamina < STAMINA_SPENT) quality = loosen(quality);
  if (!heading && speedOf(pl) > RUNNING_THROUGH) quality = loosen(quality);
  const heat = Math.min(1, s.ball.heat + HEAT_PER_HIT);
  const launch = planShot(type, ball, offset, heat, { quality, bits: shot.bits, variant: null });
  return landingOf(ball, launch.v, launch.spin, heat);
}

/** Running speed (m/s) above which the sim loosens a return. */
const RUNNING_THROUGH = 3.1;

/** Landing of a ball only a dive reaches: played where the player meets it, always loose. */
function diveLanding(s: MatchState, me: Side, shot: PullShot): Spot | null {
  const pl = s.players[me];
  const at = predictIntercept(viewFor(s, me), { x: pl.x, z: pl.z });
  if (!at) return null;
  const type = shotTypeFor(shot.key, shot.bits, at.ball, pl.z);
  const heat = Math.min(1, s.ball.heat + HEAT_PER_HIT);
  const launch = planShot(type, at.ball, 0, heat, { quality: 'loose', bits: shot.bits, variant: null });
  return landingOf(at.ball, launch.v, launch.spin, heat);
}

/** Ball position `ticks` ticks from now. */
function ballAfter(s: MatchState, ticks: number): Vec3 {
  const body = { p: { ...s.ball.p }, v: { ...s.ball.v }, spin: { ...s.ball.spin }, heat: s.ball.heat };
  for (let i = 0; i < ticks; i++) integrateBall(body);
  return body.p;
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
