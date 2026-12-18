import { describe, expect, it } from 'vitest';
import { aiInput, createAi, viewFor } from '../src/sim/ai';
import { AUTO_REACT_TICKS, AUTO_SPEED_FACTOR, autoTarget } from '../src/sim/autochase';
import { T_SPOT } from '../src/sim/court';
import { IN_AUTO, IN_LEFT, IN_SWING } from '../src/sim/input';
import { createMatch, step } from '../src/sim/match';
import { topSpeed } from '../src/sim/stamina';
import type { MatchState } from '../src/sim/types';
import { rallyWith } from './helpers';

/** Side 1 just drove the ball at the front wall; side 0 stands at the back left, out of reach of where it comes. */
function incoming(): MatchState {
  const s = rallyWith({ lastHitter: 1, p: { x: 4.6, y: 1.1, z: 6 }, v: { x: 0.2, y: 2.4, z: -11 } });
  return { ...s, players: [{ ...s.players[0], x: 1.2, z: 8.6 }, { ...s.players[1], x: 5.6, z: 8.8 }] };
}

function run(s: MatchState, ticks: number, bits: (t: number) => number): MatchState {
  let out = s;
  for (let t = 0; t < ticks && out.phase === 'rally'; t++) out = step(out, [bits(t), 0]);
  return out;
}

const dist = (a: { x: number; z: number }, b: { x: number; z: number }): number => Math.hypot(a.x - b.x, a.z - b.z);

describe('auto-chase', () => {
  it('runs toward the predicted contact spot when the player gives no input', () => {
    const s = incoming();
    const target = autoTarget(s, 0)!;
    expect(target).not.toBeNull();
    expect(dist(target, T_SPOT)).toBeGreaterThan(0.1);
    const after = run(s, 30, () => IN_AUTO);
    expect(dist(after.players[0], target)).toBeLessThan(dist(s.players[0], target) - 0.5);
  });

  it(`never runs faster than ${AUTO_SPEED_FACTOR} of the manual top speed`, () => {
    let s = incoming();
    const cap = topSpeed(s.players[0].style, s.players[0].stamina) * AUTO_SPEED_FACTOR;
    let fastest = 0;
    for (let t = 0; t < 90 && s.phase === 'rally'; t++) {
      s = step(s, [IN_AUTO, 0]);
      fastest = Math.max(fastest, Math.hypot(s.players[0].vx, s.players[0].vz));
    }
    expect(fastest).toBeGreaterThan(cap * 0.8);
    expect(fastest).toBeLessThanOrEqual(cap + 1e-9);
  });

  it('settles on its spot without jittering back and forth', () => {
    let s = incoming();
    let flips = 0;
    let lastSign = 0;
    for (let t = 0; t < 90 && s.phase === 'rally'; t++) {
      s = step(s, [IN_AUTO, 0]);
      const sign = Math.abs(s.players[0].vx) < 0.05 ? 0 : Math.sign(s.players[0].vx);
      if (sign !== 0 && lastSign !== 0 && sign !== lastSign) flips += 1;
      if (sign !== 0) lastSign = sign;
    }
    expect(flips).toBeLessThanOrEqual(1);
  });

  it('walks slowly back toward the T after its own shot', () => {
    const s = rallyWith({ lastHitter: 0, p: { x: 3.2, y: 1.1, z: 5 }, v: { x: 0, y: 2, z: -10 } });
    const start = { ...s, players: [{ ...s.players[0], x: 1.0, z: 8.8 }, s.players[1]] as MatchState['players'] };
    expect(autoTarget(start, 0)).toEqual(T_SPOT);
    const after = run(start, 40, () => IN_AUTO);
    expect(dist(after.players[0], T_SPOT)).toBeLessThan(dist(start.players[0], T_SPOT) - 0.3);
  });

  it('stays put without the auto bit (setting off)', () => {
    const s = incoming();
    const after = run(s, 40, () => 0);
    expect(after.players[0].x).toBeCloseTo(s.players[0].x, 9);
    expect(after.players[0].z).toBeCloseTo(s.players[0].z, 9);
  });

  it('stops at once when the player moves, and stays off for the rest of that ball', () => {
    const s = run(incoming(), 12, () => IN_AUTO);
    const pressed = step(s, [IN_AUTO | IN_LEFT, 0]);
    expect(pressed.players[0].autoOff).toBe(true);
    let after = pressed;
    for (let t = 0; t < 40 && after.phase === 'rally'; t++) after = step(after, [IN_AUTO, 0]);
    expect(Math.hypot(after.players[0].vx, after.players[0].vz)).toBeLessThan(0.05);
  });

  it('a swing press also hands control back to the player', () => {
    const s = step(incoming(), [IN_AUTO | IN_SWING, 0]);
    expect(s.players[0].autoOff).toBe(true);
  });

  it(`waits ${AUTO_REACT_TICKS} ticks after a hit before running, and re-arms on every hit`, () => {
    let s = createMatch({ mode: 'match', bestOf: 1, seed: 5, firstServer: 1 });
    const ai = createAi(11, 'easy');
    let hitAt = -1;
    let movedAt = -1;
    for (let t = 0; t < 600 && movedAt < 0; t++) {
      const was = s.players[0];
      s = step(s, [IN_AUTO | (hitAt < 0 && t === 3 ? IN_LEFT : 0), aiInput(viewFor(s, 1), 1, ai)]);
      if (hitAt < 0 && s.events.some((e) => e.type === 'hit' && e.side === 1)) {
        hitAt = t;
        expect(s.players[0].autoOff).toBe(false);
      } else if (hitAt >= 0 && Math.hypot(s.players[0].x - was.x, s.players[0].z - was.z) > 1e-6) {
        movedAt = t;
      }
    }
    expect(hitAt).toBeGreaterThanOrEqual(0);
    expect(movedAt - hitAt).toBeGreaterThanOrEqual(AUTO_REACT_TICKS - 1);
  });

  it('is deterministic: the same seed and inputs give the same match twice', () => {
    const play = (): MatchState => {
      let s = createMatch({ mode: 'match', bestOf: 1, seed: 77, firstServer: 1 });
      const ai = createAi(3, 'easy');
      for (let t = 0; t < 1800; t++) s = step(s, [IN_AUTO, aiInput(viewFor(s, 1), 1, ai)]);
      return s;
    };
    expect(play()).toEqual(play());
  });

  it('the AI never sends the auto bit, so AI play is unchanged', () => {
    let s = createMatch({ mode: 'match', bestOf: 1, seed: 9 });
    const ais = [createAi(1, 'hard'), createAi(2, 'easy')];
    for (let t = 0; t < 1800; t++) {
      const bits = [aiInput(viewFor(s, 0), 0, ais[0]), aiInput(viewFor(s, 1), 1, ais[1])] as const;
      expect(bits[0] & IN_AUTO).toBe(0);
      expect(bits[1] & IN_AUTO).toBe(0);
      s = step(s, bits);
    }
  });
});
