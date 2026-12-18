import { aiInput, createAi, HUMAN_PROXY, ticksUntilReach, viewFor, type Difficulty } from '../src/sim/ai';
import { autoBits, autoTarget } from '../src/sim/autochase';
import { SWING_SWEET } from '../src/sim/constants';
import { IN_AUTO, IN_SWING } from '../src/sim/input';
import { canHit, createMatch, inReach, step } from '../src/sim/match';
import { Rng } from '../src/sim/rng';
import type { MatchState } from '../src/sim/types';

/**
 * How side 0 plays: auto-chase only, the same target run at full manual speed, standing still,
 * or the human-proxy AI moving and swinging by itself (manual play).
 */
export type ChaseMode = 'auto' | 'manual' | 'still' | 'proxy';

export interface ChaseReport {
  /** Balls the opponent played to side 0 (serves included). */
  incoming: number;
  /** Of those, balls that came inside side 0's normal reach while side 0 could hit them. */
  reached: number;
  /** Of those, balls side 0 hit back (only when `swing` is on). */
  returned: number;
}

function moveBits(s: MatchState, mode: ChaseMode): number {
  if (mode === 'auto') return IN_AUTO;
  if (mode === 'still' || mode === 'proxy') return 0;
  const t = autoTarget(s, 0);
  return t ? autoBits(s.players[0], t) : 0;
}

/** Drive pressed so the swing's sweet tick meets the ball where side 0 stands now, off by up to `err` ticks. */
function swingBits(s: MatchState, err: number): number {
  if (!canHit(s, 0) || s.players[0].swingT >= 0) return 0;
  return ticksUntilReach(viewFor(s, 0), s.players[0], 60) === SWING_SWEET + err ? IN_SWING : 0;
}

/**
 * Side 0 never touches a movement key; side 1 is the AI at `difficulty`. Plays matches from `seed` upward until
 * `balls` balls have come to side 0. With `swing` on, a timing-only bot presses drive (it never moves), with the
 * human proxy's timing error.
 */
export function chaseReport(mode: ChaseMode, balls: number, difficulty: Difficulty = 'easy', swing = false, seed = 1): ChaseReport {
  const out: ChaseReport = { incoming: 0, reached: 0, returned: 0 };
  for (let m = seed; out.incoming < balls; m++) {
    let s = createMatch({ mode: 'match', bestOf: 1, seed: m, firstServer: 1 });
    const ai = createAi(m * 7919, difficulty);
    const proxy = createAi(m * 31337, HUMAN_PROXY);
    const timing = new Rng(m * 104729);
    let err = 0;
    let reachedThis = true;
    for (let t = 0; t < 60 * 60 * 20 && s.phase !== 'matchover' && out.incoming < balls; t++) {
      const mine = mode === 'proxy' ? aiInput(viewFor(s, 0), 0, proxy) : moveBits(s, mode) | (swing ? swingBits(s, err) : 0);
      s = step(s, [mine, aiInput(viewFor(s, 1), 1, ai)]);
      for (const e of s.events) {
        if (e.type !== 'hit') continue;
        if (e.side === 1) {
          out.incoming += 1;
          reachedThis = false;
          err = Math.round((timing.next() * 2 - 1) * HUMAN_PROXY.timingErr);
        } else if (e.shot !== 'serve') {
          out.returned += 1;
        }
      }
      if (!reachedThis && canHit(s, 0) && inReach(s.players[0], s.ball)) {
        reachedThis = true;
        out.reached += 1;
      }
    }
  }
  return out;
}
