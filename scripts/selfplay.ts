import { aiInput, createAi, viewFor, type AiProfile, type Difficulty } from '../src/sim/ai';
import { createMatch, step } from '../src/sim/match';
import type { MatchState, ShotType } from '../src/sim/types';

export interface SelfPlayReport {
  rallies: number;
  avgShots: number;
  longest: number;
  shotMix: Record<ShotType, number>;
  reasons: Record<string, number>;
  errorRate: number;
  avgRallySeconds: number;
  /** Rallies won by side 0 and side 1. */
  won: [number, number];
  calls: { let: number; stroke: number; noLet: number };
}

/** Plays `rallies` finished rallies (lets are replayed and not counted) between two AI profiles. */
export function selfPlay(rallies: number, a: Difficulty | AiProfile, b: Difficulty | AiProfile, seed = 7): SelfPlayReport {
  let s: MatchState = createMatch({ mode: 'match', bestOf: 3, seed });
  const ais = [createAi(seed * 31 + 1, a), createAi(seed * 17 + 5, b)];
  const shotMix: Record<ShotType, number> = { serve: 0, drive: 0, cross: 0, drop: 0, lob: 0, boast: 0 };
  const reasons: Record<string, number> = {};
  const calls = { let: 0, stroke: 0, noLet: 0 };
  const won: [number, number] = [0, 0];
  let done = 0;
  let shots = 0;
  let longest = 0;
  let rallyTicks = 0;
  let guard = 0;
  while (done < rallies && guard++ < rallies * 3000) {
    const inputs: [number, number] = [aiInput(viewFor(s, 0), 0, ais[0]), aiInput(viewFor(s, 1), 1, ais[1])];
    s = step(s, inputs);
    if (s.phase === 'rally') rallyTicks += 1;
    for (const e of s.events) {
      if (e.type === 'hit') shotMix[e.shot] += 1;
      if (e.type === 'decision') calls[e.call] += 1;
      if (e.type === 'rallyEnd') {
        done += 1;
        const n = s.lastRally?.shots ?? 0;
        shots += n;
        longest = Math.max(longest, n);
        won[e.winner] += 1;
        reasons[e.reason] = (reasons[e.reason] ?? 0) + 1;
      }
    }
    if (s.phase === 'matchover') s = { ...createMatch({ mode: 'match', bestOf: 3, seed: s.rng }), rng: s.rng };
  }
  const errors = (reasons.tin ?? 0) + (reasons.out ?? 0) + (reasons.notFront ?? 0) + (reasons.serveFault ?? 0);
  return {
    rallies: done,
    avgShots: shots / Math.max(1, done),
    longest,
    shotMix,
    reasons,
    errorRate: errors / Math.max(1, done),
    avgRallySeconds: rallyTicks / 60 / Math.max(1, done),
    won,
    calls,
  };
}
