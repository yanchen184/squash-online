import { aiInput, createAi, HUMAN_PROXY, type AiMemory, type Difficulty, viewFor } from '../sim/ai';
import { EDGE_BITS } from '../sim/input';
import { createMatch, step } from '../sim/match';
import type { MatchState, Mode, PlayStyle, Side, SimEvent } from '../sim/types';
import { TickClock, type Frame, type Session } from './session';

export interface LocalOptions {
  readonly mode: Mode;
  readonly bestOf: 1 | 3;
  readonly difficulty: Difficulty;
  readonly seed: number;
  readonly speed: number;
  /** A human-proxy AI plays the local player (used by automated tests). */
  readonly autopilot: boolean;
  /** The human-proxy AI only suggests input (see `hint`); the player's own input still drives the match. Used by touch tests. */
  readonly pilotHint?: boolean;
  /** Play styles of [local player, opponent]; both allround when omitted. */
  readonly styles?: readonly [PlayStyle, PlayStyle];
}

/** Changes the local player's input for one tick; `piloted` is true when the bits came from the autopilot. */
export type InputFilter = (bits: number, s: MatchState, piloted: boolean) => number;

/** A match simulated in the browser: versus AI, practice and tutorial. */
export class LocalSession implements Session {
  readonly viewer: Side = 0;
  private prev: MatchState;
  private curr: MatchState;
  private readonly clock: TickClock;
  private readonly ai: AiMemory;
  private readonly pilot: AiMemory | null;
  /** When false the opponent stands still (tutorial staging). */
  opponentActive = true;
  inputFilter: InputFilter | null = null;
  /** Input bits the human-proxy AI chose for the last tick when `pilotHint` is on; 0 otherwise. */
  hint = 0;
  /** Press bits (`EDGE_BITS`) of the hint since the last `takeHint`. */
  private hintPresses = 0;

  constructor(private readonly opts: LocalOptions) {
    this.curr = createMatch({ mode: opts.mode, bestOf: opts.bestOf, seed: opts.seed, firstServer: 0, styles: opts.styles });
    this.prev = this.curr;
    this.clock = new TickClock(opts.speed);
    this.ai = createAi(opts.seed ^ 0x5bd1e995, opts.difficulty);
    this.pilot = opts.autopilot || opts.pilotHint ? createAi(opts.seed ^ 0x27d4eb2d, HUMAN_PROXY) : null;
  }

  get state(): MatchState {
    return this.curr;
  }

  get piloted(): boolean {
    return this.opts.autopilot;
  }

  /** Replaces the state without blending from the old one (tutorial staging). */
  reset(state: MatchState): void {
    this.curr = state;
    this.prev = state;
  }

  /** The last hint plus every press it held since the previous call, so a one-tick press is not missed by a slower reader. */
  takeHint(): number {
    const bits = this.hint | this.hintPresses;
    this.hintPresses = 0;
    return bits;
  }

  frame(dtMs: number, read: () => number): Frame {
    const n = this.clock.advance(dtMs);
    const events: SimEvent[] = [];
    const ticks: MatchState[] = [];
    for (let i = 0; i < n; i++) {
      const piloted = this.opts.autopilot && this.pilot !== null;
      if (this.opts.pilotHint && this.pilot) {
        this.hint = aiInput(viewFor(this.curr, 0), 0, this.pilot);
        this.hintPresses |= this.hint & EDGE_BITS;
      }
      const raw = piloted ? aiInput(viewFor(this.curr, 0), 0, this.pilot!) : read();
      const mine = this.inputFilter ? this.inputFilter(raw, this.curr, piloted) : raw;
      const theirs = this.opts.mode === 'match' && this.opponentActive ? aiInput(viewFor(this.curr, 1), 1, this.ai) : 0;
      this.prev = this.curr;
      this.curr = step(this.curr, [mine, theirs]);
      events.push(...this.curr.events);
      ticks.push(this.curr);
    }
    return { prev: this.prev, curr: this.curr, alpha: this.clock.alpha, events, ticks };
  }

  dispose(): void {}
}
