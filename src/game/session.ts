import { TICK_RATE } from '../sim/constants';
import type { MatchState, Side, SimEvent } from '../sim/types';

export const TICK_MS = 1000 / TICK_RATE;
/** Ticks one frame may run per unit of speed; a longer stall is dropped instead of replayed. */
export const MAX_TICKS_PER_FRAME = 8;

export interface Frame {
  readonly prev: MatchState;
  readonly curr: MatchState;
  readonly alpha: number;
  readonly events: readonly SimEvent[];
  /** Every state stepped this frame, oldest first. */
  readonly ticks?: readonly MatchState[];
}

export interface Session {
  readonly viewer: Side;
  /** Advances by `dtMs` of wall time; `read` returns the local input bits for one tick. Null until a state exists. */
  frame(dtMs: number, read: () => number): Frame | null;
  dispose(): void;
}

/** Fixed-step clock: how many ticks to run for `dtMs`, and the blend factor left over. */
export class TickClock {
  private acc = 0;

  constructor(private readonly speed: number) {}

  advance(dtMs: number): number {
    this.acc += Math.min(dtMs, 250) * this.speed;
    let n = Math.floor(this.acc / TICK_MS);
    this.acc -= n * TICK_MS;
    const cap = MAX_TICKS_PER_FRAME * this.speed;
    if (n > cap) n = cap;
    return n;
  }

  get alpha(): number {
    return this.acc / TICK_MS;
  }
}
