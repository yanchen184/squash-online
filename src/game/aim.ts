import { ticksUntilReach, viewFor, LUNGE_ZONE, NORMAL_ZONE } from '../sim/ai';
import { BALL_RADIUS, COURT_L, COURT_W, SWING_ACTIVE_TO, TIN } from '../sim/constants';
import { step } from '../sim/match';
import { IN_DIVE, IN_LUNGE } from '../sim/input';
import { integrateBall, type Contact } from '../sim/physics';
import { planShot } from '../sim/shots';
import type { Ball, MatchState, ShotType, Side, Spin, Vec3 } from '../sim/types';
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

/** A shot's predicted flight: the front-wall hit, the centre and radius of the landing circle, and sampled path points. */
export interface AimPreview {
  readonly x: number;
  readonly z: number;
  /** Landing-circle radius (m); the ball lands anywhere inside it. */
  readonly radius: number;
  /** Where the ball meets the front wall. */
  readonly wall: { readonly x: number; readonly y: number } | null;
  /** Path from contact to the landing, every few ticks plus every wall rebound. */
  readonly arc: readonly Vec3[];
  /** Per circle cell (ring * TIN_SECTORS + sector): true when a ball landing there would hit the tin. */
  readonly tin: readonly boolean[];
}

/** The landing circle is split into TIN_RINGS rings of TIN_SECTORS cells; sector k starts at angle k * 2π / TIN_SECTORS from +x toward +z. */
export const TIN_SECTORS = 16;
export const TIN_RINGS = 2;

/**
 * Which cells of the landing circle are tin: each cell's centre is flown as the sim's scatter would aim it
 * (boasts scatter only in depth, as in the sim's hit).
 */
export function tinCells(shot: ShotType, contact: Vec3, plan: Omit<Parameters<typeof planShot>[4], 'scatter'>, offset: number, heat: number, radius: number): boolean[] {
  const out: boolean[] = [];
  for (let ring = 0; ring < TIN_RINGS; ring++) {
    const rr = radius * (ring + 0.6) / TIN_RINGS;
    for (let k = 0; k < TIN_SECTORS; k++) {
      const a = ((k + 0.5) / TIN_SECTORS) * Math.PI * 2;
      const dz = rr * Math.sin(a);
      const dx = shot === 'boast' || shot === 'rboast' ? 0 : rr * Math.cos(a);
      const launch = planShot(shot, contact, offset, heat, { ...plan, scatter: { dx, dz } });
      out.push(frontTin(contact, launch.v, launch.spin, heat));
    }
  }
  return out;
}

/** True when the ball's first front-wall contact is at or below the tin. */
function frontTin(from: Vec3, v: Vec3, spin: Spin, heat: number): boolean {
  const body = { p: { ...from }, v: { ...v }, spin: { ...spin }, heat };
  for (let i = 0; i < 400; i++) {
    for (const c of integrateBall(body)) {
      if (c.kind === 'front') return c.y - BALL_RADIUS <= TIN;
      if (c.kind === 'floor') return false;
    }
  }
  return false;
}

const ARC_EVERY = 3;

/** Point where a wall contact happened, so the drawn arc bends exactly at each rebound. */
function wallPoint(c: Contact): Vec3 | null {
  switch (c.kind) {
    case 'front': return { x: c.x, y: c.y, z: 0 };
    case 'back': return { x: c.x, y: c.y, z: COURT_L };
    case 'left': return { x: 0, y: c.y, z: c.z };
    case 'right': return { x: COURT_W, y: c.y, z: c.z };
    default: return null;
  }
}

/**
 * Flight from `from` to its first bounce after the front wall, with the wall point and path samples.
 * The arc runs on to the `bounces`-th floor bounce; `landing` stays the first.
 */
export function flightOf(from: Vec3, v: Vec3, spin: Spin, heat: number, bounces = 1): { landing: Spot; wall: { x: number; y: number } | null; arc: Vec3[] } | null {
  const body = { p: { ...from }, v: { ...v }, spin: { ...spin }, heat };
  const arc: Vec3[] = [{ ...from }];
  let wall: { x: number; y: number } | null = null;
  let landing: Spot | null = null;
  for (let i = 0; i < 400; i++) {
    for (const c of integrateBall(body)) {
      const bend = wallPoint(c);
      if (bend) arc.push(bend);
      if (c.kind === 'front') wall ??= { x: c.x, y: c.y };
      else if (c.kind === 'floor') {
        if (!wall) return null;
        arc.push({ x: c.x, y: 0, z: c.z });
        landing ??= { x: c.x, z: c.z };
        bounces -= 1;
        if (bounces <= 0) return { landing, wall, arc };
      }
    }
    if (i % ARC_EVERY === 0) arc.push({ ...body.p });
  }
  return landing && { landing, wall, arc };
}

/** Circle radius for a shot that carries no spread (serves). */
export const SERVE_RADIUS = 0.2;

/**
 * The last shot's flight as every client can rebuild it from the ball alone: the circle sits on the shot's aim and is
 * sized by its spread, with the same tin cells as the striker's own preview; the wall point and the arc follow the
 * ball's real path on to its second bounce. Serves, which carry no strike, are flown from where the ball is now.
 */
export function strikePreview(ball: Ball): AimPreview | null {
  const st = ball.strike;
  if (!st || !ball.shot || ball.shot === 'serve') {
    const f = flightOf(ball.p, ball.v, ball.spin, ball.heat, 2);
    return f && { ...f.landing, radius: SERVE_RADIUS, wall: f.wall, arc: f.arc, tin: [] };
  }
  const plan = { quality: st.quality, bits: st.bits, variant: ball.variant };
  const sent = planShot(ball.shot, st.contact, st.offset, ball.heat, { ...plan, scatter: st.scatter });
  const real = flightOf(st.contact, sent.v, sent.spin, ball.heat, 2);
  if (!real) return null;
  const aimed = planShot(ball.shot, st.contact, st.offset, ball.heat, plan);
  const centre = landingOf(st.contact, aimed.v, aimed.spin, ball.heat) ?? real.landing;
  return {
    ...centre, radius: st.spread, wall: real.wall, arc: real.arc,
    tin: tinCells(ball.shot, st.contact, plan, st.offset, ball.heat, st.spread),
  };
}

/** Ticks a landing preview looks ahead for the contact. */
const PREVIEW_TICKS = 90;

/**
 * Where a pull released now would land the ball. Runs the sim itself forward from `s` with the same per-tick input the simple
 * controls send for a released pull (`pressTick`: pre-pull buffer, running on to `heading`, reach bits), the opponent standing
 * still, until this player's hit, then flies the ball to its first bounce after the front wall.
 * Null outside a rally, or when the swing would miss, be dropped or end the rally first.
 */
export function predictLanding(s: MatchState, me: Side, shot: PullShot, bufferTicks = 0, heading: Spot | null = null): AimPreview | null {
  if (s.phase !== 'rally') return null;
  let press: PressPlan | null = newPress(pullKeyBit(shot), shot.bits, bufferTicks);
  let st = s;
  for (let i = 0; i < PREVIEW_TICKS && press; i++) {
    const tick = pressTick(st, me, press, heading);
    press = tick.press;
    st = step(st, me === 0 ? [tick.bits, 0] : [0, tick.bits]);
    for (const e of st.events) {
      if (e.type === 'hit' && e.side === me) {
        const b = st.ball;
        const plan = { quality: e.quality, bits: tick.bits, variant: e.variant };
        const aimed = planShot(e.shot, b.p, e.offset, b.heat, plan);
        const f = flightOf(b.p, aimed.v, aimed.spin, b.heat);
        const radius = e.spread ?? 0;
        return f && { ...f.landing, radius, wall: f.wall, arc: f.arc, tin: tinCells(e.shot, b.p, plan, e.offset, b.heat, radius) };
      }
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
