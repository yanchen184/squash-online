import { aiInput, createAi, predictIntercept, viewFor, type Difficulty } from '../../src/sim/ai';
import { COURT_W, SWING_SWEET, TICK_RATE } from '../../src/sim/constants';
import { createMatch, step } from '../../src/sim/match';
import { Rng } from '../../src/sim/rng';
import type { MatchState, Side } from '../../src/sim/types';
import { SimpleControls, type FloorScene, type SimpleView } from '../../src/game/simple';
import { PullLog, type PullRecord } from '../../src/game/pulllog';
import { ticksToContact } from '../../src/game/aim';
import { DEFAULT_TUNE, type PullTune } from '../../src/game/pulltune';
import type { Pull } from '../../src/game/pull';
import type { PullView } from '../../src/game/pullview';

/** Pull radius used by the simulated phone (px). */
const RADIUS = 120;

/** How a simulated person plays simple mode: all times in ticks, angles in degrees. */
export interface HumanModel {
  /** Reaction to a new opponent shot, uniform in [min, max] ticks (200–350 ms). */
  reaction: [number, number];
  /** Pull direction error, uniform ±deg. */
  angleErr: number;
  /** Pull speed jitter, ± share of the intended speed. */
  speedJitter: number;
  /** Pull length jitter, ± share of the full radius. */
  lengthJitter: number;
  /** Release timing error, uniform ±ticks around the moment the ball reaches the sweet spot. */
  timingErr: number;
  /** Error of a floor tap, ± metres on each axis. */
  tapErr: number;
}

/** 200–350 ms reaction, ±15° aim, ±30 % speed, ±15 % length, ±150 ms release timing, ±0.3 m taps. */
export const CASUAL_HUMAN: HumanModel = {
  reaction: [12, 21], angleErr: 15, speedJitter: 0.3, lengthJitter: 0.15, timingErr: 9, tapErr: 0.3,
};

export type MissReason = 'noSwing' | 'whiff' | 'dropped' | 'tin' | 'out' | 'notFront' | 'serveFault' | 'other';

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
  /** Distance (m) between the landing preview at release and where the ball really bounced, one per returned shot that bounced. */
  landingErrors: LandingError[];
}

export interface LandingError {
  readonly metres: number;
  /** Contact quality: the preview plans a clean shot, so 'loose' (mistimed, lunged or dived) lands shorter by design. */
  readonly result: string;
}

export interface HumanRunOptions {
  points: number;
  opponent: Difficulty;
  tune?: PullTune;
  snap?: number;
  model?: HumanModel;
  seed?: number;
}

const NO_MISSES: Record<MissReason, number> = {
  noSwing: 0, whiff: 0, dropped: 0, tin: 0, out: 0, notFront: 0, serveFault: 0, other: 0,
};

const stubScene: FloorScene = { floorAt: () => null, setMoveTarget: () => {}, setAimTarget: () => {} };
const stubArrow = { show: () => {}, hide: () => {} } as unknown as PullView;

/** Screen pull for an intended court angle (deg, 0 = straight at the front wall), length share and speed in radii/s. */
function pullOf(angleDeg: number, length: number, speedR: number): Pull {
  const a = (angleDeg * Math.PI) / 180;
  return { dx: Math.sin(a) * length * RADIUS, dy: -Math.cos(a) * length * RADIUS, speed: speedR * RADIUS };
}

/** Intended shot: a straight drive or a cross court, mostly mid height and pace. */
function intendedPull(rng: Rng, model: HumanModel, ballX: number): Pull {
  const roll = rng.next();
  const toOpenSide = ballX < COURT_W / 2 ? 35 : -35;
  const aim = roll < 0.55 ? 0 : roll < 0.85 ? toOpenSide : -toOpenSide;
  const angle = aim + rng.range(-model.angleErr, model.angleErr);
  const length = Math.max(0.2, Math.min(1, rng.range(0.35, 0.85) + rng.range(-model.lengthJitter, model.lengthJitter)));
  const speed = rng.range(3, 9) * (1 + rng.range(-model.speedJitter, model.speedJitter));
  return pullOf(angle, length, Math.max(0, speed));
}

/**
 * Plays `points` finished points with SimpleControls driven by a simulated person on side 0
 * against the AI on side 1, through the same per-tick input path the browser uses.
 */
export function playHuman(o: HumanRunOptions): HumanReport {
  const model = o.model ?? CASUAL_HUMAN;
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

  const misses = { ...NO_MISSES };
  let points = 0;
  let won = 0;
  let shots = 0;
  let returned = 0;
  let chances = 0;
  // Per-turn state of the simulated person.
  let turnHitter = -1;
  let reactAt = 0;
  let nextTap = 0;
  let releaseErr = 0;
  let released = false;
  let serveAt = -1;
  let tick = 0;
  let guard = 0;
  let flight: { preview: { x: number; z: number } | null; record: PullRecord | undefined; front: boolean } | null = null;
  const landingErrors: LandingError[] = [];

  while (points < o.points && guard++ < o.points * 4000) {
    tick += 1;
    view.current = { s, me };
    const pl = s.players[me];
    if (s.phase === 'serve' && s.score.server === me) {
      if (serveAt < 0) serveAt = tick + Math.round(rng.range(30, 70));
      if (tick === serveAt && !released) {
        controls.release(pullOf(rng.range(-model.angleErr, model.angleErr), rng.range(0.4, 0.9), rng.range(3, 7)));
        released = true;
      }
    } else if (s.phase === 'rally' && s.ball.lastHitter !== me) {
      if (turnHitter !== s.shotsThisRally) {
        turnHitter = s.shotsThisRally;
        reactAt = tick + Math.round(rng.range(model.reaction[0], model.reaction[1]));
        nextTap = reactAt;
        releaseErr = Math.round(rng.range(-model.timingErr, model.timingErr));
        released = false;
      }
      if (tick >= reactAt) {
        const target = predictIntercept(viewFor(s, me), pl);
        if (target && tick >= nextTap) {
          const side = target.ball.x < COURT_W / 2 ? 0.5 : -0.5;
          controls.moveTo({
            x: target.ball.x + side + rng.range(-model.tapErr, model.tapErr),
            z: target.ball.z + 0.3 + rng.range(-model.tapErr, model.tapErr),
          });
          nextTap = tick + 24;
        }
        const contact = ticksToContact(s, me);
        const arriving = contact >= 0 ? contact : target?.k ?? -1;
        if (arriving >= 0 && !released && arriving - SWING_SWEET <= releaseErr) {
          controls.release(intendedPull(rng, model, s.ball.p.x));
          released = true;
        }
      }
    } else {
      turnHitter = -1;
    }
    if (s.phase !== 'serve') serveAt = -1;
    if (s.phase === 'point') released = false;

    const inputs: [number, number] = [controls.read(), aiInput(viewFor(s, 1), 1, ai)];
    const before = s;
    s = step(s, inputs);
    for (const e of s.events) {
      if (e.type === 'hit') {
        const records = log.all();
        const last = records[records.length - 1];
        flight = e.side === me && !e.serveKind ? { preview: last?.preview ?? null, record: last, front: false } : null;
      }
      if (flight && e.type === 'wall' && e.wall === 'front') flight.front = true;
      if (flight && e.type === 'floor' && flight.front) {
        if (flight.preview) {
          landingErrors.push({ metres: Math.hypot(e.x - flight.preview.x, e.z - flight.preview.z), result: flight.record?.result ?? '' });
        }
        flight = null;
      }
      if (e.type === 'hit' && e.side === me && !e.serveKind) returned += 1;
      if (e.type !== 'rallyEnd') continue;
      points += 1;
      shots += s.lastRally?.shots ?? 0;
      if (e.winner === me) {
        won += 1;
        continue;
      }
      const lastByMe = before.ball.lastHitter === me;
      if (e.reason === 'tin' || e.reason === 'out' || e.reason === 'notFront' || e.reason === 'serveFault') {
        misses[e.reason] += 1;
        if (lastByMe && e.reason !== 'serveFault' && s.lastRally && s.lastRally.shots > 1) {
          returned -= 1;
          chances += 1;
        }
      } else if (e.reason === 'double') {
        chances += 1;
        const records = log.all();
        const last = records[records.length - 1];
        if (!released || !last) misses.noSwing += 1;
        else if (last.result === 'dropped') misses.dropped += 1;
        else if (last.result === 'whiff' || last.result === 'pending') misses.whiff += 1;
        else misses.other += 1;
      } else {
        misses.other += 1;
      }
    }
    if (s.phase === 'matchover') s = { ...createMatch({ mode: 'match', bestOf: 3, seed: s.rng }), rng: s.rng };
  }
  chances += returned;
  const swings = log.all().filter((r) => r.result !== 'pending');
  return {
    points,
    returnRate: returned / Math.max(1, chances),
    avgShots: shots / Math.max(1, points),
    misses,
    pointsWon: won,
    avgWaited: swings.reduce((n, r) => n + r.waited, 0) / Math.max(1, swings.length),
    landingErrors,
  };
}

/** A person with perfect timing and footwork: isolates the preview's own error from the player's. */
export const STEADY_HUMAN: HumanModel = { reaction: [12, 12], angleErr: 0, speedJitter: 0, lengthJitter: 0, timingErr: 0, tapErr: 0 };

/** Mean and 90th percentile of a list of distances. */
export function spread(xs: readonly number[]): { mean: number; p90: number; n: number } {
  const sorted = [...xs].sort((a, b) => a - b);
  const mean = sorted.reduce((a, b) => a + b, 0) / Math.max(1, sorted.length);
  return { mean, p90: sorted[Math.floor(sorted.length * 0.9)] ?? 0, n: sorted.length };
}

/** Feel settings before the feel pass: linear pull length, no pre-pull buffer; run with snap 0. */
export const BASELINE_TUNE: PullTune = { ...DEFAULT_TUNE, lengthGamma: 1, bufferMs: 0 };

export const TICK_MS = 1000 / TICK_RATE;
