import { aiInput, createAi, viewFor, type AiProfile, type Difficulty } from '../src/sim/ai';
import { createMatch, step } from '../src/sim/match';
import { NO_SHOTS } from '../src/game/stats';
import type { MatchState, Quality, ServeKind, ShotType } from '../src/sim/types';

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
  /** Variant shots played, and variant attempts refused for lack of momentum. */
  variants: number;
  denied: number;
  lunges: number;
  dives: number;
  clears: number;
  collisions: number;
  volleys: number;
  quality: Record<Quality, number>;
  serves: Record<ServeKind, number>;
  /** Tin / out endings keyed by the last shot and its quality, e.g. 'drop/loose'. */
  errorsBy: Record<string, number>;
}

/** Plays `rallies` finished rallies (lets are replayed and not counted) between two AI profiles. */
export function selfPlay(rallies: number, a: Difficulty | AiProfile, b: Difficulty | AiProfile, seed = 7): SelfPlayReport {
  let s: MatchState = createMatch({ mode: 'match', bestOf: 3, seed });
  const ais = [createAi(seed * 31 + 1, a), createAi(seed * 17 + 5, b)];
  const shotMix: Record<ShotType, number> = { ...NO_SHOTS };
  const quality: Record<Quality, number> = { perfect: 0, good: 0, loose: 0 };
  const serves: Record<ServeKind, number> = { lob: 0, hard: 0, slice: 0, body: 0, angle: 0 };
  const errorsBy: Record<string, number> = {};
  let lastHit = '';
  const moves = { variants: 0, denied: 0, lunges: 0, dives: 0, clears: 0, collisions: 0, volleys: 0 };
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
      if (e.type === 'hit') {
        shotMix[e.shot] += 1;
        lastHit = `${e.shot}/${e.serveKind ?? e.quality}${e.variant ? `/${e.variant}` : ''}`;
        if (e.serveKind) serves[e.serveKind] += 1;
        else quality[e.quality] += 1;
        if (e.variant) moves.variants += 1;
        if (e.denied) moves.denied += 1;
        if (e.reach === 'lunge') moves.lunges += 1;
        if (e.reach === 'dive') moves.dives += 1;
        if (e.volley) moves.volleys += 1;
      }
      if (e.type === 'clear') moves.clears += 1;
      if (e.type === 'collide') moves.collisions += 1;
      if (e.type === 'decision') calls[e.call] += 1;
      if (e.type === 'rallyEnd') {
        done += 1;
        const n = s.lastRally?.shots ?? 0;
        shots += n;
        longest = Math.max(longest, n);
        won[e.winner] += 1;
        reasons[e.reason] = (reasons[e.reason] ?? 0) + 1;
        if (e.reason === 'tin' || e.reason === 'out') errorsBy[lastHit] = (errorsBy[lastHit] ?? 0) + 1;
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
    ...moves,
    quality,
    serves,
    errorsBy,
  };
}
