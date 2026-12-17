import { describe, expect, it } from 'vitest';
import { MAX_UNACKED, Predictor } from '../src/net/prediction';
import { createMatch } from '../src/sim/match';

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
});
