import { aiInput, createAi, viewFor, type AiProfile, type Difficulty } from '../src/sim/ai';
import { STAMINA_LOW } from '../src/sim/constants';
import { createMatch, step } from '../src/sim/match';
import { speedOf } from '../src/sim/player';
import type { MatchState, PlayStyle } from '../src/sim/types';

export interface StaminaReport {
  points: number;
  /** Stamina of each player when each point ended (two samples per point). */
  endStamina: number[];
  /** Same, only for rallies of at least 8 shots. */
  longEnd: number[];
  /** Mean speed (m/s) over moving ticks, keyed by stamina band. */
  moveSpeed: Record<'fresh' | 'low' | 'tired', number>;
  /** 90th-percentile speed (m/s) over moving ticks, keyed by stamina band: how fast a sprint actually is. */
  sprintSpeed: Record<'fresh' | 'low' | 'tired', number>;
  /** Mean stamina lost during the rally by the player who ran further, and by the one who ran less. */
  ranMore: number;
  ranLess: number;
  /** Points won by side 0 and side 1, and matches won. */
  won: [number, number];
  matches: [number, number];
}

const MOVING = 1.2;

function band(stamina: number): 'fresh' | 'low' | 'tired' {
  if (stamina >= STAMINA_LOW) return 'fresh';
  return stamina >= 20 ? 'low' : 'tired';
}

/** Plays `points` finished points between two AI profiles and samples stamina. */
export function staminaReport(
  points: number, a: Difficulty | AiProfile, b: Difficulty | AiProfile,
  styles: readonly [PlayStyle, PlayStyle] = ['allround', 'allround'], seed = 11,
): StaminaReport {
  const fresh = (rng: number): MatchState => createMatch({ mode: 'match', bestOf: 3, seed: rng, styles });
  let s = fresh(seed);
  const ais = [createAi(seed * 31 + 1, a), createAi(seed * 17 + 5, b)];
  const endStamina: number[] = [];
  const longEnd: number[] = [];
  const speedSum = { fresh: 0, low: 0, tired: 0 };
  const speedN = { fresh: 0, low: 0, tired: 0 };
  const speeds: Record<'fresh' | 'low' | 'tired', number[]> = { fresh: [], low: [], tired: [] };
  const ran = [0, 0];
  const startStamina = [0, 0];
  let more = 0;
  let less = 0;
  let pairs = 0;
  const won: [number, number] = [0, 0];
  const matches: [number, number] = [0, 0];
  let done = 0;
  let guard = 0;
  while (done < points && guard++ < points * 4000) {
    const inputs: [number, number] = [aiInput(viewFor(s, 0), 0, ais[0]), aiInput(viewFor(s, 1), 1, ais[1])];
    s = step(s, inputs);
    if (s.events.some((e) => e.type === 'hit' && e.shot === 'serve')) {
      startStamina[0] = s.players[0].stamina;
      startStamina[1] = s.players[1].stamina;
    }
    if (s.phase === 'rally') {
      for (const side of [0, 1] as const) {
        const pl = s.players[side];
        const v = speedOf(pl);
        ran[side] += v / 60;
        if (v > MOVING) {
          speedSum[band(pl.stamina)] += v;
          speedN[band(pl.stamina)] += 1;
          speeds[band(pl.stamina)].push(v);
        }
      }
    }
    for (const e of s.events) {
      if (e.type === 'match') matches[e.winner] += 1;
      if (e.type !== 'rallyEnd') continue;
      done += 1;
      won[e.winner] += 1;
      const [p0, p1] = s.players;
      endStamina.push(p0.stamina, p1.stamina);
      if ((s.lastRally?.shots ?? 0) >= 8) longEnd.push(p0.stamina, p1.stamina);
      if (Math.abs(ran[0] - ran[1]) > 2) {
        const hi = ran[0] > ran[1] ? 0 : 1;
        more += startStamina[hi] - s.players[hi].stamina;
        less += startStamina[1 - hi] - s.players[1 - hi].stamina;
        pairs += 1;
      }
      ran[0] = 0;
      ran[1] = 0;
    }
    if (s.phase === 'matchover') s = { ...fresh(s.rng), rng: s.rng };
  }
  const mean = (k: 'fresh' | 'low' | 'tired'): number => (speedN[k] ? speedSum[k] / speedN[k] : 0);
  return {
    points: done,
    endStamina,
    longEnd,
    moveSpeed: { fresh: mean('fresh'), low: mean('low'), tired: mean('tired') },
    sprintSpeed: { fresh: p90(speeds.fresh), low: p90(speeds.low), tired: p90(speeds.tired) },
    ranMore: pairs ? more / pairs : 0,
    ranLess: pairs ? less / pairs : 0,
    won,
    matches,
  };
}

function p90(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((x, y) => x - y);
  return sorted[Math.floor(sorted.length * 0.9)];
}

/** Share of samples below `limit`. */
export function shareBelow(samples: readonly number[], limit: number): number {
  return samples.length ? samples.filter((v) => v < limit).length / samples.length : 0;
}

/** Counts per 20-point bucket: 0–20, 20–40, 40–60, 60–80, 80+. */
export function histogram(samples: readonly number[]): number[] {
  const out = [0, 0, 0, 0, 0];
  for (const v of samples) out[Math.min(4, Math.floor(v / 20))] += 1;
  return out;
}
