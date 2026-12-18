import { RUN_SPEED, SHUFFLE_SPEED } from './constants';
import { IN_GLIDE } from './input';
import { speedOf } from './player';
import type { AnimState, MatchState, Side } from './types';

export interface PlayerAnimation {
  state: AnimState;
  /** Radians, 0 faces the front wall, positive turns toward +x. */
  facing: number;
  /** Horizontal speed in m/s. */
  speed: number;
  /** Ticks spent in `state`. */
  t: number;
}

function pauseWinner(s: MatchState): Side | null {
  if (s.phase === 'matchover') return s.score.winner === -1 ? (s.lastRally?.winner ?? null) : s.score.winner;
  if (s.phase === 'point' || s.phase === 'gameover') return s.lastRally?.winner ?? null;
  return null;
}

/** Animation state of one player derived from the sim state, in the spec's priority order. */
export function deriveAnim(s: MatchState, side: Side): AnimState {
  const pl = s.players[side];
  const winner = pauseWinner(s);
  if (winner !== null && s.mode === 'match') return winner === side ? 'celebrate' : 'dejected';
  if (pl.recover > 0 && pl.reach === 'dive') return 'dive';
  if (pl.recover > 0 && pl.reach === 'lunge') return 'lunge';
  if (pl.swingT >= 0 && pl.serving) return 'serve';
  if (pl.swingT >= 0) return pl.fore ? 'swing_fore' : 'swing_back';
  const v = speedOf(pl);
  if (v >= RUN_SPEED) return 'run';
  // A tapped run that turns stays in the run cycle until it actually stops, so the cycle does not restart.
  if (pl.anim === 'run' && (pl.prevBits & IN_GLIDE) !== 0 && v > SHUFFLE_SPEED) return 'run';
  if (v > SHUFFLE_SPEED) return 'shuffle';
  return 'idle';
}

/** Read-only view for the render layer. */
export function animationOf(s: MatchState, side: Side): PlayerAnimation {
  const pl = s.players[side];
  return { state: pl.anim, facing: pl.facing, speed: speedOf(pl), t: pl.animT };
}

/** Writes the current animation state into both players. Mutates `s`. */
export function updateAnim(s: MatchState): void {
  for (const side of [0, 1] as const) {
    const pl = s.players[side];
    const next = deriveAnim(s, side);
    pl.animT = next === pl.anim ? pl.animT + 1 : 0;
    pl.anim = next;
  }
}
