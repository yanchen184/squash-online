import { describe, expect, it } from 'vitest';
import { MAX_UNACKED, Predictor } from '../src/net/prediction';
import { createMatch, forfeitMatch, step } from '../src/sim/match';
import { IN_FORWARD, IN_LEFT } from '../src/sim/input';

describe('client prediction', () => {
  it('stops predicting once MAX_UNACKED inputs wait for the server, and continues after an ack', () => {
    const p = new Predictor(0);
    const start = createMatch({ mode: 'match', bestOf: 1, seed: 1, firstServer: 0 });
    p.snapshot(start, -1, 0);
    for (let i = 0; i < MAX_UNACKED; i++) expect(p.local(0)).toBe(i);
    expect(p.local(0)).toBeNull();
    expect(p.unacked).toBe(MAX_UNACKED);
    p.snapshot(start, 9, 0);
    expect(p.unacked).toBe(MAX_UNACKED - 10);
    expect(p.local(0)).toBe(MAX_UNACKED);
  });

  it('does not run ahead of a finished match: the shown state is the server final state', () => {
    const p = new Predictor(1);
    let s = createMatch({ mode: 'match', bestOf: 1, seed: 3, firstServer: 0 });
    p.snapshot(s, -1, 0);
    for (let i = 0; i < 5; i++) p.local(IN_FORWARD | IN_LEFT);
    for (let i = 0; i < 3; i++) s = step(s, [0, IN_FORWARD | IN_LEFT]);
    const over = forfeitMatch(s, 0);
    p.snapshot(over, 2, 0);
    expect(p.state).toEqual(over);
    expect(p.local(IN_FORWARD)).toBeNull();
    expect(p.state).toEqual(over);
  });
});
