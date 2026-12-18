import { describe, expect, it } from 'vitest';
import { aiInput, createAi, viewFor } from '../src/sim/ai';
import { createMatch, step } from '../src/sim/match';
import { strikePreview } from '../src/game/aim';
import type { MatchState, SimEvent } from '../src/sim/types';

type Hit = Extract<SimEvent, { type: 'hit' }>;

/** AI against AI; yields the state right after every rally hit that is not a serve, with its hit event. */
function* rallyHits(ticks: number): Generator<{ s: MatchState; hit: Hit }> {
  let s = createMatch({ mode: 'match', bestOf: 3, seed: 7 });
  const ais = [createAi(3, 'hard'), createAi(9, 'normal')];
  for (let t = 0; t < ticks; t++) {
    s = step(s, [aiInput(viewFor(s, 0), 0, ais[0]!), aiInput(viewFor(s, 1), 1, ais[1]!)]);
    for (const e of s.events) if (e.type === 'hit' && e.shot !== 'serve') yield { s, hit: e };
  }
}

/** First floor bounce the sim itself produces after `s`, or null if the rally ends first. */
function realLanding(s: MatchState): { x: number; z: number } | null {
  let st = s;
  for (let i = 0; i < 400; i++) {
    st = step(st, [0, 0]);
    for (const e of st.events) {
      if (e.type === 'floor') return { x: e.x, z: e.z };
      if (e.type === 'rallyEnd' || e.type === 'hit') return null;
    }
  }
  return null;
}

describe('last shot preview rebuilt from the ball', () => {
  it('sizes the circle by the hit spread and the ball lands inside it, on the drawn arc', () => {
    let checked = 0;
    for (const { s, hit } of rallyHits(3000)) {
      const p = strikePreview(s.ball);
      const land = realLanding(s);
      if (!p || !land) continue;
      expect(p.radius).toBeCloseTo(hit.spread!, 9);
      expect(p.tin).toHaveLength(32);
      expect(p.wall).not.toBeNull();
      expect(Math.hypot(land.x - p.x, land.z - p.z)).toBeLessThanOrEqual(p.radius + 0.05);
      expect(p.arc.some((q) => q.y === 0 && Math.hypot(q.x - land.x, q.z - land.z) < 1e-6)).toBe(true);
      checked += 1;
    }
    expect(checked).toBeGreaterThan(20);
  });

  it('is the same for any client holding the state, however many ticks later it looks', () => {
    for (const { s } of rallyHits(1500)) {
      const p = strikePreview(s.ball);
      if (!p) continue;
      const copy: MatchState = JSON.parse(JSON.stringify(s));
      expect(strikePreview(copy.ball)).toEqual(p);
      const later = step(step(s, [0, 0]), [0, 0]);
      if (later.ball.lastHitter === s.ball.lastHitter && later.phase === 'rally') {
        const q = strikePreview(later.ball)!;
        expect(q.x).toBeCloseTo(p.x, 9);
        expect(q.z).toBeCloseTo(p.z, 9);
        expect(q.radius).toBe(p.radius);
      }
    }
  });
});
