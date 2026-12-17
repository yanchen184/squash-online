import { aiInput, createAi, type AiMemory, type Difficulty, viewFor } from '../sim/ai';
import { createMatch, step } from '../sim/match';
import type { MatchState, Mode, Side, SimEvent } from '../sim/types';
import { TickClock, type Frame, type Session } from './session';

export interface LocalOptions {
  readonly mode: Mode;
  readonly bestOf: 1 | 3;
  readonly difficulty: Difficulty;
  readonly seed: number;
  readonly speed: number;
  /** The AI also plays the local player (used by automated tests). */
  readonly autopilot: boolean;
}

/** A match simulated in the browser: versus AI, practice and tutorial. */
export class LocalSession implements Session {
  readonly viewer: Side = 0;
  private prev: MatchState;
  private curr: MatchState;
  private readonly clock: TickClock;
  private readonly ai: AiMemory;
  private readonly pilot: AiMemory | null;

  constructor(private readonly opts: LocalOptions) {
    this.curr = createMatch({ mode: opts.mode, bestOf: opts.bestOf, seed: opts.seed, firstServer: 0 });
    this.prev = this.curr;
    this.clock = new TickClock(opts.speed);
    this.ai = createAi(opts.seed ^ 0x5bd1e995, opts.difficulty);
    this.pilot = opts.autopilot ? createAi(opts.seed ^ 0x27d4eb2d, 'hard') : null;
  }

  get state(): MatchState {
    return this.curr;
  }

  /** Replaces the current state (tutorial steps hold or reposition the rally). */
  patch(fn: (s: MatchState) => MatchState): void {
    this.curr = fn(this.curr);
  }

  frame(dtMs: number, read: () => number): Frame {
    const n = this.clock.advance(dtMs);
    const events: SimEvent[] = [];
    for (let i = 0; i < n; i++) {
      const mine = this.pilot ? aiInput(viewFor(this.curr, 0), 0, this.pilot) : read();
      const theirs = this.opts.mode === 'match' ? aiInput(viewFor(this.curr, 1), 1, this.ai) : 0;
      this.prev = this.curr;
      this.curr = step(this.curr, [mine, theirs]);
      events.push(...this.curr.events);
    }
    return { prev: this.prev, curr: this.curr, alpha: this.clock.alpha, events };
  }

  dispose(): void {}
}
