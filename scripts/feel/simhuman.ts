import { aiInput, createAi, predictIntercept, viewFor, type Difficulty } from '../../src/sim/ai';
import {
  CENTER_X, DIVE_MAX_Y, DIVE_REACH, LUNGE_MAX_Y, LUNGE_REACH, REACH_MIN_Y, SHORT_LINE, SWING_SWEET, TICK_RATE,
} from '../../src/sim/constants';
import { T_SPOT } from '../../src/sim/court';
import { createMatch, step } from '../../src/sim/match';
import { runShare } from '../../src/sim/accuracy';
import { speedOf } from '../../src/sim/player';
import { replayContact } from './replay';
import { Rng } from '../../src/sim/rng';
import type { ShotKey } from '../../src/sim/input';
import type { MatchState, Side } from '../../src/sim/types';
import { SimpleControls, type FloorScene, type SimpleView } from '../../src/game/simple';
import { PullLog } from '../../src/game/pulllog';
import { ticksToContact } from '../../src/game/aim';
import { DEFAULT_TUNE, lengthCurve, type PullTune } from '../../src/game/pulltune';
import { speedForPower, type Pull, type PullShot } from '../../src/game/pull';
import type { PullView } from '../../src/game/pullview';

/** Pull radius used by the simulated phone (px). */
const RADIUS = 120;

/** How a simulated person plays simple mode: all times in ticks, angles in degrees. */
export interface HumanModel {
  /** Reaction to a new opponent shot, uniform in [min, max] ticks. */
  reaction: [number, number];
  /** Pull direction error, uniform ±deg. */
  angleErr: number;
  /** Pull speed error, ± share of the intended speed. */
  speedJitter: number;
  /** Pull length error, ± share of the intended length on screen. */
  lengthJitter: number;
  /** Release timing error, uniform ±ticks around the moment the ball reaches the sweet spot. */
  timingErr: number;
  /** Error of a floor tap, ± metres on each axis. */
  tapErr: number;
  /** Wobble level of the pull path (0..3), uniform integer in [min, max]. */
  wobble: [number, number];
}

/** Novice: 200–350 ms reaction, ±15° aim, ±20 % speed, ±20 % length, ±150 ms release timing, ±0.3 m taps. */
export const NOVICE_HUMAN: HumanModel = {
  reaction: [12, 21], angleErr: 15, speedJitter: 0.2, lengthJitter: 0.2, timingErr: 9, tapErr: 0.3, wobble: [0, 2],
};

/** Expert: half the novice's errors and a 150 ms reaction. */
export const EXPERT_HUMAN: HumanModel = {
  reaction: [9, 9], angleErr: 7.5, speedJitter: 0.1, lengthJitter: 0.1, timingErr: 4.5, tapErr: 0.15, wobble: [0, 1],
};

export const CASUAL_HUMAN = NOVICE_HUMAN;

/** A person with perfect timing and footwork: isolates the preview's own error from the player's. */
export const STEADY_HUMAN: HumanModel = { reaction: [12, 12], angleErr: 0, speedJitter: 0, lengthJitter: 0, timingErr: 0, tapErr: 0, wobble: [0, 0] };

/**
 * Why the simulated player lost a point: never got within reach of the ball, swung before or after it passed,
 * hit the tin, hit it out (or not to the front wall), served a fault, anything else (decisions).
 */
export type MissReason = 'unreached' | 'late' | 'early' | 'tin' | 'out' | 'serveFault' | 'other';

export const MISS_REASONS: readonly MissReason[] = ['unreached', 'late', 'early', 'tin', 'out', 'serveFault', 'other'];

export const SHOT_KEYS: readonly ShotKey[] = ['drive', 'lob', 'drop', 'kill', 'boast', 'rboast'];

/** What the person means to play: a shot key, or a back-wall boast (a pull back toward themselves). */
export type IntentKey = ShotKey | 'backwall';
export const INTENT_KEYS: readonly IntentKey[] = [...SHOT_KEYS, 'backwall'];

/** Released pulls of one intended shot: how many, how many the pull mapped to that shot, how many made contact, how many were legal returns. */
export interface IntentStats {
  released: number;
  mapped: number;
  contact: number;
  legal: number;
}

export interface Landing {
  readonly intent: IntentKey;
  readonly x: number;
  readonly z: number;
  /** Preview shown at release; null when the preview had no landing. */
  readonly preview: { x: number; z: number } | null;
  /** Contact quality: perfect, good or loose. */
  readonly result: string;
}

export interface HumanReport {
  points: number;
  /** Share of the opponent's live balls the simulated player returned legally. */
  returnRate: number;
  /** Mean shots per finished point, serve included. */
  avgShots: number;
  /** Points lost by the simulated player, by cause. */
  misses: Record<MissReason, number>;
  pointsWon: number;
  /** Mean ticks a release was held back by the pre-pull buffer. */
  avgWaited: number;
  /** Release to the first swing after it, minus buffered ticks, for releases with the player ready: mean and max in ticks; unswung counts those releases that never swung while the rally went on. */
  swingLag: { mean: number; max: number; n: number; unswung: number };
  /** Per intended shot. */
  intents: Record<IntentKey, IntentStats>;
  /** Returned shots that bounced after the front wall. */
  landings: Landing[];
  /** Landing preview at release against where the ball really bounced. */
  landingErrors: LandingError[];
  /** Own rally contacts by footwork at contact: standing (under STILL_SHARE of top speed) or running (MOVING_SHARE and up). */
  byFootwork: Record<Footwork, Tally>;
  /** Own rally contacts by |swing offset| bucket (TIMING_BUCKETS upper bounds). */
  byTiming: Tally[];
  /** Same contacts replayed planted and at a full sideways sprint (only with `paired`). */
  paired: Record<Footwork, Tally>;
}

/** Contacts that became legal returns (ok) and ones the player put in the tin or out (bad). */
export interface Tally { ok: number; bad: number }
export type Footwork = 'still' | 'moving';
/** Speed share of top speed under which a contact counts as standing, and from which it counts as running. */
export const STILL_SHARE = 0.2;
export const MOVING_SHARE = 0.5;
/** Upper bounds of the |offset| buckets: perfect zone, a bit off, well off. */
export const TIMING_BUCKETS = [0.25, 0.6, 1.01] as const;

export function tallyRate(t: Tally): number {
  return t.ok / Math.max(1, t.ok + t.bad);
}

export interface LandingError {
  /** How far (m) the bounce fell outside the accuracy circle drawn around the preview centre. */
  readonly metres: number;
  /** Bounce against the preview centre. */
  readonly offCentre: number;
  /** Radius of the accuracy circle for that hit. */
  readonly spread: number;
  readonly result: string;
}

export interface HumanRunOptions {
  points: number;
  opponent: Difficulty;
  tune?: PullTune;
  snap?: number;
  model?: HumanModel;
  seed?: number;
  /** Share of each intended shot; defaults to INTENT_MIX. */
  mix?: readonly [IntentKey, number][];
  /** Replays each own rally contact planted and running to fill `paired`. */
  paired?: boolean;
}

const stubScene: FloorScene = { floorAt: () => null, setMoveTarget: () => {}, setAimTarget: () => {} };
const stubArrow = { show: () => {}, hide: () => {} } as unknown as PullView;

/** Screen pull for a court angle (deg, 0 = straight at the front wall), a length in px and a speed in radii/s. */
function pullOf(angleDeg: number, lengthPx: number, speedR: number, wobble = 0): Pull {
  const a = (angleDeg * Math.PI) / 180;
  return { dx: Math.sin(a) * lengthPx, dy: -Math.cos(a) * lengthPx, speed: speedR * RADIUS, wobble };
}

/** Pull length in px that gives `length` (0..1) through the tune's length curve. */
function pxForLength(length: number, tune: PullTune): number {
  let lo = 0;
  let hi = RADIUS;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    if (lengthCurve(mid, RADIUS, tune) < length) lo = mid;
    else hi = mid;
  }
  return hi;
}

/** Intended length and power of each shot: the middle of its band under the default tune. */
const INTENT_SHAPE: Record<IntentKey, { length: number; power: number }> = {
  drive: { length: 0.58, power: 0.57 },
  lob: { length: 0.92, power: 0.5 },
  drop: { length: 0.2, power: 0.08 },
  kill: { length: 0.92, power: 0.88 },
  boast: { length: 0.58, power: 0.57 },
  rboast: { length: 0.58, power: 0.57 },
  backwall: { length: 0.58, power: 0.57 },
};

/** Share of each intended shot; drives and lobs aim cross court about half the time. */
export const INTENT_MIX: readonly [IntentKey, number][] = [['drive', 0.4], ['lob', 0.15], ['drop', 0.15], ['kill', 0.1], ['boast', 0.1], ['rboast', 0.1]];

/** Wall shots only: side-wall boasts, reverse boasts and back-wall boasts. */
export const WALL_MIX: readonly [IntentKey, number][] = [['boast', 1 / 3], ['rboast', 1 / 3], ['backwall', 1 / 3]];

/** Intended shot from `mix`; a back-wall boast needs the ball behind the short line, otherwise the person plays a side-wall boast. */
function pickIntent(rng: Rng, mix: readonly [IntentKey, number][], ballZ: number): IntentKey {
  const total = mix.reduce((a, [, w]) => a + w, 0);
  let r = rng.next() * total;
  for (const [key, share] of mix) {
    if (r < share) return key === 'backwall' && ballZ < SHORT_LINE ? 'boast' : key;
    r -= share;
  }
  return mix[mix.length - 1][0];
}

/** Court angle the person means for a shot with the ball at `ballX`. */
function intentAngle(key: IntentKey, ballX: number, rng: Rng): number {
  const towardFar = ballX < CENTER_X ? 1 : -1;
  switch (key) {
    case 'backwall': return rng.next() < 0.5 ? 180 : towardFar * 150;
    case 'boast': return -towardFar * 80;
    case 'rboast': return towardFar * 80;
    case 'drive':
    case 'lob': return rng.next() < 0.5 ? 0 : towardFar * 35;
    default: return 0;
  }
}

/**
 * The pull a person makes for an intended shot: the canonical pull plus their aim, speed and length error.
 * The canonical pull is fixed in px and px/s (the default tune's band middles), so runs under other tunes compare the same hand.
 */
export function intendedPull(key: IntentKey, ballX: number, model: HumanModel, rng: Rng): Pull {
  const shape = INTENT_SHAPE[key];
  const angle = intentAngle(key, ballX, rng) + rng.range(-model.angleErr, model.angleErr);
  const px = pxForLength(shape.length, DEFAULT_TUNE) * (1 + rng.range(-model.lengthJitter, model.lengthJitter));
  const speed = speedForPower(shape.power, DEFAULT_TUNE) * (1 + rng.range(-model.speedJitter, model.speedJitter));
  const wobble = Math.floor(rng.range(model.wobble[0], model.wobble[1] + 1 - 1e-9));
  return pullOf(angle, Math.min(RADIUS * 1.2, px), Math.max(0, speed), wobble);
}

/** True when the ball is somewhere a lunge or a dive could still meet it from the player. */
function inRescueReach(s: MatchState, me: Side): boolean {
  const pl = s.players[me];
  const b = s.ball.p;
  const d = Math.hypot(b.x - pl.x, b.z - pl.z);
  return (d <= LUNGE_REACH && b.y >= REACH_MIN_Y && b.y <= LUNGE_MAX_Y) || (d <= DIVE_REACH && b.y <= DIVE_MAX_Y);
}

function emptyIntents(): Record<IntentKey, IntentStats> {
  const out = {} as Record<IntentKey, IntentStats>;
  for (const k of INTENT_KEYS) out[k] = { released: 0, mapped: 0, contact: 0, legal: 0 };
  return out;
}

/** State of the simulated person over one of their turns. */
interface Turn {
  shot: number;
  reactAt: number;
  nextTap: number;
  releaseErr: number;
  released: boolean;
  swungAt: number;
  /** First and last ticks the ball was within lunge or dive reach. */
  reachFrom: number;
  reachTo: number;
}

interface Pending {
  intent: IntentKey;
  shot: PullShot;
  at: number;
  /** True when the player could swing at once on release. */
  ready: boolean;
  preview: { x: number; z: number } | null;
  /** Set on the first swing after this release. */
  swung: boolean;
}

/** A shot of the simulated player in flight. */
interface Flight {
  intent: IntentKey | null;
  preview: { x: number; z: number } | null;
  result: string;
  front: boolean;
  spread: number;
  footwork: Footwork | null;
  timing: number;
}

/**
 * Plays `points` finished points with SimpleControls driven by a simulated person on side 0
 * against the AI on side 1, through the same per-tick input path the browser uses.
 */
export function playHuman(o: HumanRunOptions): HumanReport {
  const model = o.model ?? NOVICE_HUMAN;
  const tune = o.tune ?? DEFAULT_TUNE;
  const seed = o.seed ?? 11;
  const me: Side = 0;
  let s: MatchState = createMatch({ mode: 'match', bestOf: 3, seed });
  const ai = createAi(seed * 17 + 5, o.opponent);
  const rng = new Rng(seed * 101 + 3);
  const log = new PullLog(false);
  const view: { current: SimpleView } = { current: { s, me } };
  const controls = new SimpleControls({} as HTMLElement, stubScene, stubArrow, {
    view: () => view.current, canTap: () => true, canPull: () => true, radius: () => RADIUS,
    tune: () => tune, snap: () => o.snap ?? 1, log,
  });

  const misses = Object.fromEntries(MISS_REASONS.map((r) => [r, 0])) as Record<MissReason, number>;
  const intents = emptyIntents();
  const landings: Landing[] = [];
  const landingErrors: LandingError[] = [];
  const byFootwork: Record<Footwork, Tally> = { still: { ok: 0, bad: 0 }, moving: { ok: 0, bad: 0 } };
  const byTiming: Tally[] = TIMING_BUCKETS.map(() => ({ ok: 0, bad: 0 }));
  const paired: Record<Footwork, Tally> = { still: { ok: 0, bad: 0 }, moving: { ok: 0, bad: 0 } };
  const tally = (f: Flight, ok: boolean): void => {
    const key = ok ? 'ok' : 'bad';
    if (f.footwork) byFootwork[f.footwork][key] += 1;
    if (f.timing >= 0) byTiming[f.timing][key] += 1;
    f.footwork = null;
    f.timing = -1;
  };
  const lags: number[] = [];
  let readyReleases = 0;
  let points = 0;
  let won = 0;
  let shots = 0;
  let legalReturns = 0;
  let turnLosses = 0;
  let turn: Turn | null = null;
  /** After its own shot the person taps the T once, a reaction time later, to recover and rest. */
  let recover: { shot: number; at: number } | null = null;
  let serveAt = -1;
  let serveReleased = false;
  let tick = 0;
  let guard = 0;
  /** The person's last release of a rally shot, until the sim says it made contact. */
  const cur: { pending: Pending | null } = { pending: null };
  let flight: Flight | null = null;

  const release = (pull: Pull, intent: IntentKey | null): void => {
    const pl = s.players[me];
    const ready = pl.swingT < 0 && pl.cooldown === 0;
    const shot = controls.release(pull);
    const record = log.all()[log.all().length - 1];
    if (intent) {
      intents[intent].released += 1;
      if (intent === 'backwall' ? shot.back : shot.key === intent && !shot.back) intents[intent].mapped += 1;
      cur.pending = { intent, shot, at: tick, ready, preview: record?.preview ?? null, swung: false };
      if (ready) readyReleases += 1;
    }
  };

  while (points < o.points && guard++ < o.points * 4000) {
    tick += 1;
    view.current = { s, me };
    const pl = s.players[me];
    if (s.phase === 'serve' && s.score.server === me) {
      if (serveAt < 0) serveAt = tick + Math.round(rng.range(30, 70));
      if (tick === serveAt && !serveReleased) {
        release(pullOf(rng.range(-model.angleErr, model.angleErr), rng.range(0.5, 1) * RADIUS, rng.range(3, 7)), null);
        serveReleased = true;
      }
    } else if (s.phase === 'rally' && s.ball.lastHitter !== me) {
      if (!turn || turn.shot !== s.shotsThisRally) {
        const reactAt = tick + Math.round(rng.range(model.reaction[0], model.reaction[1]));
        turn = {
          shot: s.shotsThisRally, reactAt, nextTap: reactAt, releaseErr: Math.round(rng.range(-model.timingErr, model.timingErr)),
          released: false, swungAt: -1, reachFrom: -1, reachTo: -1,
        };
      }
      if (inRescueReach(s, me)) {
        if (turn.reachFrom < 0) turn.reachFrom = tick;
        turn.reachTo = tick;
      }
      if (tick >= turn.reactAt) {
        const target = predictIntercept(viewFor(s, me), pl);
        if (target && tick >= turn.nextTap) {
          const side = target.ball.x < CENTER_X ? 0.5 : -0.5;
          controls.moveTo({
            x: target.ball.x + side + rng.range(-model.tapErr, model.tapErr),
            z: target.ball.z + 0.3 + rng.range(-model.tapErr, model.tapErr),
          });
          turn.nextTap = tick + 24;
        }
        const contact = ticksToContact(s, me);
        const arriving = contact >= 0 ? contact : target?.k ?? -1;
        if (arriving >= 0 && !turn.released && arriving - SWING_SWEET <= turn.releaseErr) {
          const intent = pickIntent(rng, o.mix ?? INTENT_MIX, s.ball.p.z);
          release(intendedPull(intent, s.ball.p.x, model, rng), intent);
          turn.released = true;
        }
      }
    } else if (s.phase === 'rally' && s.ball.lastHitter === me) {
      if (!recover || recover.shot !== s.shotsThisRally) {
        recover = { shot: s.shotsThisRally, at: tick + Math.round(rng.range(model.reaction[0], model.reaction[1])) };
      }
      if (tick === recover.at) controls.moveTo({ x: T_SPOT.x + rng.range(-model.tapErr, model.tapErr), z: T_SPOT.z + rng.range(-model.tapErr, model.tapErr) });
    }
    if (s.phase !== 'serve') {
      serveAt = -1;
      serveReleased = false;
    }

    const inputs: [number, number] = [controls.read(), aiInput(viewFor(s, 1), 1, ai)];
    const before = s;
    s = step(s, inputs);

    const swingStarted = before.players[me].swingT < 0 && s.players[me].swingT >= 0;
    if (swingStarted && turn && before.phase === 'rally') turn.swungAt = tick;
    const p = cur.pending;
    if (swingStarted && p && !p.swung) {
      p.swung = true;
      const record = log.all()[log.all().length - 1];
      if (p.ready) lags.push(tick - p.at - (record?.waited ?? 0));
    }

    for (const e of s.events) {
      if (e.type === 'hit' && e.side === me && !e.serveKind) {
        if (p) intents[p.intent].contact += 1;
        const share = runShare(before.players[me].style, speedOf(before.players[me]));
        if (o.paired) {
          const still = replayContact(before, inputs, me, 0);
          const moving = replayContact(before, inputs, me, 1);
          if (still && moving && still.share < STILL_SHARE && moving.share >= MOVING_SHARE) {
            paired.still[still.legal ? 'ok' : 'bad'] += 1;
            paired.moving[moving.legal ? 'ok' : 'bad'] += 1;
          }
        }
        flight = {
          intent: p?.intent ?? null, preview: p?.preview ?? null, result: e.quality, front: false,
          spread: e.spread ?? 0,
          footwork: share < STILL_SHARE ? 'still' : share >= MOVING_SHARE ? 'moving' : null,
          timing: TIMING_BUCKETS.findIndex((b) => Math.abs(e.offset) < b),
        };
        cur.pending = null;
      } else if (e.type === 'hit') {
        if (flight && e.side !== me) legal(flight);
        flight = null;
        if (e.side === me) cur.pending = null;
      }
      if (flight && e.type === 'wall' && e.wall === 'front') flight.front = true;
      if (flight && e.type === 'floor' && flight.front) {
        if (flight.intent) landings.push({ intent: flight.intent, x: e.x, z: e.z, preview: flight.preview, result: flight.result });
        if (flight.preview) {
          landingErrors.push({
            metres: Math.max(0, Math.hypot(e.x - flight.preview.x, e.z - flight.preview.z) - flight.spread),
            offCentre: Math.hypot(e.x - flight.preview.x, e.z - flight.preview.z),
            spread: flight.spread,
            result: flight.result,
          });
        }
        legal(flight);
        flight = null;
      }
      if (e.type !== 'rallyEnd') continue;
      points += 1;
      shots += s.lastRally?.shots ?? 0;
      const myFlight = flight;
      flight = null;
      if (cur.pending?.ready && !cur.pending.swung) readyReleases -= 1;
      cur.pending = null;
      const t = turn;
      turn = null;
      if (e.winner === me) {
        if (myFlight) legal(myFlight);
        won += 1;
        continue;
      }
      const lastByMe = before.ball.lastHitter === me;
      if (e.reason === 'serveFault') misses.serveFault += 1;
      else if ((e.reason === 'tin' || e.reason === 'out' || e.reason === 'notFront') && lastByMe) {
        misses[e.reason === 'tin' ? 'tin' : 'out'] += 1;
        if (myFlight) tally(myFlight, false);
        if ((s.lastRally?.shots ?? 0) > 1) turnLosses += 1;
      } else if (e.reason === 'double' && t) {
        turnLosses += 1;
        misses[timingMiss(t)] += 1;
      } else misses.other += 1;
    }
    if (s.phase === 'matchover') s = { ...createMatch({ mode: 'match', bestOf: 3, seed: s.rng }), rng: s.rng };
  }

  function legal(f: Flight): void {
    if (f.intent) intents[f.intent].legal += 1;
    legalReturns += 1;
    tally(f, true);
    f.intent = null;
  }

  const swings = log.all().filter((r) => r.result !== 'pending');
  return {
    points,
    returnRate: legalReturns / Math.max(1, legalReturns + turnLosses),
    avgShots: shots / Math.max(1, points),
    misses,
    pointsWon: won,
    avgWaited: swings.reduce((n, r) => n + r.waited, 0) / Math.max(1, swings.length),
    swingLag: { mean: lags.reduce((a, b) => a + b, 0) / Math.max(1, lags.length), max: lags.length ? Math.max(...lags) : 0, n: lags.length, unswung: readyReleases - lags.length },
    intents,
    landings,
    landingErrors,
    byFootwork,
    byTiming,
    paired,
  };
}

/** Cause of a ball that bounced twice on the player's turn: out of reach all along, or a swing before or after the ball was there. */
function timingMiss(t: Turn): MissReason {
  if (t.reachFrom < 0) return 'unreached';
  if (t.swungAt < 0 || t.swungAt > t.reachTo) return 'late';
  return 'early';
}

/** Mean and 90th percentile of a list of distances. */
export function spread(xs: readonly number[]): { mean: number; p90: number; n: number } {
  const sorted = [...xs].sort((a, b) => a - b);
  const mean = sorted.reduce((a, b) => a + b, 0) / Math.max(1, sorted.length);
  return { mean, p90: sorted[Math.floor(sorted.length * 0.9)] ?? 0, n: sorted.length };
}

/** Feel settings before the feel pass: linear pull length, no pre-pull buffer; run with snap 0. */
export const BASELINE_TUNE: PullTune = { ...DEFAULT_TUNE, lengthGamma: 1, bufferMs: 0 };

export const TICK_MS = 1000 / TICK_RATE;
