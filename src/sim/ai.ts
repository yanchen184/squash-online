import { COURT_W, PLAYER_SPEED, REACH, REACH_MAX_Y, REACH_MIN_Y, SWING_ACTIVE_FROM, SWING_SWEET, TICK_RATE } from './constants';
import { T_SPOT } from './court';
import { IN_BACK, IN_FORWARD, IN_LEFT, IN_RIGHT, IN_SWING } from './input';
import { integrateBall } from './physics';
import { Rng } from './rng';
import { BOAST_ZONE } from './shots';
import type { MatchState, Phase, Side, Spin, Vec3 } from './types';


export type Difficulty = 'easy' | 'normal' | 'hard';

export interface AiProfile {
  /** Ticks between the opponent's hit and the AI reacting to it. */
  reaction: number;
  /** Metres of error added to where the AI decides to stand. */
  noise: number;
  /** Fraction of ticks the AI keeps moving; lower = slower footwork. */
  duty: number;
  /** Maximum swing timing error in ticks. */
  timingErr: number;
  /** 0..1, how often the AI picks the tactical shot instead of a random one. */
  tactics: number;
}

export const AI_PROFILES: Record<Difficulty, AiProfile> = {
  easy: { reaction: 16, noise: 0.4, duty: 0.68, timingErr: 6, tactics: 0.2 },
  normal: { reaction: 12, noise: 0.25, duty: 0.78, timingErr: 4.2, tactics: 0.55 },
  hard: { reaction: 8, noise: 0.14, duty: 0.86, timingErr: 3.2, tactics: 0.85 },
};

/**
 * Stand-in for a casual human player in tests and the e2e autopilot: fixed 14-tick (233 ms) reaction,
 * average footwork and timing, mostly plain drives.
 */
export const HUMAN_PROXY: AiProfile = { reaction: 14, noise: 0.3, duty: 0.8, timingErr: 4.6, tactics: 0.3 };

/** Exactly what a person watching the court can see: positions, the ball's flight, who hit last, bounces. */
export interface CourtView {
  phase: Phase;
  ball: { p: Vec3; v: Vec3; spin: Spin; heat: number; lastHitter: -1 | Side; needFront: boolean; floorBounces: number };
  me: { x: number; z: number; swinging: boolean };
  opp: { x: number; z: number; active: boolean };
  server: Side;
  practice: boolean;
}

export function viewFor(s: MatchState, side: Side): CourtView {
  const me = s.players[side];
  const opp = s.players[side === 0 ? 1 : 0];
  return {
    phase: s.phase,
    ball: { p: { ...s.ball.p }, v: { ...s.ball.v }, spin: { ...s.ball.spin }, heat: s.ball.heat, lastHitter: s.ball.lastHitter, needFront: s.ball.needFront, floorBounces: s.ball.floorBounces },
    me: { x: me.x, z: me.z, swinging: me.swingT >= 0 },
    opp: { x: opp.x, z: opp.z, active: opp.active },
    server: s.score.server,
    practice: s.mode === 'practice',
  };
}

export interface AiMemory {
  rng: Rng;
  profile: AiProfile;
  /** Hitter of the shot currently being answered; 2 = none (reset whenever it is not our turn). */
  seenHitter: number;
  seenNeedFront: boolean;
  reactAt: number;
  ticks: number;
  aimNoise: { x: number; z: number };
  swingErr: number;
  dirBits: number;
  pressed: boolean;
  serveAt: number;
}

export function createAi(seed: number, difficulty: Difficulty | AiProfile): AiMemory {
  const profile = typeof difficulty === 'string' ? AI_PROFILES[difficulty] : difficulty;
  return {
    rng: new Rng(seed),
    profile,
    seenHitter: 2,
    seenNeedFront: false,
    reactAt: 0,
    ticks: 0,
    aimNoise: { x: 0, z: 0 },
    swingErr: 0,
    dirBits: 0,
    pressed: false,
    serveAt: -1,
  };
}

export interface Intercept {
  /** Ticks from now until the ball is first inside the reach zone. */
  k: number;
  ball: Vec3;
}

/** Projects the ball forward with the shared physics and returns the first point where it can be played. */
export function predictIntercept(view: CourtView, from: { x: number; z: number }, maxTicks = 150): Intercept | null {
  const body = { p: { ...view.ball.p }, v: { ...view.ball.v }, spin: { ...view.ball.spin }, heat: view.ball.heat };
  let needFront = view.ball.needFront;
  let bounces = view.ball.floorBounces;
  let best: Intercept | null = null;
  let bestScore = Infinity;
  for (let k = 1; k <= maxTicks; k++) {
    for (const c of integrateBall(body)) {
      if (c.kind === 'front') needFront = false;
      else if (c.kind === 'floor' && !needFront) bounces += 1;
    }
    if (bounces >= 2) break;
    if (needFront || body.p.y < 0.3 || body.p.y > 1.45) continue;
    const dx = body.p.x - from.x;
    const dz = body.p.z - from.z;
    const run = Math.max(0, Math.sqrt(dx * dx + dz * dz) - REACH * 0.55);
    const ticksNeeded = (run / PLAYER_SPEED) * TICK_RATE + 6;
    const slack = k - ticksNeeded;
    // Prefer the earliest reachable point after the bounce; otherwise the one that is least late.
    const score = slack >= 0 ? k + (bounces === 0 ? 25 : 0) : 1000 - slack;
    if (score < bestScore) {
      bestScore = score;
      best = { k, ball: { ...body.p } };
    }
  }
  return best;
}

/** First tick at which the predicted ball enters the reach zone around a fixed position. */
export function ticksUntilReach(view: CourtView, pos: { x: number; z: number }, maxTicks = 60): number {
  const body = { p: { ...view.ball.p }, v: { ...view.ball.v }, spin: { ...view.ball.spin }, heat: view.ball.heat };
  let needFront = view.ball.needFront;
  let bounces = view.ball.floorBounces;
  for (let k = 1; k <= maxTicks; k++) {
    for (const c of integrateBall(body)) {
      if (c.kind === 'front') needFront = false;
      else if (c.kind === 'floor' && !needFront) bounces += 1;
    }
    if (bounces >= 2) return -1;
    if (needFront) continue;
    const dx = body.p.x - pos.x;
    const dz = body.p.z - pos.z;
    if (dx * dx + dz * dz <= REACH * REACH && body.p.y >= REACH_MIN_Y && body.p.y <= REACH_MAX_Y) return k;
  }
  return -1;
}

export function moveBits(from: { x: number; z: number }, to: { x: number; z: number }, dead: number): number {
  let bits = 0;
  if (to.x - from.x > dead) bits |= IN_RIGHT;
  else if (from.x - to.x > dead) bits |= IN_LEFT;
  if (to.z - from.z > dead) bits |= IN_BACK;
  else if (from.z - to.z > dead) bits |= IN_FORWARD;
  return bits;
}

/** Opponent closer than this while it is their turn: step away from them instead of walking to the T. */
export const CLEAR_RADIUS = 1.8;

/** Where to walk while the opponent plays: the T, or straight away from the opponent when crowding them. */
function clearSpot(view: CourtView): { x: number; z: number } {
  if (!view.opp.active) return T_SPOT;
  const dx = view.me.x - view.opp.x;
  const dz = view.me.z - view.opp.z;
  const d = Math.hypot(dx, dz);
  if (d >= CLEAR_RADIUS || d < 1e-6) return T_SPOT;
  return { x: view.me.x + (dx / d) * 1.5, z: view.me.z + (dz / d) * 1.5 };
}

function chooseShot(view: CourtView, mem: AiMemory): number {
  const r = mem.rng.next();
  const nearWall = view.me.x < BOAST_ZONE || view.me.x > COURT_W - BOAST_ZONE;
  const tactical = mem.rng.next() < mem.profile.tactics;
  const oppDeep = view.opp.active && view.opp.z > 6.6;
  const oppFront = view.opp.active && view.opp.z < 4.6;
  const crossDir = view.opp.x > COURT_W / 2 ? IN_LEFT : IN_RIGHT;
  if (tactical && oppDeep) {
    if (r < 0.34) return IN_FORWARD; // drop, or boast near a wall
    if (r < 0.55) return crossDir;
    return 0;
  }
  if (tactical && oppFront) {
    if (r < 0.4) return IN_BACK;
    if (r < 0.65) return crossDir;
    return 0;
  }
  if (r < 0.42) return 0;
  if (r < 0.68) return mem.rng.next() < 0.5 ? IN_LEFT : IN_RIGHT;
  if (r < 0.82) return IN_FORWARD;
  if (r < 0.93 || !nearWall) return IN_BACK;
  return IN_FORWARD;
}

/** One tick of AI input for `side`. Reads only `CourtView` (what a player can see). */
export function aiInput(view: CourtView, side: Side, mem: AiMemory): number {
  mem.ticks += 1;
  const swingEdge = () => {
    if (mem.pressed) {
      mem.pressed = false;
      return 0;
    }
    mem.pressed = true;
    return IN_SWING;
  };

  if (view.phase === 'serve') {
    mem.seenHitter = 2;
    if (view.server !== side) return 0;
    if (mem.serveAt < 0) mem.serveAt = mem.ticks + 35 + Math.floor(mem.rng.next() * 40);
    if (mem.ticks >= mem.serveAt) {
      mem.serveAt = -1;
      const r = mem.rng.next();
      const kind = r < 0.62 ? 0 : r < 0.84 ? IN_FORWARD : IN_BACK;
      mem.pressed = false;
      return kind | swingEdge();
    }
    return 0;
  }
  mem.serveAt = -1;
  if (view.phase !== 'rally') {
    mem.pressed = false;
    return 0;
  }

  const ball = view.ball;
  const myTurn = view.practice || ball.lastHitter !== side;
  if (!myTurn) {
    mem.seenHitter = 2;
    mem.pressed = false;
    if (mem.rng.next() > mem.profile.duty) return 0;
    return moveBits(view.me, clearSpot(view), 0.25);
  }

  // A new shot to answer: wait the reaction time, then commit to a plan with this shot's errors.
  const shotKey = ball.lastHitter;
  if (mem.seenHitter !== shotKey || (view.practice && ball.needFront && !mem.seenNeedFront)) {
    mem.seenHitter = shotKey;
    mem.reactAt = mem.ticks + mem.profile.reaction;
    const n = mem.profile.noise;
    mem.aimNoise = { x: mem.rng.range(-n, n), z: mem.rng.range(-n, n) };
    mem.swingErr = Math.round(mem.rng.range(-mem.profile.timingErr, mem.profile.timingErr));
    mem.dirBits = -1;
  }
  mem.seenNeedFront = ball.needFront;
  if (mem.ticks < mem.reactAt) return 0;

  const target = predictIntercept(view, view.me);
  if (!target) return moveBits(view.me, T_SPOT, 0.3);
  if (mem.dirBits === -1) {
    // Under pressure (little time to get there) the swing gets less accurate.
    const dx = target.ball.x - view.me.x;
    const dz = target.ball.z - view.me.z;
    const need = (Math.sqrt(dx * dx + dz * dz) / PLAYER_SPEED) * TICK_RATE;
    const pressure = Math.max(0, Math.min(1, (need - target.k * 0.5) / Math.max(1, target.k)));
    const extra = pressure * mem.profile.timingErr * 2.2;
    mem.swingErr += Math.round(mem.rng.range(-extra, extra));
    mem.dirBits = -2;
  }
  const standX = target.ball.x + (target.ball.x < COURT_W / 2 ? 0.5 : -0.5) + mem.aimNoise.x;
  const standZ = target.ball.z + 0.3 + mem.aimNoise.z;
  let bits = 0;
  if (!view.me.swinging && mem.rng.next() <= mem.profile.duty) bits = moveBits(view.me, { x: standX, z: standZ }, 0.08);

  const k = ticksUntilReach(view, view.me);
  if (k >= 0 && !view.me.swinging && k <= SWING_SWEET + mem.swingErr && k >= SWING_ACTIVE_FROM) {
    if (mem.dirBits < 0) mem.dirBits = chooseShot(view, mem);
    mem.pressed = false;
    return mem.dirBits | swingEdge();
  }
  if (view.me.swinging && mem.dirBits >= 0) return mem.dirBits;
  mem.pressed = false;
  return bits;
}
