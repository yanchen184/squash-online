import { isOver, step } from '../sim/match';
import { TICK_RATE } from '../sim/constants';
import type { MatchState, Side } from '../sim/types';

/** Prediction stops running ahead once this many inputs wait for the server; each snapshot replays all of them. */
export const MAX_UNACKED = 2 * TICK_RATE;

/**
 * Client-side prediction. Keeps the inputs the server has not applied yet and replays them on top of each
 * authoritative snapshot, assuming the opponent keeps holding the input the server last saw from them.
 */
export class Predictor {
  private pending: { seq: number; bits: number }[] = [];
  private nextSeq = 0;
  private oppBits = 0;
  state: MatchState | null = null;

  constructor(private readonly seat: Side) {}

  /** Applies a local input immediately and returns its sequence number for sending; null before the first snapshot, after the match ended, or once MAX_UNACKED inputs are waiting. */
  local(bits: number): number | null {
    if (!this.state || isOver(this.state) || this.pending.length >= MAX_UNACKED) return null;
    const seq = this.nextSeq++;
    this.pending.push({ seq, bits });
    this.state = step(this.state, this.inputs(bits));
    return seq;
  }

  /** The first snapshot after reset() also sets where input numbering continues. */
  snapshot(state: MatchState, ack: number, oppLast: number): void {
    if (!this.state) this.resumeFrom(ack);
    this.oppBits = oppLast;
    this.pending = isOver(state) ? [] : this.pending.filter((p) => p.seq > ack);
    let s = state;
    for (const p of this.pending) s = step(s, this.inputs(p.bits));
    this.state = s;
  }

  /** Inputs not yet acknowledged by the server. */
  get unacked(): number {
    return this.pending.length;
  }

  reset(): void {
    this.pending = [];
    this.state = null;
  }

  /** After a reconnect: continue numbering after the server's acknowledged sequence. */
  resumeFrom(ack: number): void {
    this.pending = [];
    this.nextSeq = ack + 1;
  }

  private inputs(mine: number): [number, number] {
    return this.seat === 0 ? [mine, this.oppBits] : [this.oppBits, mine];
  }
}
