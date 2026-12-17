import {
  BALL_RADIUS, CENTER_X, COURT_L, COURT_W, FEED_DELAY_TICKS, GAME_PAUSE_TICKS, HEAT_PER_HIT,
  POINT_PAUSE_TICKS, REACH, REACH_MAX_Y, REACH_MIN_Y, SERVE_TIMEOUT_TICKS, SWING_ACTIVE_FROM,
  SWING_ACTIVE_TO, SWING_SWEET,
} from './constants';
import { updateAnim } from './anim';
import { aboveServiceLine, boxCenter, inServeQuarter, other, receiverSpot, wallCall, type Wall } from './court';
import { judgeInterference } from './interference';
import { integrateBall, solveLaunch } from './physics';
import { nextRandom } from './rng';
import { ballOnForehand, commitReach, idlePlayer, movePlayer, reachFor, separatePlayers } from './player';
import { awardPoint, forfeit, newScore } from './scoring';
import { planServe, planShot, serveKindFor, shotTypeFor } from './shots';
import type { Ball, MatchState, Mode, Player, RallyEndReason, Side, Vec3 } from './types';

export interface MatchOptions {
  mode: Mode;
  bestOf: 1 | 3;
  seed: number;
  firstServer?: Side;
}

function restBall(heat = 0): Ball {
  return {
    p: { x: CENTER_X, y: BALL_RADIUS, z: 3 },
    v: { x: 0, y: 0, z: 0 },
    lastHitter: -1,
    needFront: false,
    floorBounces: 0,
    serve: false,
    sideBeforeFront: false,
    shot: null,
    spin: { top: 0, side: 0 },
    heat,
  };
}

export function createMatch(opts: MatchOptions): MatchState {
  const firstServer = opts.firstServer ?? 0;
  const state: MatchState = {
    tick: 0,
    mode: opts.mode,
    phase: opts.mode === 'practice' ? 'feed' : 'serve',
    phaseT: 0,
    rng: opts.seed | 0,
    ball: restBall(),
    players: [idlePlayer(CENTER_X, 6.2, true), idlePlayer(CENTER_X, -3, opts.mode === 'match')],
    score: newScore(opts.bestOf, firstServer),
    shotsThisRally: 0,
    lastRally: null,
    decision: null,
    judgedShot: -1,
    lets: 0,
    practice: { hits: 0, misses: 0, streak: 0, best: 0 },
    events: [],
  };
  if (opts.mode === 'match') setupServe(state);
  return state;
}

/** Heat carries over between rallies and resets when a new game starts. */
function setupServe(s: MatchState, newGame = false): void {
  const server = s.score.server;
  const spot = boxCenter(s.score.box);
  const recv = receiverSpot(s.score.box);
  s.players[server] = { ...idlePlayer(spot.x, spot.z, true), prevBits: s.players[server].prevBits };
  const r = other(server);
  s.players[r] = { ...idlePlayer(recv.x, recv.z, true), prevBits: s.players[r].prevBits };
  s.ball = { ...restBall(newGame ? 0 : s.ball.heat), p: tossPoint(s) };
  s.phase = 'serve';
  s.phaseT = 0;
  s.shotsThisRally = 0;
  s.judgedShot = -1;
}

function tossPoint(s: MatchState): { x: number; y: number; z: number } {
  const p = s.players[s.score.server];
  const towardCentre = p.x > CENTER_X ? -0.45 : 0.45;
  return { x: p.x + towardCentre, y: 1.05, z: p.z - 0.25 };
}

function random(s: MatchState): number {
  const [v, next] = nextRandom(s.rng);
  s.rng = next;
  return v;
}

function movePlayers(s: MatchState, inputs: readonly [number, number]): void {
  for (const side of [0, 1] as const) {
    const pl = s.players[side];
    if (!pl.active) continue;
    const locked = s.phase === 'serve' && s.score.server === side;
    movePlayer(pl, inputs[side], locked, s.ball.p);
  }
  separatePlayers(s.players[0], s.players[1]);
}

function endRally(s: MatchState, winner: Side, reason: RallyEndReason): void {
  s.lastRally = { winner, reason, shots: s.shotsThisRally };
  s.events.push({ type: 'rallyEnd', winner, reason });
  if (s.mode === 'practice') {
    s.practice = { ...s.practice, misses: s.practice.misses + 1, streak: 0 };
    s.phase = 'feed';
    s.phaseT = 0;
    return;
  }
  const out = awardPoint(s.score, winner);
  s.score = out.score;
  s.phaseT = 0;
  if (out.matchWinner !== null) {
    s.events.push({ type: 'game', winner: out.matchWinner }, { type: 'match', winner: out.matchWinner });
    s.phase = 'matchover';
  } else if (out.gameWinner !== null) {
    s.events.push({ type: 'game', winner: out.gameWinner });
    s.phase = 'gameover';
  } else {
    s.phase = 'point';
  }
}

/** Applies a referee call: let replays the rally with the same server and box, stroke awards it to the striker, no let plays on. */
function applyDecision(s: MatchState, inputs: readonly [number, number]): void {
  const d = judgeInterference(s, inputs);
  if (d === null) return;
  s.judgedShot = s.shotsThisRally;
  s.decision = d;
  s.events.push({ type: 'decision', ...d });
  if (d.call === 'stroke') {
    endRally(s, d.striker, 'stroke');
  } else if (d.call === 'let') {
    s.lastRally = null;
    s.lets += 1;
    s.phase = 'point';
    s.phaseT = 0;
  }
}

/** Side that made the mistake loses; in practice the machine is side 1. */
function faultBy(s: MatchState, side: -1 | Side, reason: RallyEndReason): void {
  const loser: Side = side === -1 ? 0 : side;
  endRally(s, other(loser), reason);
}

/** The last hitter's ball touched an out line (or the ceiling) at `at`. */
function lineOut(s: MatchState, wall: Wall | 'ceiling', at: Vec3): void {
  const side: Side = s.ball.lastHitter === -1 ? 0 : s.ball.lastHitter;
  s.events.push({ type: 'out', wall, side, x: at.x, y: at.y, z: at.z });
  faultBy(s, s.ball.lastHitter, 'out');
}

function applyContacts(s: MatchState): void {
  const ball = s.ball;
  const contacts = integrateBall(ball);
  for (const c of contacts) {
    if (s.phase !== 'rally') return;
    switch (c.kind) {
      case 'front': {
        s.events.push({ type: 'wall', wall: 'front', speed: c.speed });
        if (!ball.needFront) break;
        const call = wallCall('front', c.y);
        if (call === 'tin') {
          s.events.push({ type: 'tin', x: c.x, y: c.y });
          faultBy(s, ball.lastHitter, 'tin');
        } else if (call === 'out') {
          lineOut(s, 'front', { x: c.x, y: c.y, z: 0 });
        } else if (ball.serve && (!aboveServiceLine(c.y) || ball.sideBeforeFront)) {
          faultBy(s, ball.lastHitter, 'serveFault');
        } else {
          ball.needFront = false;
          ball.floorBounces = 0;
        }
        break;
      }
      case 'left':
      case 'right':
        s.events.push({ type: 'wall', wall: c.kind, speed: c.speed });
        if (wallCall(c.kind, c.y, c.z) === 'out') lineOut(s, c.kind, { x: c.kind === 'left' ? 0 : COURT_W, y: c.y, z: c.z });
        else if (ball.needFront) ball.sideBeforeFront = true;
        break;
      case 'back':
        s.events.push({ type: 'wall', wall: 'back', speed: c.speed });
        if (wallCall('back', c.y) === 'out') lineOut(s, 'back', { x: c.x, y: c.y, z: COURT_L });
        break;
      case 'ceiling':
        lineOut(s, 'ceiling', { x: ball.p.x, y: ball.p.y, z: ball.p.z });
        break;
      case 'floor': {
        s.events.push({ type: 'floor', x: c.x, z: c.z, speed: c.speed });
        if (ball.needFront) {
          faultBy(s, ball.lastHitter, 'notFront');
          break;
        }
        ball.floorBounces += 1;
        if (ball.serve && ball.floorBounces === 1 && !inServeQuarter(s.score.box, c.x, c.z)) {
          faultBy(s, ball.lastHitter, 'serveFault');
        } else if (ball.floorBounces >= 2) {
          endRally(s, ball.lastHitter === -1 ? 1 : ball.lastHitter, 'double');
        }
        break;
      }
    }
  }
  if (s.phase === 'rally' && ball.p.y <= BALL_RADIUS + 1e-6 && ball.v.y === 0) {
    if (ball.needFront) faultBy(s, ball.lastHitter, 'notFront');
    else endRally(s, ball.lastHitter === -1 ? 1 : ball.lastHitter, 'double');
  }
}

/** Ball inside the normal reach zone (no lunge or dive needed). */
export function inReach(pl: Player, ball: Ball): boolean {
  const dx = ball.p.x - pl.x;
  const dz = ball.p.z - pl.z;
  return dx * dx + dz * dz <= REACH * REACH && ball.p.y >= REACH_MIN_Y && ball.p.y <= REACH_MAX_Y;
}

export function swingOffset(swingT: number): number {
  const o = swingT < SWING_SWEET
    ? (swingT - SWING_SWEET) / (SWING_SWEET - SWING_ACTIVE_FROM)
    : (swingT - SWING_SWEET) / (SWING_ACTIVE_TO - SWING_SWEET);
  return Math.max(-1, Math.min(1, o));
}

export function canHit(s: MatchState, side: Side): boolean {
  const ball = s.ball;
  if (s.phase !== 'rally' || ball.needFront) return false;
  return s.mode === 'practice' || ball.lastHitter !== side;
}

function tryHits(s: MatchState, inputs: readonly [number, number]): void {
  for (const side of [0, 1] as const) {
    const pl = s.players[side];
    if (!pl.active || pl.swingT < SWING_ACTIVE_FROM || pl.swingT > SWING_ACTIVE_TO || pl.swingHit) continue;
    if (!canHit(s, side)) continue;
    const reach = reachFor(pl, s.ball.p);
    if (reach === null) continue;
    commitReach(pl, s.ball.p, reach);
    const bits = inputs[side];
    const shot = shotTypeFor(bits, pl.x);
    const offset = swingOffset(pl.swingT);
    const heat = Math.min(1, s.ball.heat + HEAT_PER_HIT);
    const launch = planShot(shot, s.ball.p, offset, heat);
    pl.swingHit = true;
    s.ball = {
      ...s.ball,
      v: launch.v,
      spin: launch.spin,
      heat,
      lastHitter: side,
      needFront: true,
      floorBounces: 0,
      serve: false,
      sideBeforeFront: false,
      shot,
    };
    s.shotsThisRally += 1;
    if (s.mode === 'practice') {
      const streak = s.practice.streak + 1;
      s.practice = { ...s.practice, hits: s.practice.hits + 1, streak, best: Math.max(s.practice.best, streak) };
    }
    s.events.push({ type: 'hit', side, shot, offset, reach });
    return;
  }
}

function doServe(s: MatchState, bits: number): void {
  const server = s.score.server;
  const pl = s.players[server];
  if (pl.swingT < 0) pl.swingT = 0;
  pl.swingHit = true;
  pl.serving = true;
  pl.reach = 'normal';
  const from = tossPoint(s);
  pl.fore = ballOnForehand(pl, from);
  const heat = Math.min(1, s.ball.heat + HEAT_PER_HIT);
  const launch = planServe(s.score.box, from, serveKindFor(bits), heat);
  s.ball = {
    ...restBall(heat),
    p: from,
    v: launch.v,
    spin: launch.spin,
    lastHitter: server,
    needFront: true,
    serve: true,
    shot: 'serve',
  };
  s.shotsThisRally = 1;
  s.phase = 'rally';
  s.phaseT = 0;
  s.events.push({ type: 'hit', side: server, shot: 'serve', offset: 0, reach: 'normal' });
}

function feed(s: MatchState): void {
  const side = random(s) < 0.5 ? -1 : 1;
  const depth = 6.2 + random(s) * 2.2;
  const from = { x: CENTER_X + side * 0.4, y: 0.9, z: 0.9 };
  const bounce = { x: CENTER_X + side * (0.6 + random(s) * 1.7), y: BALL_RADIUS, z: depth - 1.6 };
  s.ball = { ...restBall(s.ball.heat), p: from, v: solveLaunch(from, bounce, 4.6) };
  s.phase = 'rally';
  s.phaseT = 0;
  s.shotsThisRally = 0;
}

/** Advances the match by one tick. Pure: returns a new state and leaves `state` untouched. */
export function step(state: MatchState, inputs: readonly [number, number]): MatchState {
  const s: MatchState = structuredClone(state);
  s.tick += 1;
  s.phaseT += 1;
  s.events = [];
  movePlayers(s, inputs);

  switch (s.phase) {
    case 'serve': {
      const server = s.score.server;
      const pl = s.players[server];
      s.ball.p = tossPoint(s);
      if (pl.swingT === 0 || s.phaseT >= SERVE_TIMEOUT_TICKS) doServe(s, inputs[server]);
      break;
    }
    case 'rally':
      applyContacts(s);
      if (s.phase === 'rally') applyDecision(s, inputs);
      if (s.phase === 'rally') tryHits(s, inputs);
      break;
    case 'feed':
      if (s.phaseT >= FEED_DELAY_TICKS) feed(s);
      break;
    case 'point':
      if (s.phaseT >= POINT_PAUSE_TICKS) setupServe(s);
      break;
    case 'gameover':
      if (s.phaseT >= GAME_PAUSE_TICKS) setupServe(s, true);
      break;
    case 'matchover':
      break;
  }
  updateAnim(s);
  return s;
}

/** Ends an online match when a player does not come back in time. */
export function forfeitMatch(state: MatchState, winner: Side): MatchState {
  const s: MatchState = structuredClone(state);
  s.score = forfeit(s.score, winner);
  s.phase = 'matchover';
  s.phaseT = 0;
  s.lastRally = { winner, reason: 'forfeit', shots: s.shotsThisRally };
  s.events = [{ type: 'match', winner }];
  return s;
}

export function isOver(state: MatchState): boolean {
  return state.phase === 'matchover';
}
