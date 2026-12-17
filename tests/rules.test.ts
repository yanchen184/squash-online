import { describe, expect, it } from 'vitest';
import { COURT_L, COURT_W, SERVICE_LINE, SHORT_LINE } from '../src/sim/constants';
import { createMatch, step } from '../src/sim/match';
import { solveLaunch } from '../src/sim/physics';
import { IN_SWING } from '../src/sim/input';
import { rallyWith, runToRallyEnd } from './helpers';

describe('rally rules', () => {
  it('a ball that hits the tin loses the rally for the hitter', () => {
    const from = { x: 3.2, y: 0.4, z: 3 };
    const s = rallyWith({ p: from, v: solveLaunch(from, { x: 3.2, y: 0.3, z: 0.07 }, 9) });
    const { end, state } = runToRallyEnd(s);
    expect(end.reason).toBe('tin');
    expect(end.winner).toBe(1);
    expect(state.score.points).toEqual([0, 1]);
  });

  it('above the front-wall out line is out', () => {
    const from = { x: 3.2, y: 1.5, z: 4 };
    const s = rallyWith({ p: from, v: solveLaunch(from, { x: 3.2, y: 4.9, z: 0.07 }, 9) });
    expect(runToRallyEnd(s).end.reason).toBe('out');
  });

  it('a ball reaching the side wall above the sloping out line is out', () => {
    const from = { x: 3.2, y: 2.8, z: 8.5 };
    const s = rallyWith({ p: from, v: { x: 9, y: 1, z: 0 }, needFront: false });
    expect(runToRallyEnd(s).end.reason).toBe('out');
  });

  it('a ball hitting the back wall above the back out line is out', () => {
    const from = { x: 3.2, y: 2.6, z: 9 };
    const s = rallyWith({ p: from, v: { x: 0, y: 1, z: 6 }, needFront: false });
    expect(runToRallyEnd(s).end.reason).toBe('out');
  });

  it('a ball that bounces on the floor before reaching the front wall loses', () => {
    const from = { x: 3.2, y: 0.5, z: 6 };
    const s = rallyWith({ p: from, v: { x: 0, y: -2, z: -1 } });
    expect(runToRallyEnd(s).end.reason).toBe('notFront');
  });

  it('a side wall before the front wall is allowed in a rally', () => {
    const from = { x: 1.2, y: 1.2, z: 4 };
    // Aimed at the mirror image of a front-wall point behind the left wall.
    const s = rallyWith({ p: from, v: solveLaunch(from, { x: -1.2, y: 1.4, z: 0.07 }, 10) });
    const { end } = runToRallyEnd(s);
    expect(end.reason).toBe('double');
    expect(end.winner).toBe(0);
  });

  it('two bounces end the rally in favour of the last hitter', () => {
    const from = { x: 3.2, y: 1, z: 3 };
    const s = rallyWith({ p: from, v: solveLaunch(from, { x: 3.2, y: 1.5, z: 0.07 }, 7) });
    const { end, state } = runToRallyEnd(s);
    expect(end.reason).toBe('double');
    expect(end.winner).toBe(0);
    expect(state.score.points).toEqual([1, 0]);
  });

  it('a serve below the service line is a fault', () => {
    const from = { x: 5.4, y: 1.05, z: 6 };
    const s = rallyWith({ p: from, v: solveLaunch(from, { x: 3, y: SERVICE_LINE - 0.4, z: 0.07 }, 12), serve: true, shot: 'serve' });
    expect(runToRallyEnd(s).end.reason).toBe('serveFault');
  });

  it('a serve that lands outside the opposite back quarter is a fault', () => {
    const from = { x: 5.4, y: 1.05, z: 6 };
    // From the right box the serve must land left of centre behind the short line; this one lands short.
    const s = rallyWith({ p: from, v: solveLaunch(from, { x: 3, y: SERVICE_LINE + 0.4, z: 0.07 }, 7), serve: true, shot: 'serve' });
    const { end } = runToRallyEnd(s);
    expect(end.reason).toBe('serveFault');
  });

  it('a normal serve from each box lands in the opposite back quarter', () => {
    for (const firstServer of [0, 1] as const) {
      let s = createMatch({ mode: 'match', bestOf: 3, seed: 5, firstServer });
      const press: [number, number] = firstServer === 0 ? [IN_SWING, 0] : [0, IN_SWING];
      s = step(s, press);
      let bounce: { x: number; z: number } | null = null;
      for (let i = 0; i < 240 && !bounce; i++) {
        s = step(s, [0, 0]);
        const f = s.events.find((e) => e.type === 'floor');
        if (f && f.type === 'floor') bounce = { x: f.x, z: f.z };
      }
      expect(bounce).not.toBeNull();
      expect(bounce!.z).toBeGreaterThan(SHORT_LINE);
      expect(bounce!.z).toBeLessThan(COURT_L);
      expect(bounce!.x).toBeLessThan(COURT_W / 2);
    }
  });

  it('nobody may hit the ball twice in a row', () => {
    const s = rallyWith({ p: { x: 3.2, y: 1, z: 6 }, v: { x: 0, y: 0, z: 0 }, needFront: false, lastHitter: 0 });
    const near = { ...s, players: [{ ...s.players[0], x: 3.2, z: 6.5 }, s.players[1]] as typeof s.players };
    let t = step(near, [IN_SWING, 0]);
    for (let i = 0; i < 20; i++) t = step(t, [0, 0]);
    expect(t.events.some((e) => e.type === 'hit')).toBe(false);
    expect(t.ball.lastHitter).toBe(0);
  });
});
