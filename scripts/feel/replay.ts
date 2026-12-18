import { runShare } from '../../src/sim/accuracy';
import { step } from '../../src/sim/match';
import { PLAYER_SPEED } from '../../src/sim/constants';
import { STAMINA_STYLES } from '../../src/sim/stamina';
import { speedOf } from '../../src/sim/player';
import type { MatchState, Side } from '../../src/sim/types';

/** Ticks a replayed shot gets to reach the front wall and bounce. */
const REPLAY_TICKS = 240;

export interface Replay {
  /** True for a legal return, false for tin, out or not reaching the front wall. */
  legal: boolean;
  /** Striker speed at contact as a share of top speed. */
  share: number;
}

/**
 * Replays the tick of a contact with the striker's velocity forced to `share` of top speed, sideways toward the
 * ball, then lets the ball fly with idle inputs. Null when the forced footwork loses the contact or the shot
 * does not resolve in REPLAY_TICKS.
 */
export function replayContact(before: MatchState, inputs: readonly [number, number], me: Side, share: number): Replay | null {
  const fork = structuredClone(before);
  const pl = fork.players[me];
  const dir = Math.sign(fork.ball.p.x - pl.x) || 1;
  pl.vx = dir * share * PLAYER_SPEED * STAMINA_STYLES[pl.style].speed;
  pl.vz = 0;
  let s = step(fork, inputs);
  if (!s.events.some((e) => e.type === 'hit' && e.side === me)) return null;
  const actual = runShare(s.players[me].style, speedOf(s.players[me]));
  let front = false;
  for (let t = 0; t < REPLAY_TICKS; t += 1) {
    for (const e of s.events) {
      if (e.type === 'wall' && e.wall === 'front') front = true;
      if (e.type === 'floor' && front) return { legal: true, share: actual };
      if (e.type === 'hit' && e.side !== me) return { legal: front, share: actual };
      if (e.type === 'rallyEnd') return { legal: e.winner === me, share: actual };
    }
    s = step(s, [0, 0]);
  }
  return null;
}
