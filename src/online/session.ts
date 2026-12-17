import { Predictor } from '../net/prediction';
import { MAX_INPUT_BATCH } from '../net/protocol';
import type { MatchState, Side, SimEvent } from '../sim/types';
import { TickClock, type Frame, type Session } from '../game/session';
import type { RoomClient } from './client';

/** Per-frame share of the distance the drawn opponent closes towards its predicted position. */
const OPP_SMOOTH = 0.35;

/** Online match view: local prediction on top of server snapshots, with the opponent smoothed. */
export class OnlineSession implements Session {
  private readonly pred: Predictor;
  private readonly clock: TickClock;
  private prev: MatchState | null = null;
  private paused = false;
  private opp: { x: number; z: number } | null = null;

  constructor(readonly viewer: Side, speed: number, private readonly client: RoomClient) {
    this.pred = new Predictor(viewer);
    this.clock = new TickClock(speed);
  }

  snapshot(state: MatchState, ack: number, oppLast: number, paused: boolean): void {
    this.paused = paused;
    this.pred.snapshot(state, ack, oppLast);
  }

  /** After a reconnect the server numbers inputs from its acknowledged sequence again. */
  reset(): void {
    this.pred.reset();
    this.prev = null;
  }

  get state(): MatchState | null {
    return this.pred.state;
  }

  get unacked(): number {
    return this.pred.unacked;
  }

  frame(dtMs: number, read: () => number): Frame | null {
    const n = this.clock.advance(dtMs);
    const events: SimEvent[] = [];
    if (!this.paused && this.client.open) {
      let first = -1;
      const batch: number[] = [];
      for (let i = 0; i < n; i++) {
        const before = this.pred.state;
        const bits = read();
        const seq = this.pred.local(bits);
        if (seq === null) break;
        if (first < 0) first = seq;
        batch.push(bits);
        this.prev = before;
        events.push(...this.pred.state!.events);
        if (batch.length === MAX_INPUT_BATCH) {
          this.client.send({ t: 'input', seq: first, bits: batch.splice(0) });
          first = -1;
        }
      }
      if (batch.length > 0) this.client.send({ t: 'input', seq: first, bits: batch });
    }
    const curr = this.pred.state;
    if (!curr) return null;
    const prev = this.prev ?? curr;
    return { prev: this.smoothed(prev, false), curr: this.smoothed(curr, true), alpha: this.paused ? 1 : this.clock.alpha, events };
  }

  /** Returns a copy whose opponent position eases towards the predicted one instead of jumping on corrections. */
  private smoothed(s: MatchState, advance: boolean): MatchState {
    const side = this.viewer === 0 ? 1 : 0;
    const target = s.players[side];
    if (!this.opp || Math.hypot(target.x - this.opp.x, target.z - this.opp.z) > 2) this.opp = { x: target.x, z: target.z };
    else if (advance) {
      this.opp = { x: this.opp.x + (target.x - this.opp.x) * OPP_SMOOTH, z: this.opp.z + (target.z - this.opp.z) * OPP_SMOOTH };
    }
    const players = [...s.players] as MatchState['players'];
    players[side] = { ...target, x: this.opp.x, z: this.opp.z };
    return { ...s, players };
  }

  dispose(): void {}
}
