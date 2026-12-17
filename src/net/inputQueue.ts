import { EDGE_BITS, sanitizeBits } from '../sim/input';
import { INPUT_QUEUE_CAP } from './protocol';

/**
 * Server-side input buffer for one player. The server takes exactly one input per tick.
 * Empty queue: the last input repeats. Over capacity: the oldest input is dropped and its press bits (shot keys, lunge, dive) carried forward.
 */
export class InputQueue {
  private queue: { seq: number; bits: number }[] = [];
  private nextSeq = 0;
  private last = 0;
  private ackSeq = -1;

  /** `seq` numbers the first entry of `bits`; already-seen sequence numbers are ignored. */
  push(seq: number, bits: readonly number[]): void {
    bits.forEach((raw, i) => {
      const s = seq + i;
      if (s < this.nextSeq) return;
      this.nextSeq = s + 1;
      this.queue.push({ seq: s, bits: sanitizeBits(raw) });
    });
    while (this.queue.length > INPUT_QUEUE_CAP) {
      const dropped = this.queue.shift()!;
      const head = this.queue[0];
      head.bits |= dropped.bits & EDGE_BITS;
      this.ackSeq = dropped.seq;
    }
  }

  take(): number {
    const next = this.queue.shift();
    if (!next) return this.last;
    this.last = next.bits;
    this.ackSeq = next.seq;
    return next.bits;
  }

  /** Highest input sequence number already applied (or dropped). */
  get ack(): number {
    return this.ackSeq;
  }

  get lastBits(): number {
    return this.last;
  }

  get size(): number {
    return this.queue.length;
  }

  /** Discards queued inputs (used when the player reconnects); they count as acknowledged. */
  reset(): void {
    this.queue = [];
    this.last = 0;
    this.ackSeq = this.nextSeq - 1;
  }
}
