import { describe, expect, it } from 'vitest';
import { mkdirSync, writeFileSync } from 'node:fs';
import { aiInput, createAi, viewFor, NORMAL_ZONE, ticksUntilReach } from '../../src/sim/ai';
import { SWING_SWEET } from '../../src/sim/constants';
import { createMatch, step } from '../../src/sim/match';
import type { MatchState } from '../../src/sim/types';
import { SimpleControls, type SimpleView } from '../../src/game/simple';
import { reachBits, ticksToContact } from '../../src/game/aim';
import { IN_DIVE, IN_LUNGE } from '../../src/sim/input';
import { pullKeyBit } from '../../src/game/pull';
import { PullLog } from '../../src/game/pulllog';
import { DEFAULT_TUNE, lengthCurve, powerCurve, snapAngle } from '../../src/game/pulltune';
import { playHuman, spread, STEADY_HUMAN, CASUAL_HUMAN } from '../../scripts/feel/simhuman';
import type { PullView } from '../../src/game/pullview';

const R = 120;

function controlsFor(view: () => SimpleView | null, bufferMs = DEFAULT_TUNE.bufferMs): SimpleControls {
  const scene = { floorAt: () => null, setMoveTarget: () => {}, setAimTarget: () => {} };
  const arrow = { show: () => {}, hide: () => {} } as unknown as PullView;
  return new SimpleControls({} as HTMLElement, scene, arrow, {
    view, canTap: () => true, canPull: () => true, radius: () => R,
    tune: () => ({ ...DEFAULT_TUNE, bufferMs }), snap: () => 1, log: new PullLog(false),
  });
}

/** AI vs AI until side 0 is idle, on its turn, `k` ticks before the ball is playable. */
function stateBeforeContact(want: (k: number, s: MatchState) => boolean): MatchState {
  let s = createMatch({ mode: 'match', bestOf: 3, seed: 5 });
  const ais = [createAi(1, 'normal'), createAi(2, 'normal')];
  for (let i = 0; i < 60 * 600; i++) {
    const pl = s.players[0];
    if (s.phase === 'rally' && s.ball.lastHitter === 1 && pl.swingT < 0 && pl.cooldown === 0 && want(ticksToContact(s, 0), s)) return s;
    s = step(s, [aiInput(viewFor(s, 0), 0, ais[0]), aiInput(viewFor(s, 1), 1, ais[1])]);
  }
  throw new Error('no such state');
}

describe('release to swing', () => {
  it('swings on the first tick after release when the ball is at the sweet spot', () => {
    const s = stateBeforeContact((k) => k > 0 && k <= SWING_SWEET);
    const c = controlsFor(() => ({ s, me: 0 }));
    const shot = c.release({ dx: 0, dy: -0.6 * R, speed: 5 * R });
    expect(c.read() & pullKeyBit(shot)).not.toBe(0);
  });

  it('holds an early release at most the buffer, then swings', () => {
    let s = stateBeforeContact((k) => k > SWING_SWEET + 20);
    const c = controlsFor(() => ({ s, me: 0 }));
    const shot = c.release({ dx: 0, dy: -0.6 * R, speed: 5 * R });
    const ai = createAi(3, 'normal');
    let swungAt = -1;
    for (let t = 1; t <= 30 && swungAt < 0; t++) {
      const bits = c.read();
      if (bits & pullKeyBit(shot)) swungAt = t;
      s = step(s, [bits, aiInput(viewFor(s, 1), 1, ai)]);
    }
    expect(swungAt).toBe(Math.round((DEFAULT_TUNE.bufferMs / 1000) * 60) + 1);
  });

  it('swings at once with no buffer', () => {
    const s = stateBeforeContact((k) => k > SWING_SWEET + 20);
    const c = controlsFor(() => ({ s, me: 0 }), 0);
    const shot = c.release({ dx: 0, dy: -0.6 * R, speed: 5 * R });
    expect(c.read() & pullKeyBit(shot)).not.toBe(0);
  });
});

const inNormalReach = (s: MatchState): boolean => ticksUntilReach(viewFor(s, 0), s.players[0], 17, NORMAL_ZONE) >= 0;

describe('reach in simple controls', () => {
  it('sends no lunge or dive while the ball still comes within normal reach during the swing', () => {
    const s = stateBeforeContact((k, f) => k > 0 && k <= SWING_SWEET && inNormalReach(f));
    expect(ticksUntilReach(viewFor(s, 0), s.players[0], 17, NORMAL_ZONE)).toBeGreaterThanOrEqual(0);
    expect(reachBits(s, 0) & (IN_LUNGE | IN_DIVE)).toBe(0);
  });

  it('adds lunge and dive once normal reach would miss the ball', () => {
    const s = stateBeforeContact((k, f) => k > 0 && k <= SWING_SWEET && inNormalReach(f));
    const shifted = [0.8, 1.2, 1.6, 2].map((d) => ({
      ...s,
      players: [{ ...s.players[0], x: s.players[0].x + (s.players[0].x < s.ball.p.x ? -d : d) }, s.players[1]] as MatchState['players'],
    }));
    const outOfReach = shifted.filter((f) => ticksUntilReach(viewFor(f, 0), f.players[0], 17, NORMAL_ZONE) < 0);
    expect(outOfReach.length).toBeGreaterThan(0);
    for (const f of outOfReach) expect(reachBits(f, 0) & IN_LUNGE).not.toBe(0);
  });
});

describe('pull curves', () => {
  it('ignore movement inside the dead zone and saturate at the radius', () => {
    expect(lengthCurve(DEFAULT_TUNE.deadPx, R, DEFAULT_TUNE)).toBe(0);
    expect(lengthCurve(R * 2, R, DEFAULT_TUNE)).toBe(1);
    expect(powerCurve(DEFAULT_TUNE.speedDead, DEFAULT_TUNE)).toBe(0);
    expect(powerCurve(1000, DEFAULT_TUNE)).toBeLessThanOrEqual(1);
  });

  it('are not linear', () => {
    const mid = lengthCurve((R + DEFAULT_TUNE.deadPx) / 2, R, DEFAULT_TUNE);
    expect(Math.abs(mid - 0.5)).toBeGreaterThan(0.02);
    const p1 = powerCurve(3, DEFAULT_TUNE);
    const p2 = powerCurve(6, DEFAULT_TUNE);
    expect(p2 - p1).toBeLessThan(p1);
  });

  it('snap a pull within range onto the nearest line, by strength', () => {
    expect(snapAngle(7, DEFAULT_TUNE, 1)).toBeCloseTo(0);
    expect(snapAngle(30, DEFAULT_TUNE, 1)).toBeCloseTo(35);
    expect(snapAngle(30, DEFAULT_TUNE, 0.5)).toBeCloseTo(32.5);
    expect(snapAngle(55, DEFAULT_TUNE, 1)).toBeCloseTo(55);
    expect(snapAngle(7, DEFAULT_TUNE, 0)).toBeCloseTo(7);
  });
});

describe('landing preview vs where the ball really lands', { timeout: 300_000 }, () => {
  it('stays within about a metre on clean contact, and usable for a casual player', () => {
    const errors = (model: typeof STEADY_HUMAN) => playHuman({ points: 120, opponent: 'easy', model, seed: 4 }).landingErrors;
    const steadyAll = errors(STEADY_HUMAN);
    const casualAll = errors(CASUAL_HUMAN);
    const clean = (xs: typeof steadyAll) => spread(xs.filter((e) => e.result !== 'loose').map((e) => e.metres));
    const loose = (xs: typeof steadyAll) => spread(xs.filter((e) => e.result === 'loose').map((e) => e.metres));
    const all = (xs: typeof steadyAll) => spread(xs.map((e) => e.metres));
    const rows = [
      ['steady, clean', clean(steadyAll)],
      ['steady, loose', loose(steadyAll)],
      ['casual, clean', clean(casualAll)],
      ['casual, loose', loose(casualAll)],
      ['casual, all', all(casualAll)],
    ] as const;
    mkdirSync('tmp', { recursive: true });
    writeFileSync(
      'tmp/landing-report.md',
      [
        '| shots | n | mean m | p90 m |',
        '|---|---|---|---|',
        ...rows.map(([name, s]) => `| ${name} | ${s.n} | ${s.mean.toFixed(2)} | ${s.p90.toFixed(2)} |`),
        '',
      ].join('\n'),
    );
    const steady = clean(steadyAll);
    expect(steady.n).toBeGreaterThan(50);
    expect(steady.mean).toBeLessThan(1.3);
    expect(all(casualAll).p90).toBeLessThan(3.5);
  });
});
