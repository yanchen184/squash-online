import { describe, expect, test } from 'vitest';
import { animationOf, deriveAnim } from '../src/sim/anim';
import { LATERAL_SPEED_FACTOR, LUNGE_RECOVER_SPEED, PLAYER_RADIUS, PLAYER_SPEED, TICK_RATE } from '../src/sim/constants';
import { IN_BACK, IN_LEFT, IN_RIGHT, IN_SWING } from '../src/sim/input';
import { createMatch, step } from '../src/sim/match';
import { commitReach, idlePlayer, movePlayer, reachFor, separatePlayers, speedOf } from '../src/sim/player';
import type { MatchState, Player } from '../src/sim/types';
import { rallyWith, runToRallyEnd } from './helpers';

const FAR_BALL = { x: 3.2, y: 1, z: 2 };

function run(pl: Player, bits: number, ticks: number): void {
  for (let i = 0; i < ticks; i++) movePlayer(pl, bits, false, FAR_BALL);
}

describe('footwork', () => {
  test('sideways top speed is slower than forward/back', () => {
    const side = idlePlayer(1, 5, true);
    const back = idlePlayer(3, 2, true);
    run(side, IN_RIGHT, 40);
    run(back, IN_BACK, 40);
    expect(speedOf(side)).toBeLessThan(speedOf(back));
  });

  test('reaches 90% of top speed within about 0.3 s', () => {
    const pl = idlePlayer(1, 5, true);
    let ticks = 0;
    while (speedOf(pl) < 0.9 * PLAYER_SPEED && ticks < 60) {
      run(pl, IN_BACK, 1);
      ticks += 1;
    }
    expect(ticks / TICK_RATE).toBeLessThanOrEqual(0.3);
  });

  test('diagonal movement is no faster than straight', () => {
    const pl = idlePlayer(1, 2, true);
    run(pl, IN_RIGHT | IN_BACK, 60);
    expect(speedOf(pl)).toBeLessThanOrEqual(PLAYER_SPEED + 1e-9);
  });

  test('releasing at full speed skids, then stops without steering', () => {
    const pl = idlePlayer(0.5, 5, true);
    run(pl, IN_RIGHT, 40);
    run(pl, 0, 1);
    expect(pl.skid).toBeGreaterThan(0);
    const x0 = pl.x;
    run(pl, IN_LEFT, 3);
    expect(pl.vx).toBeGreaterThan(0);
    run(pl, 0, 40);
    expect(pl.x - x0).toBeGreaterThan(0.2);
    expect(speedOf(pl)).toBeLessThan(0.05);
  });

  test('players keep at least 0.68 m apart', () => {
    const a = idlePlayer(3, 5, true);
    const b = idlePlayer(3.2, 5.1, true);
    separatePlayers(a, b);
    expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThanOrEqual(2 * PLAYER_RADIUS - 1e-9);
  });
});

describe('reach', () => {
  test('a ball 1.3 m away is a lunge with 24 ticks of slow recovery', () => {
    const pl = idlePlayer(3, 5, true);
    const ball = { x: 4.3, y: 0.8, z: 5 };
    const reach = reachFor(pl, ball);
    expect(reach).toBe('lunge');
    commitReach(pl, ball, reach!);
    expect(pl.x).toBeGreaterThan(3);
    for (let i = 0; i < 24; i++) {
      movePlayer(pl, IN_LEFT, false, ball);
      expect(speedOf(pl)).toBeLessThanOrEqual(PLAYER_SPEED * LUNGE_RECOVER_SPEED + 1e-9);
    }
    expect(pl.recover).toBe(0);
    run(pl, IN_LEFT, 30);
    expect(speedOf(pl)).toBeGreaterThan(0.9 * PLAYER_SPEED * LATERAL_SPEED_FACTOR);
  });

  test('a low ball 1.6 m away is a dive with 60 ticks on the floor', () => {
    const pl = idlePlayer(3, 5, true);
    const ball = { x: 4.6, y: 0.3, z: 5 };
    const reach = reachFor(pl, ball);
    expect(reach).toBe('dive');
    commitReach(pl, ball, reach!);
    const x = pl.x;
    for (let i = 0; i < 59; i++) movePlayer(pl, IN_LEFT | IN_SWING * (i % 2), false, ball);
    expect(pl.x).toBe(x);
    expect(pl.swingT).toBe(-1);
  });

  test('a high ball 1.6 m away is out of reach', () => {
    expect(reachFor(idlePlayer(3, 5, true), { x: 4.6, y: 1.2, z: 5 })).toBeNull();
  });
});

function withPlayer(s: MatchState, side: 0 | 1, patch: Partial<Player>): MatchState {
  const players = [...s.players] as MatchState['players'];
  players[side] = { ...players[side], ...patch };
  return { ...s, players };
}

describe('animation states', () => {
  const base = rallyWith({ p: { x: 3.2, y: 1, z: 2 } });

  test('swing on the racket side is swing_fore, other side swing_back', () => {
    const pl = { x: 3, z: 6, facing: 0, swingT: -1, prevBits: 0, cooldown: 0 };
    const right = step(withPlayer(rallyWith({ p: { x: 4, y: 1, z: 5 } }), 0, pl), [IN_SWING, 0]);
    expect(animationOf(right, 0).state).toBe('swing_fore');
    const left = step(withPlayer(rallyWith({ p: { x: 2, y: 1, z: 5 } }), 0, pl), [IN_SWING, 0]);
    expect(animationOf(left, 0).state).toBe('swing_back');
  });

  test('1 m/s is shuffle, full speed is run, standing is idle', () => {
    expect(deriveAnim(withPlayer(base, 0, { vx: 1, vz: 0 }), 0)).toBe('shuffle');
    expect(deriveAnim(withPlayer(base, 0, { vx: PLAYER_SPEED, vz: 0 }), 0)).toBe('run');
    expect(deriveAnim(withPlayer(base, 0, { vx: 0, vz: 0 }), 0)).toBe('idle');
  });

  test('after a point the winner celebrates and the loser is dejected', () => {
    const { end, state } = runToRallyEnd(rallyWith({ p: { x: 3.2, y: 1.2, z: 3 }, v: { x: 0, y: 1, z: -8 } }));
    const loser = end.winner === 0 ? 1 : 0;
    expect(animationOf(state, end.winner).state).toBe('celebrate');
    expect(animationOf(state, loser).state).toBe('dejected');
  });

  test('running to the back wall turns the facing tick by tick', () => {
    let s = withPlayer(base, 0, { x: 3, z: 4, facing: 0 });
    const seen: number[] = [];
    for (let i = 0; i < 20; i++) {
      s = step(s, [IN_BACK, 0]);
      seen.push(Math.abs(animationOf(s, 0).facing));
    }
    expect(seen[1]).toBeGreaterThan(seen[0]);
    expect(seen[1] - seen[0]).toBeLessThanOrEqual(0.25 + 1e-9);
    expect(seen[19]).toBeCloseTo(Math.PI, 1);
  });

  test('every tick exposes one of the ten states', () => {
    const states = ['idle', 'run', 'shuffle', 'swing_fore', 'swing_back', 'lunge', 'dive', 'serve', 'celebrate', 'dejected'];
    let s = createMatch({ mode: 'match', bestOf: 3, seed: 3 });
    for (let i = 0; i < 400; i++) {
      s = step(s, [i % 37 === 0 ? IN_SWING : IN_RIGHT * (i % 2), 0]);
      expect(states).toContain(animationOf(s, 0).state);
      expect(states).toContain(animationOf(s, 1).state);
    }
  });
});
