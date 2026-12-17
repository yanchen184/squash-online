import { CENTER_X, PLAYER_RADIUS, REACH, TICK_RATE } from './constants';
import { topSpeed } from './stamina';
import { predictIntercept, viewFor } from './ai';
import { other } from './court';
import { IN_BACK, IN_FORWARD, IN_LEFT, IN_RIGHT } from './input';
import { reachFor } from './player';
import type { Call, Decision, DecisionReason, MatchState, Player, Side, Vec3 } from './types';

/** Centre distance at which the two bodies count as touching. */
export const CONTACT_DIST = PLAYER_RADIUS * 2 + 0.1;
/** Opponent closer than this when the striker starts a swing is inside the swing space. */
export const SWING_SPACE = 0.85;
/** Opponent moving away from the striker at least this fast (m/s) is clearing. */
export const CLEAR_SPEED = 1.2;
/** Opponent centre within this distance of a shot line stands on that line. */
export const LINE_DIST = PLAYER_RADIUS + 0.15;
/** Extra ticks the striker is allowed beyond the ball's arrival and still count as able to reach it. */
export const REACH_SLACK = 10;

interface Pt {
  x: number;
  z: number;
}

function dist(a: Pt, b: Pt): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

function unit(dx: number, dz: number): Pt {
  const d = Math.hypot(dx, dz);
  return d > 1e-6 ? { x: dx / d, z: dz / d } : { x: 0, z: 0 };
}

function inputDir(bits: number): Pt {
  const dx = ((bits & IN_RIGHT) ? 1 : 0) - ((bits & IN_LEFT) ? 1 : 0);
  const dz = ((bits & IN_BACK) ? 1 : 0) - ((bits & IN_FORWARD) ? 1 : 0);
  return unit(dx, dz);
}

/** Distance from `p` to segment a→b and the position along it (0 at a, 1 at b). */
function toSegment(p: Pt, a: Pt, b: Pt): { d: number; t: number } {
  const abx = b.x - a.x;
  const abz = b.z - a.z;
  const len2 = abx * abx + abz * abz || 1;
  const t = ((p.x - a.x) * abx + (p.z - a.z) * abz) / len2;
  const c = Math.max(0, Math.min(1, t));
  return { d: Math.hypot(p.x - (a.x + abx * c), p.z - (a.z + abz * c)), t };
}

/**
 * Straight line: from the contact point to the front wall at the same x.
 * Cross line: from the contact point to the front wall at the centre, which sends the ball to the mirrored back corner.
 */
export function onShotLine(opp: Pt, contact: Pt): boolean {
  for (const front of [{ x: contact.x, z: 0 }, { x: CENTER_X, z: 0 }]) {
    const { d, t } = toSegment(opp, contact, front);
    if (t > 0.06 && t < 1 && d < LINE_DIST) return true;
  }
  return false;
}

function isClearing(opp: Player, striker: Player): boolean {
  const away = unit(opp.x - striker.x, opp.z - striker.z);
  return opp.vx * away.x + opp.vz * away.z >= CLEAR_SPEED;
}

type Trigger = 'blockedPath' | 'swingSpace';

function trigger(striker: Player, opp: Player, bits: number, toward: Pt): Trigger | null {
  const d = dist(striker, opp);
  if (striker.swingT === 0 && !striker.serving && d < SWING_SPACE) return 'swingSpace';
  if (d >= CONTACT_DIST) return null;
  const toOpp = unit(opp.x - striker.x, opp.z - striker.z);
  const move = inputDir(bits);
  const toBall = unit(toward.x - striker.x, toward.z - striker.z);
  const pushing = move.x * toOpp.x + move.z * toOpp.z > 0.5;
  const inTheWay = toBall.x * toOpp.x + toBall.z * toOpp.z > 0.3;
  return pushing && inTheWay ? 'blockedPath' : null;
}

function decide(call: Call, striker: Side, reason: DecisionReason): Decision {
  return { call, striker, reason };
}

/**
 * Referee for interference in a match rally. Returns a decision when the player whose turn it is
 * gets blocked on the way to the ball or has the opponent inside the swing space; null otherwise.
 * Order: cannot reach the ball → no let; opponent clearing → no let; opponent on the straight or cross line → stroke; else let.
 */
export function judgeInterference(s: MatchState, inputs: readonly [number, number]): Decision | null {
  if (s.mode !== 'match' || s.phase !== 'rally' || s.ball.lastHitter === -1) return null;
  if (s.judgedShot === s.shotsThisRally) return null;
  const strikerSide = other(s.ball.lastHitter);
  const striker = s.players[strikerSide];
  const opp = s.players[s.ball.lastHitter];
  if (!striker.active || !opp.active) return null;
  if (dist(striker, opp) >= Math.max(CONTACT_DIST, SWING_SPACE)) return null;

  const intercept = predictIntercept(viewFor(s, strikerSide), striker);
  const contact: Vec3 = intercept?.ball ?? s.ball.p;
  const kind = trigger(striker, opp, inputs[strikerSide], contact);
  if (kind === null) return null;

  if (!canReach(striker, intercept, s.ball.p)) return decide('noLet', strikerSide, 'unreachable');
  if (isClearing(opp, striker)) return decide('noLet', strikerSide, 'cleared');
  if (onShotLine(opp, contact)) return decide('stroke', strikerSide, 'onShotLine');
  return decide('let', strikerSide, kind);
}

function canReach(striker: Player, intercept: { k: number; ball: Vec3 } | null, ball: Vec3): boolean {
  if (reachFor(striker, ball) !== null) return true;
  if (!intercept) return false;
  const run = Math.max(0, dist(striker, intercept.ball) - REACH * 0.55);
  const ticksNeeded = (run / topSpeed(striker.style, striker.stamina)) * TICK_RATE;
  return ticksNeeded <= intercept.k + REACH_SLACK;
}
