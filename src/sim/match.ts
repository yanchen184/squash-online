import {
  LONG_RALLY_FROM, LONG_RALLY_WIN, MOMENTUM_GOOD, MOMENTUM_MAX, MOMENTUM_PERFECT, MOMENTUM_RALLY, MOMENTUM_RALLY_WIN,
  STAMINA_GAME_REGEN, STAMINA_SPENT,
  BALL_RADIUS, CENTER_X, COURT_L, COURT_W, FEED_DELAY_TICKS, GAME_PAUSE_TICKS, HEAT_PER_HIT,
  POINT_PAUSE_TICKS, REACH, REACH_MAX_Y, REACH_MIN_Y, SERVE_TIMEOUT_TICKS, SWING_ACTIVE_FROM,
  SWING_ACTIVE_TO, SWING_SWEET,
} from './constants';
import { updateAnim } from './anim';
import { AUTO_REACT_TICKS, autoTarget } from './autochase';
import { aboveServiceLine, boxCenter, inServeQuarter, other, receiverSpot, wallCall, type Wall } from './court';
import { judgeInterference } from './interference';
import { IN_AUTO } from './input';
import { integrateBall, solveLaunch } from './physics';
import { nextRandom } from './rng';
import { scatterIn, spreadRadius, wobbleOf } from './accuracy';
import { allowedReach, ballOnForehand, commitReach, idlePlayer, movePlayer, separatePlayers, speedOf, splitStep } from './player';
import { hitWeight, restStaminaGain, shotStaminaCost, staminaMaxOf, staminaWindow } from './stamina';
import { awardPoint, forfeit, newScore } from './scoring';
import {
  OVERHEAD_Y, PERFECT_WINDOW, VARIANT_COST, loosen, placementFactor, planServe, planShot, qualityOf, serveKindFor,
  shotTypeFor, variantFor,
} from './shots';
import type { Ball, MatchState, Mode, Player, PlayStyle, Quality, RallyEndReason, Side, Vec3 } from './types';

export interface MatchOptions {
  mode: Mode;
  bestOf: 1 | 3;
  seed: number;
  firstServer?: Side;
  /** Play style of side 0 and side 1; both all-round when omitted. */
  styles?: readonly [PlayStyle, PlayStyle];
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
    variant: null,
    loose: false,
    serveKind: null,
    strike: null,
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
    players: [
      idlePlayer(CENTER_X, 6.2, true, opts.styles?.[0]),
      idlePlayer(CENTER_X, -3, opts.mode === 'match', opts.styles?.[1]),
    ],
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
  const sp = s.players[server];
  s.players[server] = carryOver(idlePlayer(spot.x, spot.z, true, sp.style), sp, newGame);
  const r = other(server);
  const rp = s.players[r];
  s.players[r] = carryOver(idlePlayer(recv.x, recv.z, true, rp.style), rp, newGame);
  s.ball = { ...restBall(newGame ? 0 : s.ball.heat), p: tossPoint(s) };
  s.phase = 'serve';
  s.phaseT = 0;
  s.shotsThisRally = 0;
  s.judgedShot = -1;
}

/** Input edge state, stamina and momentum carry over between rallies; a new game gives back STAMINA_GAME_REGEN. */
function carryOver(fresh: Player, prev: Player, newGame: boolean): Player {
  return {
    ...fresh,
    prevBits: prev.prevBits,
    stamina: newGame ? Math.min(staminaMaxOf(prev.style), prev.stamina + STAMINA_GAME_REGEN) : prev.stamina,
    momentum: prev.momentum,
  };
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
  const rally = s.phase === 'rally';
  for (const side of [0, 1] as const) {
    const pl = s.players[side];
    if (!pl.active) continue;
    const locked = s.phase === 'serve' && s.score.server === side;
    const opp = s.players[other(side)];
    const myTurn = !rally || s.mode === 'practice' || s.ball.lastHitter !== side;
    const wantsAuto = (inputs[side] & IN_AUTO) !== 0 && !pl.autoOff && pl.autoWait <= 1;
    const cleared = movePlayer(pl, inputs[side], locked, s.ball.p, {
      myTurn,
      opp: opp.active ? { x: opp.x, z: opp.z } : null,
      rally,
      auto: wantsAuto ? autoTarget(s, side) : null,
    });
    if (cleared) s.events.push({ type: 'clear', side });
    if (!rally) pl.stamina = Math.min(staminaMaxOf(pl.style), pl.stamina + restStaminaGain(pl.style, pl.stamina));
  }
  const touch = separatePlayers(s.players[0], s.players[1]);
  if (touch === 'hard') s.events.push({ type: 'collide', hard: true });
}

/** A new ball is in play: auto-chase may run again for both players. */
function rearmAuto(s: MatchState): void {
  for (const pl of s.players) {
    pl.autoOff = false;
    pl.autoWait = AUTO_REACT_TICKS;
  }
}

function addMomentum(pl: Player, n: number): void {
  pl.momentum = Math.max(0, Math.min(MOMENTUM_MAX, pl.momentum + n));
}

function endRally(s: MatchState, winner: Side, reason: RallyEndReason): void {
  s.lastRally = { winner, reason, shots: s.shotsThisRally };
  if (s.shotsThisRally >= LONG_RALLY_WIN) addMomentum(s.players[winner], MOMENTUM_RALLY_WIN);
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

/** Perfect-zone half-width for this contact: shot type, placement (tight / corner) and leg strength. */
export function timingWindow(type: Parameters<typeof planShot>[0], ball: Vec3, stamina: number): number {
  return PERFECT_WINDOW[type] * placementFactor(ball) * staminaWindow(stamina);
}

/** Stretched (lunge, dive, spent) returns are looser even with good timing. Running widens the landing circle instead. */
function stretched(q: Quality, pl: Player): Quality {
  if (pl.reach === 'dive') return 'loose';
  let out = q;
  if (pl.reach === 'lunge') out = loosen(out);
  if (pl.stamina < STAMINA_SPENT) out = loosen(out);
  return out;
}

function tryHits(s: MatchState, inputs: readonly [number, number]): void {
  for (const side of [0, 1] as const) {
    const pl = s.players[side];
    if (!pl.active || pl.swingT < SWING_ACTIVE_FROM || pl.swingT > SWING_ACTIVE_TO || pl.swingHit) continue;
    if (!canHit(s, side)) continue;
    const bits = inputs[side];
    const reach = allowedReach(pl, s.ball.p, bits);
    if (reach === null) continue;
    const speed = speedOf(pl);
    const contact = { ...s.ball.p };
    const shot = shotTypeFor(pl.key, bits, contact, pl.z);
    const distance = Math.hypot(contact.x - pl.x, contact.z - pl.z);
    commitReach(pl, contact, reach);
    const offset = swingOffset(pl.swingT);
    const window = timingWindow(shot, contact, pl.stamina);
    const quality = stretched(qualityOf(offset, window), pl);
    const volley = s.ball.floorBounces === 0 && s.mode === 'match';
    const overhead = contact.y >= OVERHEAD_Y;
    let variant = pl.variantHeld ? variantFor(shot, overhead) : null;
    let denied = false;
    if (variant !== null && pl.momentum < VARIANT_COST[variant]) {
      variant = null;
      denied = true;
    }
    if (variant !== null) addMomentum(pl, -VARIANT_COST[variant]);
    pl.stamina = Math.max(0, pl.stamina - shotStaminaCost(pl.style, hitWeight(shot, overhead, variant)));
    addMomentum(pl, quality === 'perfect' ? MOMENTUM_PERFECT : quality === 'good' ? MOMENTUM_GOOD : 0);
    if (s.shotsThisRally >= LONG_RALLY_FROM) addMomentum(pl, MOMENTUM_RALLY);
    const heat = Math.min(1, s.ball.heat + HEAT_PER_HIT);
    const spread = spreadRadius({ style: pl.style, stamina: pl.stamina, offset, distance, reach, wobble: wobbleOf(bits), speed });
    const point = scatterIn(spread, random(s), random(s));
    const scatter = shot === 'boast' || shot === 'rboast' ? { dx: 0, dz: point.dz } : point;
    const launch = planShot(shot, contact, offset, heat, { quality, bits, variant, scatter });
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
      variant,
      loose: quality === 'loose',
      serveKind: null,
      strike: { contact, offset, quality, bits, spread, scatter },
    };
    s.shotsThisRally += 1;
    rearmAuto(s);
    if (s.mode === 'practice') {
      const streak = s.practice.streak + 1;
      s.practice = { ...s.practice, hits: s.practice.hits + 1, streak, best: Math.max(s.practice.best, streak) };
    } else {
      splitStep(s.players[other(side)]);
    }
    s.events.push({ type: 'hit', side, shot, offset, reach, quality, window, variant, denied, volley, overhead, spread, scatter });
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
  const kind = pl.swingT === 0 ? serveKindFor(pl.key) : 'lob';
  const launch = planServe(s.score.box, from, kind, heat, bits);
  s.ball = {
    ...restBall(heat),
    p: from,
    v: launch.v,
    spin: launch.spin,
    lastHitter: server,
    needFront: true,
    serve: true,
    shot: 'serve',
    serveKind: kind,
  };
  s.shotsThisRally = 1;
  s.phase = 'rally';
  s.phaseT = 0;
  rearmAuto(s);
  splitStep(s.players[other(server)]);
  s.events.push({
    type: 'hit', side: server, shot: 'serve', offset: 0, reach: 'normal', quality: 'good', window: 1,
    variant: null, denied: false, volley: false, overhead: false, serveKind: kind,
  });
}

function feed(s: MatchState): void {
  const side = random(s) < 0.5 ? -1 : 1;
  const depth = 6.2 + random(s) * 2.2;
  const from = { x: CENTER_X + side * 0.4, y: 0.9, z: 0.9 };
  const bounce = { x: CENTER_X + side * (0.6 + random(s) * 1.7), y: BALL_RADIUS, z: depth - 1.6 };
  s.ball = { ...restBall(s.ball.heat), p: from, v: solveLaunch(from, bounce, 4.6) };
  rearmAuto(s);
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
