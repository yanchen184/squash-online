import { describe, expect, test } from 'vitest';
import { arrived, steerBits, type Spot } from '../src/game/steer';
import { RUN_SPEED, SKID_SPEED } from '../src/sim/constants';
import { deriveAnim } from '../src/sim/anim';
import { IN_LEFT, IN_RIGHT } from '../src/sim/input';
import { idlePlayer, movePlayer, speedOf } from '../src/sim/player';
import { createMatch } from '../src/sim/match';
import type { Player } from '../src/sim/types';

const FAR_BALL = { x: 3.2, y: 1, z: 2 };

interface Trace {
  speeds: number[];
  pl: Player;
}

/** Runs toward `a`, switches to `b` after `switchAt` ticks, and records the speed of every tick after the switch. */
function retarget(from: Spot, a: Spot, b: Spot, switchAt: number, after = 40): Trace {
  const pl = idlePlayer(from.x, from.z, true);
  for (let t = 0; t < switchAt; t++) movePlayer(pl, steerBits(pl, a), false, FAR_BALL);
  const speeds: number[] = [];
  for (let t = 0; t < after && !arrived(pl, b); t++) {
    movePlayer(pl, steerBits(pl, b), false, FAR_BALL);
    speeds.push(speedOf(pl));
  }
  return { speeds, pl };
}

describe('tapping a new spot mid-run', () => {
  const cases: [string, Spot, Spot, Spot][] = [
    ['straight reverse', { x: 3.2, z: 6 }, { x: 3.2, z: 9.2 }, { x: 3.2, z: 2.5 }],
    ['90 degree turn', { x: 1.0, z: 6 }, { x: 5.6, z: 6 }, { x: 3.4, z: 2.0 }],
    ['diagonal to diagonal', { x: 1.0, z: 6 }, { x: 5.4, z: 9.2 }, { x: 5.4, z: 2.5 }],
  ];
  for (const [name, from, a, b] of cases) {
    test(`${name}: keeps running through the turn, no stop frame, no skid`, () => {
      const { speeds, pl } = retarget(from, a, b, 25);
      expect(speeds[0]).toBeGreaterThan(SKID_SPEED);
      // A stop frame would show as a speed near zero; the turn keeps the run above the run-cycle speed.
      expect(Math.min(...speeds)).toBeGreaterThan(RUN_SPEED);
      expect(pl.skid).toBe(0);
    });
  }

  test('the run cycle does not restart while turning', () => {
    const s = createMatch({ mode: 'practice', bestOf: 1, seed: 1 });
    const pl = s.players[0];
    Object.assign(pl, { x: 3.2, z: 6, vx: 0, vz: 0 });
    const a = { x: 3.2, z: 9.2 };
    const b = { x: 3.2, z: 2.5 };
    const step = (to: Spot): void => {
      movePlayer(pl, steerBits(pl, to), false, FAR_BALL);
      const next = deriveAnim(s, 0);
      pl.animT = next === pl.anim ? pl.animT + 1 : 0;
      pl.anim = next;
    };
    for (let t = 0; t < 25; t++) step(a);
    expect(pl.anim).toBe('run');
    const before = pl.animT;
    for (let t = 0; t < 30; t++) step(b);
    expect(pl.anim).toBe('run');
    expect(pl.animT).toBe(before + 30);
  });

  test('still stops on the new spot', () => {
    const pl = idlePlayer(3.2, 6, true);
    const a = { x: 3.2, z: 9.2 };
    const b = { x: 1.5, z: 3 };
    for (let t = 0; t < 25; t++) movePlayer(pl, steerBits(pl, a), false, FAR_BALL);
    let t = 0;
    while (!arrived(pl, b) && t < 240) {
      movePlayer(pl, steerBits(pl, b), false, FAR_BALL);
      t += 1;
    }
    expect(arrived(pl, b)).toBe(true);
    for (let i = 0; i < 30; i++) movePlayer(pl, 0, false, FAR_BALL);
    expect(Math.hypot(b.x - pl.x, b.z - pl.z)).toBeLessThan(0.35);
  });

  test('keyboard reversal without IN_GLIDE still skids', () => {
    const pl = idlePlayer(0.5, 5, true);
    for (let t = 0; t < 40; t++) movePlayer(pl, IN_RIGHT, false, FAR_BALL);
    movePlayer(pl, IN_LEFT, false, FAR_BALL);
    expect(pl.skid).toBeGreaterThan(0);
  });

  test('same inputs give the same run (deterministic)', () => {
    const a = retarget({ x: 3.2, z: 6 }, { x: 3.2, z: 9.2 }, { x: 1.2, z: 2.5 }, 25);
    const b = retarget({ x: 3.2, z: 6 }, { x: 3.2, z: 9.2 }, { x: 1.2, z: 2.5 }, 25);
    expect(b.pl).toEqual(a.pl);
  });
});
