import {
  COURT_W, DIVE_MAX_Y, DIVE_REACH, LUNGE_MAX_Y, LUNGE_REACH, REACH, REACH_MAX_Y, REACH_MIN_Y,
  SWING_ACTIVE_FROM, SWING_SWEET, TICK_RATE,
} from './constants';
import { T_SPOT } from './court';
import {
  EDGE_BITS, IN_BACK, IN_BOAST, IN_DIVE, IN_DROP, IN_FORWARD, IN_KILL, IN_LEFT, IN_LOB, IN_LUNGE, IN_RBOAST, IN_RIGHT,
  IN_SWING, IN_VARIANT,
} from './input';
import { integrateBall } from './physics';
import { Rng } from './rng';
import { VARIANT_COST } from './shots';
import { staminaMaxOf, topSpeed } from './stamina';
import type { MatchState, Phase, ServeKind, ShotType, Side, Spin, Variant, Vec3 } from './types';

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
  /** 0..1, chance to hold the variant key when momentum covers the cost. */
  variants: number;
  /** 0..1, how strongly a repeated shot or serve shortens the reaction and shifts the waiting spot. */
  read: number;
  /** 0..1, chance to play the clear-away key when standing in the striker's way. */
  clear: number;
  /** 0..1, chance to aim at the court corner farthest from the opponent to make them run. */
  corners: number;
}

/** Below this share of its own maximum stamina the AI may play a lob to buy time. */
export const AI_TIRED_SHARE = 0.35;

export const AI_PROFILES: Record<Difficulty, AiProfile> = {
  easy: {
    reaction: 16, noise: 0.4, duty: 0.7, timingErr: 5.5, tactics: 0.25, variants: 0.05, read: 0.2, clear: 0.25, corners: 0,
  },
  normal: {
    reaction: 12, noise: 0.25, duty: 0.8, timingErr: 3.6, tactics: 0.55, variants: 0.2, read: 0.5, clear: 0.55, corners: 0.5,
  },
  hard: {
    reaction: 8, noise: 0.14, duty: 0.88, timingErr: 2.2, tactics: 0.85, variants: 0.55, read: 0.85, clear: 0.85, corners: 0.85,
  },
};

/**
 * Stand-in for a casual human player in tests and the e2e autopilot: fixed 14-tick (233 ms) reaction,
 * average footwork and timing, mostly plain drives.
 */
export const HUMAN_PROXY: AiProfile = {
  reaction: 14, noise: 0.3, duty: 0.8, timingErr: 4.6, tactics: 0.3, variants: 0.1, read: 0.3, clear: 0.4, corners: 0.2,
};

/** Exactly what a person watching the court can see: positions, the ball's flight, who hit last, bounces. */
export interface CourtView {
  phase: Phase;
  ball: {
    p: Vec3; v: Vec3; spin: Spin; heat: number; lastHitter: -1 | Side; needFront: boolean; floorBounces: number;
    shot: ShotType | null; loose: boolean; variant: Variant | null; serveKind: ServeKind | null;
  };
  /** `topSpeed` is the current top speed in m/s after stamina and play style. */
  me: { x: number; z: number; swinging: boolean; momentum: number; stamina: number; staminaMax: number; topSpeed: number };
  opp: { x: number; z: number; active: boolean; stamina: number; staminaMax: number };
  server: Side;
  practice: boolean;
}

export function viewFor(s: MatchState, side: Side): CourtView {
  const me = s.players[side];
  const opp = s.players[side === 0 ? 1 : 0];
  const b = s.ball;
  return {
    phase: s.phase,
    ball: {
      p: { ...b.p }, v: { ...b.v }, spin: { ...b.spin }, heat: b.heat, lastHitter: b.lastHitter, needFront: b.needFront,
      floorBounces: b.floorBounces, shot: b.shot, loose: b.loose, variant: b.variant, serveKind: b.serveKind,
    },
    me: {
      x: me.x, z: me.z, swinging: me.swingT >= 0, momentum: me.momentum, stamina: me.stamina,
      staminaMax: staminaMaxOf(me.style), topSpeed: topSpeed(me.style, me.stamina),
    },
    opp: { x: opp.x, z: opp.z, active: opp.active, stamina: opp.stamina, staminaMax: staminaMaxOf(opp.style) },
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
  /** Shot key, direction and variant bits for the swing in progress; -1 = not chosen yet. */
  plan: number;
  /** Footwork key (lunge / dive) pressed with the swing. */
  reachKey: number;
  serveAt: number;
  /** Edge-key bits sent last tick: a key is pressed again only after one tick released. */
  lastBits: number;
  /** Opponent's recent shots and serves, newest last. */
  oppShots: ShotType[];
  oppServes: ServeKind[];
  myServes: ServeKind[];
  clearCooldown: number;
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
    plan: -1,
    reachKey: 0,
    serveAt: -1,
    lastBits: 0,
    oppShots: [],
    oppServes: [],
    myServes: [],
    clearCooldown: 0,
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
    const ticksNeeded = (run / view.me.topSpeed) * TICK_RATE + 6;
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

export interface ReachZone {
  radius: number;
  maxY: number;
}

export const NORMAL_ZONE: ReachZone = { radius: REACH, maxY: REACH_MAX_Y };
export const LUNGE_ZONE: ReachZone = { radius: LUNGE_REACH, maxY: LUNGE_MAX_Y };
export const DIVE_ZONE: ReachZone = { radius: DIVE_REACH, maxY: DIVE_MAX_Y };

/** First tick at which the predicted ball enters a reach zone around a fixed position. */
export function ticksUntilReach(view: CourtView, pos: { x: number; z: number }, maxTicks = 60, zone = NORMAL_ZONE): number {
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
    if (dx * dx + dz * dz <= zone.radius * zone.radius && body.p.y >= REACH_MIN_Y && body.p.y <= zone.maxY) return k;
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

const SHORT_SHOTS: readonly ShotType[] = ['drop', 'kill', 'boast', 'rboast', 'bwboast'];

/** Share of `item` among the last `n` entries of `list`. */
function shareOf<T>(list: readonly T[], item: T, n: number): number {
  const recent = list.slice(-n);
  return recent.length === 0 ? 0 : recent.filter((x) => x === item).length / recent.length;
}

function remember<T>(list: T[], item: T): void {
  list.push(item);
  if (list.length > 6) list.shift();
}

/** Where to wait while the opponent plays: the T shifted toward their habitual length, or away when crowding them. */
function waitSpot(view: CourtView, mem: AiMemory): { x: number; z: number } {
  const recent = mem.oppShots.slice(-4);
  const short = recent.length === 0 ? 0 : recent.filter((t) => SHORT_SHOTS.includes(t)).length / recent.length;
  const lean = (short - 0.4) * mem.profile.read;
  const t = { x: T_SPOT.x, z: T_SPOT.z - lean * 1.4 };
  if (!view.opp.active) return t;
  const dx = view.me.x - view.opp.x;
  const dz = view.me.z - view.opp.z;
  const d = Math.hypot(dx, dz);
  if (d >= CLEAR_RADIUS || d < 1e-6) return t;
  return { x: view.me.x + (dx / d) * 1.5, z: view.me.z + (dz / d) * 1.5 };
}

type Pick = readonly [number, number];

function pickWeighted(rng: Rng, options: readonly Pick[]): number {
  const total = options.reduce((a, [, w]) => a + w, 0);
  let r = rng.next() * total;
  for (const [bits, w] of options) {
    r -= w;
    if (r <= 0) return bits;
  }
  return options[options.length - 1][0];
}

/**
 * Corner play: a short ball to the front corner away from a deep opponent, a deep drive or lob to the back corner
 * away from a forward one. Returns -1 when the opponent is not on court.
 */
function cornerShot(view: CourtView, mem: AiMemory): number {
  if (!view.opp.active) return -1;
  const away = view.opp.x < COURT_W / 2 ? IN_RIGHT : IN_LEFT;
  if (view.opp.z > T_SPOT.z) return mem.rng.next() < 0.7 ? IN_DROP | away : IN_BOAST;
  return mem.rng.next() < 0.6 ? IN_SWING | IN_BACK | away : IN_LOB | away;
}

/** Shot key plus direction for this contact. Loose balls are attacked; deep opponents get short balls. */
function chooseShot(view: CourtView, mem: AiMemory, contact: Vec3): number {
  const tired = view.me.stamina < view.me.staminaMax * AI_TIRED_SHARE;
  if (tired && !view.ball.loose && mem.rng.next() < mem.profile.tactics) {
    return IN_LOB | (view.opp.x < COURT_W / 2 ? IN_RIGHT : IN_LEFT);
  }
  if (!view.ball.loose && mem.rng.next() < mem.profile.corners) {
    const corner = cornerShot(view, mem);
    if (corner >= 0) return corner;
  }
  const crossDir = contact.x < COURT_W / 2 ? IN_RIGHT : IN_LEFT;
  const straightDir = contact.x < COURT_W / 2 ? IN_LEFT : IN_RIGHT;
  const tactical = mem.rng.next() < mem.profile.tactics;
  const oppDeep = view.opp.active && view.opp.z > 6.4;
  const oppFront = view.opp.active && view.opp.z < 4.8;
  const frontCourt = contact.z < 5.2;
  const deepCourt = contact.z > 7.6;
  const drive = IN_SWING;
  const cross = IN_SWING | crossDir;
  const backBoast = IN_BOAST | IN_BACK | crossDir;
  let options: readonly Pick[];
  if (tactical && view.ball.loose && !deepCourt) {
    options = [[IN_KILL, 3], [IN_DROP | straightDir, 3], [IN_KILL | crossDir, 1.5], [cross, 1.5], [IN_BOAST, 1]];
  } else if (tactical && oppDeep) {
    options = [[IN_DROP, 3], [IN_DROP | crossDir, 1.2], [IN_BOAST, deepCourt ? 2.2 : 1], [IN_KILL, frontCourt ? 2 : 0.8],
      [IN_RBOAST, frontCourt ? 0.6 : 0.2], [backBoast, deepCourt ? 0.8 : 0], [cross, 1.4], [drive, 1.4]];
  } else if (tactical && oppFront) {
    options = [[IN_LOB, frontCourt ? 3 : 1.6], [IN_LOB | crossDir, 1.2], [drive | IN_BACK, 2.4], [cross, 2.4]];
  } else if (deepCourt) {
    options = [[drive, 3], [cross, 2.4], [IN_LOB, 1.6], [IN_BOAST, 1.4], [backBoast, 0.6], [IN_DROP, 0.6]];
  } else if (frontCourt) {
    options = [[drive, 2], [cross, 1.8], [IN_LOB, 2], [IN_DROP, 1.6], [IN_KILL, 1], [IN_RBOAST, 0.7], [IN_BOAST, 0.5]];
  } else {
    options = [[drive, 3], [cross, 2.6], [IN_DROP, 1.4], [IN_LOB, 1.2], [IN_KILL, 1], [IN_BOAST, 0.9], [IN_RBOAST, 0.3]];
  }
  return pickWeighted(mem.rng, options);
}

const VARIANT_FOR_KEY: Readonly<Record<number, Variant>> = {
  [IN_SWING]: 'slice', [IN_KILL]: 'slice', [IN_DROP]: 'disguise', [IN_LOB]: 'deception', [IN_BOAST]: 'deception',
  [IN_RBOAST]: 'deception',
};

/** Holds the variant key when the profile wants one and momentum covers its cost. */
function maybeVariant(plan: number, view: CourtView, mem: AiMemory, contact: Vec3): number {
  if (mem.rng.next() >= mem.profile.variants) return plan;
  const key = plan & (IN_SWING | IN_DROP | IN_LOB | IN_KILL | IN_BOAST | IN_RBOAST);
  const v = contact.y >= 1.45 && (key === IN_SWING || key === IN_KILL) ? 'smash' : VARIANT_FOR_KEY[key];
  if (v === undefined || view.me.momentum < VARIANT_COST[v]) return plan;
  return plan | IN_VARIANT;
}

const SERVE_KEYS: Readonly<Record<ServeKind, number>> = {
  lob: IN_LOB, hard: IN_SWING, slice: IN_DROP, body: IN_KILL, angle: IN_BOAST,
};

/** Serve choice: all five kinds; smarter profiles avoid repeating the last serve. */
function chooseServe(mem: AiMemory): number {
  const last = mem.myServes[mem.myServes.length - 1];
  const base: [ServeKind, number][] = [['lob', 3], ['hard', 2], ['slice', 1.6], ['body', 1.4], ['angle', 1.2]];
  const weights = base.map(([k, w]) => [k, k === last ? w * (1 - mem.profile.tactics * 0.8) : w] as const);
  const total = weights.reduce((a, [, w]) => a + w, 0);
  let r = mem.rng.next() * total;
  let kind: ServeKind = 'lob';
  for (const [k, w] of weights) {
    r -= w;
    if (r <= 0) {
      kind = k;
      break;
    }
  }
  remember(mem.myServes, kind);
  const side = mem.rng.next();
  const lateral = side < 0.25 ? IN_LEFT : side < 0.5 ? IN_RIGHT : 0;
  const depth = mem.rng.next() < 0.2 ? IN_BACK : 0;
  return SERVE_KEYS[kind] | lateral | depth;
}

/** Releases any edge key that was already down last tick, so every press is a fresh rising edge. */
function emit(mem: AiMemory, bits: number, press: number): number {
  const out = (press & mem.lastBits) !== 0 ? bits & ~press : bits | press;
  mem.lastBits = out & EDGE_BITS;
  return out;
}

/** A new shot to answer: reaction time (longer against disguise, shorter against a repeat) and this shot's errors. */
function startAnswer(view: CourtView, mem: AiMemory): void {
  const b = view.ball;
  const p = mem.profile;
  const repeat = b.serveKind !== null
    ? shareOf(mem.oppServes, b.serveKind, 3)
    : b.shot === null ? 0 : shareOf(mem.oppShots, b.shot, 3);
  if (b.lastHitter >= 0 && !view.practice) {
    if (b.serveKind !== null) remember(mem.oppServes, b.serveKind);
    else if (b.shot !== null) remember(mem.oppShots, b.shot);
  }
  const disguised = b.variant === 'deception' || b.variant === 'disguise';
  const reaction = p.reaction * (1 - 0.45 * p.read * repeat) + (disguised ? 9 : 0);
  mem.reactAt = mem.ticks + Math.round(reaction);
  const n = p.noise * (disguised ? 1.8 : 1);
  mem.aimNoise = { x: mem.rng.range(-n, n), z: mem.rng.range(-n, n) };
  mem.swingErr = Math.round(mem.rng.range(-p.timingErr, p.timingErr));
  mem.plan = -1;
  mem.reachKey = 0;
}

function serveInput(view: CourtView, side: Side, mem: AiMemory): number {
  mem.seenHitter = 2;
  if (view.server !== side) return emit(mem, 0, 0);
  if (mem.serveAt < 0) mem.serveAt = mem.ticks + 35 + Math.floor(mem.rng.next() * 40);
  if (mem.ticks < mem.serveAt) return emit(mem, 0, 0);
  mem.serveAt = -1;
  const serve = chooseServe(mem);
  const key = serve & EDGE_BITS;
  return emit(mem, serve & ~EDGE_BITS, key);
}

function waitInput(view: CourtView, mem: AiMemory): number {
  mem.seenHitter = 2;
  if (mem.clearCooldown > 0) mem.clearCooldown -= 1;
  const crowding = view.opp.active && Math.hypot(view.me.x - view.opp.x, view.me.z - view.opp.z) < CLEAR_RADIUS * 0.8;
  if (crowding && mem.clearCooldown === 0 && mem.rng.next() < mem.profile.clear * 0.1) {
    mem.clearCooldown = 40;
    return emit(mem, 0, IN_LUNGE);
  }
  if (mem.rng.next() > mem.profile.duty) return emit(mem, 0, 0);
  return emit(mem, moveBits(view.me, waitSpot(view, mem), 0.25), 0);
}

/** Lunge or dive key when the ball cannot be reached on foot in time. */
function reachKeyFor(view: CourtView, target: Intercept, swingAt: number): { k: number; key: number } | null {
  const kn = ticksUntilReach(view, view.me, 60, NORMAL_ZONE);
  if (kn >= 0) return { k: kn, key: 0 };
  const dx = target.ball.x - view.me.x;
  const dz = target.ball.z - view.me.z;
  const run = Math.max(0, Math.hypot(dx, dz) - REACH);
  const ticksToRun = (run / view.me.topSpeed) * TICK_RATE;
  const kl = ticksUntilReach(view, view.me, 60, LUNGE_ZONE);
  if (kl >= 0) return kl <= swingAt && ticksToRun > kl ? { k: kl, key: IN_LUNGE } : null;
  const kd = ticksUntilReach(view, view.me, 60, DIVE_ZONE);
  if (kd >= 0 && kd <= swingAt && ticksToRun > kd) return { k: kd, key: IN_DIVE };
  return null;
}

/** One tick of AI input for `side`. Reads only `CourtView` (what a player can see). */
export function aiInput(view: CourtView, side: Side, mem: AiMemory): number {
  mem.ticks += 1;
  if (view.phase === 'serve') return serveInput(view, side, mem);
  mem.serveAt = -1;
  if (view.phase !== 'rally') return emit(mem, 0, 0);

  const ball = view.ball;
  const myTurn = view.practice || ball.lastHitter !== side;
  if (!myTurn) return waitInput(view, mem);

  if (mem.seenHitter !== ball.lastHitter || (view.practice && ball.needFront && !mem.seenNeedFront)) {
    mem.seenHitter = ball.lastHitter;
    startAnswer(view, mem);
  }
  mem.seenNeedFront = ball.needFront;
  if (mem.ticks < mem.reactAt) return emit(mem, 0, 0);

  const target = predictIntercept(view, view.me);
  if (!target) return emit(mem, moveBits(view.me, T_SPOT, 0.3), 0);
  if (mem.plan === -1) {
    // Under pressure (little time to get there) the swing gets less accurate.
    const dx = target.ball.x - view.me.x;
    const dz = target.ball.z - view.me.z;
    const need = (Math.sqrt(dx * dx + dz * dz) / view.me.topSpeed) * TICK_RATE;
    const pressure = Math.max(0, Math.min(1, (need - target.k * 0.5) / Math.max(1, target.k)));
    const extra = pressure * mem.profile.timingErr * 2.2;
    mem.swingErr += Math.round(mem.rng.range(-extra, extra));
    mem.plan = -2;
  }
  if (view.me.swinging) return emit(mem, mem.plan >= 0 ? mem.plan & ~EDGE_BITS : 0, 0);

  const standX = target.ball.x + (target.ball.x < COURT_W / 2 ? 0.5 : -0.5) + mem.aimNoise.x;
  const standZ = target.ball.z + 0.3 + mem.aimNoise.z;
  const move = mem.rng.next() <= mem.profile.duty ? moveBits(view.me, { x: standX, z: standZ }, 0.08) : 0;

  const swingAt = SWING_SWEET + mem.swingErr;
  const reach = reachKeyFor(view, target, swingAt);
  if (reach && reach.k <= swingAt && reach.k >= SWING_ACTIVE_FROM) {
    if (mem.plan < 0) mem.plan = maybeVariant(chooseShot(view, mem, target.ball), view, mem, target.ball);
    mem.reachKey = reach.key;
    return emit(mem, mem.plan & ~EDGE_BITS, (mem.plan & EDGE_BITS) | reach.key);
  }
  return emit(mem, move, 0);
}
