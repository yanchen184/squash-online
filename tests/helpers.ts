import { createMatch, step } from '../src/sim/match';
import type { Ball, MatchState, SimEvent } from '../src/sim/types';

/** A match frozen mid-rally with the ball in flight from player 0. */
export function rallyWith(ball: Partial<Ball>, serveBox: 'L' | 'R' = 'R'): MatchState {
  const s = createMatch({ mode: 'match', bestOf: 3, seed: 1 });
  return {
    ...s,
    phase: 'rally',
    phaseT: 0,
    score: { ...s.score, box: serveBox },
    // Players parked far from the ball so nobody can hit it.
    players: [
      { ...s.players[0], x: 0.4, z: 9.3 },
      { ...s.players[1], x: 6.0, z: 9.3 },
    ],
    ball: {
      p: { x: 3.2, y: 1, z: 5 },
      v: { x: 0, y: 0, z: 0 },
      lastHitter: 0,
      needFront: true,
      floorBounces: 0,
      serve: false,
      sideBeforeFront: false,
      shot: 'drive',
      spin: { top: 0, side: 0 },
      heat: 0,
      variant: null,
      loose: false,
      serveKind: null,
      strike: null,
      ...ball,
    },
  };
}

/** Steps with no input until the rally ends; returns that event and the state after it. */
export function runToRallyEnd(start: MatchState, maxTicks = 900): { end: Extract<SimEvent, { type: 'rallyEnd' }>; state: MatchState } {
  let s = start;
  for (let i = 0; i < maxTicks; i++) {
    s = step(s, [0, 0]);
    const end = s.events.find((e): e is Extract<SimEvent, { type: 'rallyEnd' }> => e.type === 'rallyEnd');
    if (end) return { end, state: s };
  }
  throw new Error('rally did not end');
}
