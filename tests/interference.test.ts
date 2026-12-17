import { describe, expect, it } from 'vitest';
import { POINT_PAUSE_TICKS } from '../src/sim/constants';
import { IN_BACK, IN_FORWARD, IN_LEFT, IN_RIGHT, IN_SWING } from '../src/sim/input';
import { step } from '../src/sim/match';
import type { Decision, MatchState } from '../src/sim/types';
import { rallyWith } from './helpers';

/** Opponent (side 1) hit last; the ball is on its way back from the front wall down the right side. */
const BACK_RIGHT = { p: { x: 4.6, y: 1.3, z: 2 }, v: { x: 0.5, y: 1.5, z: 7 } };
/** Same, down the left side. */
const BACK_LEFT = { p: { x: 1.8, y: 1.3, z: 2 }, v: { x: -0.5, y: 1.5, z: 7 } };

interface Body {
  x: number;
  z: number;
  vx?: number;
  vz?: number;
}

function scene(ball: typeof BACK_RIGHT, striker: Body, opp: Body): MatchState {
  const s = rallyWith({ ...ball, lastHitter: 1, needFront: false });
  s.shotsThisRally = 2;
  s.players[0] = { ...s.players[0], x: striker.x, z: striker.z, vx: striker.vx ?? 0, vz: striker.vz ?? 0 };
  s.players[1] = { ...s.players[1], x: opp.x, z: opp.z, vx: opp.vx ?? 0, vz: opp.vz ?? 0 };
  return s;
}

function judge(s: MatchState, inputs: [number, number]): { decision: Decision | null; after: MatchState } {
  const after = step(s, inputs);
  const ev = after.events.find((e) => e.type === 'decision');
  return { decision: ev && ev.type === 'decision' ? { call: ev.call, striker: ev.striker, reason: ev.reason } : null, after };
}

describe('let: opponent in the way but not on a shot line', () => {
  it('stands between the striker and the ball on the right', () => {
    const { decision } = judge(scene(BACK_RIGHT, { x: 3.6, z: 7.0 }, { x: 4.05, z: 6.44 }), [IN_RIGHT | IN_FORWARD, 0]);
    expect(decision).toEqual({ call: 'let', striker: 0, reason: 'blockedPath' });
  });

  it('stands between the striker and the ball on the left', () => {
    const { decision } = judge(scene(BACK_LEFT, { x: 2.8, z: 7.0 }, { x: 2.35, z: 6.44 }), [IN_LEFT | IN_FORWARD, 0]);
    expect(decision).toEqual({ call: 'let', striker: 0, reason: 'blockedPath' });
  });

  it('stands inside the swing space behind the striker', () => {
    const { decision } = judge(scene(BACK_RIGHT, { x: 4.6, z: 7.8 }, { x: 4.15, z: 8.4 }), [IN_SWING, 0]);
    expect(decision).toEqual({ call: 'let', striker: 0, reason: 'swingSpace' });
  });

  it('replays the rally: no point, same server and box', () => {
    const s = scene(BACK_RIGHT, { x: 3.6, z: 7.0 }, { x: 4.05, z: 6.44 });
    const { after } = judge(s, [IN_RIGHT | IN_FORWARD, 0]);
    expect(after.phase).toBe('point');
    expect(after.score.points).toEqual(s.score.points);
    expect(after.lastRally).toBeNull();
    expect(after.lets).toBe(1);
    let t = after;
    for (let i = 0; i < POINT_PAUSE_TICKS; i++) t = step(t, [0, 0]);
    expect(t.phase).toBe('serve');
    expect(t.score.server).toBe(s.score.server);
    expect(t.score.box).toBe(s.score.box);
  });
});

describe('stroke: opponent on the straight or cross line', () => {
  it('stands on the straight line in front of a swing in the back-right', () => {
    const { decision } = judge(scene(BACK_RIGHT, { x: 5.0, z: 8.0 }, { x: 5.0, z: 7.2 }), [IN_SWING, 0]);
    expect(decision).toEqual({ call: 'stroke', striker: 0, reason: 'onShotLine' });
  });

  it('stands on the line in front of a swing in the back-left', () => {
    const { decision } = judge(scene(BACK_LEFT, { x: 1.4, z: 8.0 }, { x: 1.6, z: 7.3 }), [IN_SWING, 0]);
    expect(decision).toEqual({ call: 'stroke', striker: 0, reason: 'onShotLine' });
  });

  it('stands on the cross line in front of a swing in the back-right', () => {
    const { decision } = judge(scene(BACK_RIGHT, { x: 5.0, z: 8.0 }, { x: 4.5, z: 7.4 }), [IN_SWING, 0]);
    expect(decision).toEqual({ call: 'stroke', striker: 0, reason: 'onShotLine' });
  });

  it('awards the point to the striker', () => {
    const s = scene(BACK_RIGHT, { x: 5.0, z: 8.0 }, { x: 5.0, z: 7.2 });
    const { after } = judge(s, [IN_SWING, 0]);
    expect(after.score.points[0]).toBe(s.score.points[0] + 1);
    expect(after.lastRally).toMatchObject({ winner: 0, reason: 'stroke' });
  });
});

describe('no let: play goes on', () => {
  it('opponent clearing away from the run', () => {
    const { decision, after } = judge(
      scene(BACK_RIGHT, { x: 3.6, z: 7.0 }, { x: 4.05, z: 6.44, vx: 2.3, vz: -2.9 }),
      [IN_RIGHT | IN_FORWARD, IN_RIGHT | IN_FORWARD],
    );
    expect(decision).toEqual({ call: 'noLet', striker: 0, reason: 'cleared' });
    expect(after.phase).toBe('rally');
  });

  it('opponent clearing forward out of the swing', () => {
    const { decision, after } = judge(
      scene(BACK_RIGHT, { x: 5.0, z: 8.0 }, { x: 5.0, z: 7.35, vz: -3.2 }),
      [IN_SWING, IN_FORWARD],
    );
    expect(decision).toEqual({ call: 'noLet', striker: 0, reason: 'cleared' });
    expect(after.phase).toBe('rally');
  });

  it('striker could not have reached the ball', () => {
    const dying = { p: { x: 0.6, y: 0.1, z: 9.2 }, v: { x: -0.2, y: 0.4, z: 0.5 } };
    const s = scene(dying, { x: 4.6, z: 3.0 }, { x: 4.0, z: 3.3 });
    s.ball.floorBounces = 1;
    const { decision } = judge(s, [IN_LEFT | IN_BACK, 0]);
    expect(decision).toEqual({ call: 'noLet', striker: 0, reason: 'unreachable' });
  });

  it('calls nothing when the players are apart', () => {
    const { decision } = judge(scene(BACK_RIGHT, { x: 3.6, z: 7.0 }, { x: 1.2, z: 4.0 }), [IN_RIGHT | IN_FORWARD, 0]);
    expect(decision).toBeNull();
  });

  it('judges each shot at most once', () => {
    const s = scene(BACK_RIGHT, { x: 3.6, z: 7.0 }, { x: 4.05, z: 6.44, vx: 2.3, vz: -2.9 });
    const { after } = judge(s, [IN_RIGHT | IN_FORWARD, IN_RIGHT | IN_FORWARD]);
    expect(after.events.some((e) => e.type === 'decision')).toBe(true);
    const again = step(after, [IN_RIGHT | IN_FORWARD, 0]);
    expect(again.events.some((e) => e.type === 'decision')).toBe(false);
  });
});
