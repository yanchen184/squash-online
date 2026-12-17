import {
  BACK_OUT, BALL_RADIUS, CENTER_X, COURT_L, COURT_W, DT, FEED_DELAY_TICKS, FRONT_OUT, GAME_PAUSE_TICKS,
  PLAYER_ACCEL, PLAYER_RADIUS, PLAYER_SPEED, POINT_PAUSE_TICKS, REACH, REACH_MAX_Y, REACH_MIN_Y,
  SERVE_TIMEOUT_TICKS, SERVICE_LINE, SWING_ACTIVE_FROM, SWING_ACTIVE_TO, SWING_COOLDOWN, SWING_SWEET,
  SWING_TICKS, TIN,
} from './constants';
import { boxCenter, inServeQuarter, other, receiverSpot, sideOutHeight } from './court';
import { IN_BACK, IN_FORWARD, IN_LEFT, IN_RIGHT, IN_SWING } from './input';
import { integrateBall, solveLaunch } from './physics';
import { nextRandom } from './rng';
import { awardPoint, forfeit, newScore } from './scoring';
import { planServe, planShot, serveKindFor, shotTypeFor } from './shots';
import type { Ball, MatchState, Mode, Player, RallyEndReason, Side } from './types';

export interface MatchOptions {
  mode: Mode;
  bestOf: 1 | 3;
  seed: number;
  firstServer?: Side;
}

function idlePlayer(x: number, z: number, active: boolean): Player {
  return { x, z, vx: 0, vz: 0, swingT: -1, cooldown: 0, swingHit: false, prevBits: 0, active };
}

function restBall(): Ball {
  return {
    p: { x: CENTER_X, y: BALL_RADIUS, z: 3 },
    v: { x: 0, y: 0, z: 0 },
    lastHitter: -1,
    needFront: false,
    floorBounces: 0,
    serve: false,
    sideBeforeFront: false,
    shot: null,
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
    practice: { hits: 0, misses: 0, streak: 0, best: 0 },
    events: [],
  };
  if (opts.mode === 'match') setupServe(state);
  return state;
}

function setupServe(s: MatchState): void {
  const server = s.score.server;
  const spot = boxCenter(s.score.box);
  const recv = receiverSpot(s.score.box);
  s.players[server] = { ...idlePlayer(spot.x, spot.z, true), prevBits: s.players[server].prevBits };
  const r = other(server);
  s.players[r] = { ...idlePlayer(recv.x, recv.z, true), prevBits: s.players[r].prevBits };
  s.ball = { ...restBall(), p: tossPoint(s) };
  s.phase = 'serve';
  s.phaseT = 0;
  s.shotsThisRally = 0;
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
    const bits = inputs[side];
    const locked = s.phase === 'serve' && s.score.server === side;
    let dx = ((bits & IN_RIGHT) ? 1 : 0) - ((bits & IN_LEFT) ? 1 : 0);
    let dz = ((bits & IN_BACK) ? 1 : 0) - ((bits & IN_FORWARD) ? 1 : 0);
    if (locked) {
      dx = 0;
      dz = 0;
    }
    const diag = dx !== 0 && dz !== 0 ? Math.SQRT1_2 : 1;
    const speed = PLAYER_SPEED * (pl.swingT >= 0 ? 0.55 : 1) * diag;
    pl.vx += (dx * speed - pl.vx) * PLAYER_ACCEL;
    pl.vz += (dz * speed - pl.vz) * PLAYER_ACCEL;
    pl.x = Math.max(PLAYER_RADIUS, Math.min(COURT_W - PLAYER_RADIUS, pl.x + pl.vx * DT));
    pl.z = Math.max(0.6, Math.min(COURT_L - PLAYER_RADIUS, pl.z + pl.vz * DT));

    const rising = (bits & IN_SWING) !== 0 && (pl.prevBits & IN_SWING) === 0;
    if (pl.swingT >= 0) {
      pl.swingT += 1;
      if (pl.swingT > SWING_TICKS) {
        pl.swingT = -1;
        pl.cooldown = SWING_COOLDOWN;
      }
    } else if (pl.cooldown > 0) {
      pl.cooldown -= 1;
    } else if (rising) {
      pl.swingT = 0;
      pl.swingHit = false;
    }
    pl.prevBits = bits;
  }
  const [a, b] = s.players;
  if (a.active && b.active) {
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const d = Math.sqrt(dx * dx + dz * dz);
    const min = PLAYER_RADIUS * 2;
    if (d < min) {
      const nx = d > 1e-6 ? dx / d : 1;
      const nz = d > 1e-6 ? dz / d : 0;
      const push = (min - d) / 2;
      a.x -= nx * push;
      a.z -= nz * push;
      b.x += nx * push;
      b.z += nz * push;
    }
  }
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

/** Side that made the mistake loses; in practice the machine is side 1. */
function faultBy(s: MatchState, side: -1 | Side, reason: RallyEndReason): void {
  const loser: Side = side === -1 ? 0 : side;
  endRally(s, other(loser), reason);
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
        if (c.y <= TIN + BALL_RADIUS * 0.5) {
          s.events.push({ type: 'tin' });
          faultBy(s, ball.lastHitter, 'tin');
        } else if (c.y >= FRONT_OUT) {
          faultBy(s, ball.lastHitter, 'out');
        } else if (ball.serve && (c.y < SERVICE_LINE || ball.sideBeforeFront)) {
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
        if (c.y >= sideOutHeight(c.z)) faultBy(s, ball.lastHitter, 'out');
        else if (ball.needFront) ball.sideBeforeFront = true;
        break;
      case 'back':
        s.events.push({ type: 'wall', wall: 'back', speed: c.speed });
        if (c.y >= BACK_OUT) faultBy(s, ball.lastHitter, 'out');
        break;
      case 'ceiling':
        faultBy(s, ball.lastHitter, 'out');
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

/** Ball position relative to a player: horizontal distance and height must both be inside the reach zone. */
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
    if (!canHit(s, side) || !inReach(pl, s.ball)) continue;
    const bits = inputs[side];
    const shot = shotTypeFor(bits, pl.x);
    const offset = swingOffset(pl.swingT);
    pl.swingHit = true;
    s.ball = {
      ...s.ball,
      v: planShot(shot, s.ball.p, offset),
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
    s.events.push({ type: 'hit', side, shot, offset });
    return;
  }
}

function doServe(s: MatchState, bits: number): void {
  const server = s.score.server;
  const pl = s.players[server];
  if (pl.swingT < 0) pl.swingT = 0;
  pl.swingHit = true;
  const from = tossPoint(s);
  s.ball = {
    ...restBall(),
    p: from,
    v: planServe(s.score.box, from, serveKindFor(bits)),
    lastHitter: server,
    needFront: true,
    serve: true,
    shot: 'serve',
  };
  s.shotsThisRally = 1;
  s.phase = 'rally';
  s.phaseT = 0;
  s.events.push({ type: 'hit', side: server, shot: 'serve', offset: 0 });
}

function feed(s: MatchState): void {
  const side = random(s) < 0.5 ? -1 : 1;
  const depth = 6.2 + random(s) * 2.2;
  const from = { x: CENTER_X + side * 0.4, y: 0.9, z: 0.9 };
  const bounce = { x: CENTER_X + side * (0.6 + random(s) * 1.7), y: BALL_RADIUS, z: depth - 1.6 };
  s.ball = { ...restBall(), p: from, v: solveLaunch(from, bounce, 4.6) };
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
      if (s.phase === 'rally') tryHits(s, inputs);
      break;
    case 'feed':
      if (s.phaseT >= FEED_DELAY_TICKS) feed(s);
      break;
    case 'point':
      if (s.phaseT >= POINT_PAUSE_TICKS) setupServe(s);
      break;
    case 'gameover':
      if (s.phaseT >= GAME_PAUSE_TICKS) setupServe(s);
      break;
    case 'matchover':
      break;
  }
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
