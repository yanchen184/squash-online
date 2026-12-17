import { describe, expect, it } from 'vitest';
import { aiInput, createAi, viewFor } from '../src/sim/ai';
import { createMatch, step } from '../src/sim/match';
import { InputQueue } from '../src/net/inputQueue';
import { Predictor } from '../src/net/prediction';
import { parseClientMessage, SNAPSHOT_EVERY } from '../src/net/protocol';
import { IN_DIVE, IN_DROP, IN_LUNGE, IN_VARIANT, INPUT_MASK } from '../src/sim/input';
import type { MatchState } from '../src/sim/types';

interface Packet { at: number; seq: number; bits: number[] }
interface Snap { at: number; state: MatchState; ack: number; oppLast: number }

/**
 * Two simulated clients driven by AIs send inputs with latency; a simulated server consumes one input per tick.
 * Each client predicts locally and reconciles to delayed snapshots. After `ticks` the clients stop sending and
 * the run continues until every input and snapshot has been delivered.
 */
function run(ticks: number, latency: [number, number]) {
  let server = createMatch({ mode: 'match', bestOf: 3, seed: 42 });
  const history = new Map<number, MatchState>([[server.tick, server]]);
  const queues = [new InputQueue(), new InputQueue()];
  const predictors = [new Predictor(0), new Predictor(1)];
  const ais = [createAi(3, 'hard'), createAi(9, 'normal')];
  const inFlight: Packet[][] = [[], []];
  const snaps: Snap[][] = [[], []];
  predictors.forEach((p) => p.snapshot(server, -1, 0));
  let ownErr = 0;
  let mismatches = 0;
  const settle = ticks + 40;
  for (let t = 0; t < settle; t++) {
    for (const seat of [0, 1] as const) {
      const pred = predictors[seat];
      const bits = t < ticks ? aiInput(viewFor(pred.state!, seat), seat, ais[seat]) : 0;
      const seq = pred.local(bits)!;
      inFlight[seat].push({ at: t + latency[seat], seq, bits: [bits] });
    }
    for (const seat of [0, 1] as const) {
      inFlight[seat].filter((p) => p.at <= t).forEach((p) => queues[seat].push(p.seq, p.bits));
      inFlight[seat] = inFlight[seat].filter((p) => p.at > t);
    }
    server = step(server, [queues[0].take(), queues[1].take()]);
    history.set(server.tick, server);
    if (t % SNAPSHOT_EVERY === 0) {
      for (const seat of [0, 1] as const) {
        snaps[seat].push({ at: t + latency[seat], state: server, ack: queues[seat].ack, oppLast: queues[1 - seat].lastBits });
      }
    }
    for (const seat of [0, 1] as const) {
      snaps[seat].filter((s) => s.at <= t).forEach((s) => predictors[seat].snapshot(s.state, s.ack, s.oppLast));
      snaps[seat] = snaps[seat].filter((s) => s.at > t);
      // Compare the prediction with what the server computes for the same tick, once that tick exists.
      const p = predictors[seat].state!;
      const truth = history.get(p.tick);
      if (truth && t < ticks) {
        const d = Math.hypot(p.players[seat].x - truth.players[seat].x, p.players[seat].z - truth.players[seat].z);
        ownErr = Math.max(ownErr, d);
        if (JSON.stringify(p) !== JSON.stringify(truth)) mismatches += 1;
      }
    }
  }
  return { server, history, queues, predictors, ownErr, mismatches };
}

describe('determinism', () => {
  it('the same seed and inputs give byte-identical states', () => {
    const go = () => {
      let s = createMatch({ mode: 'match', bestOf: 3, seed: 11 });
      const ais = [createAi(1, 'hard'), createAi(2, 'hard')];
      for (let i = 0; i < 3000; i++) s = step(s, [aiInput(viewFor(s, 0), 0, ais[0]), aiInput(viewFor(s, 1), 1, ais[1])]);
      return JSON.stringify(s);
    };
    expect(go()).toBe(go());
  });

  it('client prediction replayed from a snapshot equals the server state when the opponent input is known', () => {
    let server = createMatch({ mode: 'match', bestOf: 3, seed: 5 });
    const pred = new Predictor(0);
    pred.snapshot(server, -1, 0);
    const queue = new InputQueue();
    const ai = createAi(4, 'normal');
    const opp = createAi(8, 'normal');
    for (let i = 0; i < 1200; i++) {
      const bits = aiInput(viewFor(pred.state!, 0), 0, ai);
      const seq = pred.local(bits)!;
      queue.push(seq, [bits]);
      const oppBits = aiInput(viewFor(server, 1), 1, opp);
      server = step(server, [queue.take(), oppBits]);
      // Snapshot with zero latency: prediction must match exactly.
      pred.snapshot(server, queue.ack, oppBits);
      expect(JSON.stringify(pred.state)).toBe(JSON.stringify(server));
    }
  });

  it('with latency, each client converges to exactly the server state', () => {
    const { server, queues, predictors, ownErr } = run(1800, [4, 7]);
    expect(queues[0].size + queues[1].size).toBe(0);
    predictors.forEach((p) => {
      // Every pending input is idle, so the server reaches the same state when it plays those ticks idle too.
      let truth = server;
      while (truth.tick < p.state!.tick) truth = step(truth, [0, 0]);
      expect(JSON.stringify(p.state)).toBe(JSON.stringify(truth));
    });
    console.info('prediction max own-player error (m)', ownErr.toFixed(3));
  });

  it('input queue: repeats the last input, ignores duplicates, keeps a dropped swing', () => {
    const q = new InputQueue();
    q.push(0, [1, 1, 1]);
    q.push(1, [1]);
    expect(q.size).toBe(3);
    expect([q.take(), q.take(), q.take(), q.take()]).toEqual([1, 1, 1, 1]);
    expect(q.ack).toBe(2);
    q.push(3, [16, 0, 0, 0, 0, 0, 0, 8]);
    expect(q.size).toBe(6);
    expect(q.take() & 16).toBe(16);
    q.reset();
    expect(q.ack).toBe(10);
    q.push(5, [4]);
    expect(q.size).toBe(0);
  });

  it('input queue keeps dropped shot, lunge and dive presses but not a held variant', () => {
    const q = new InputQueue();
    q.push(0, [IN_DROP | IN_VARIANT, IN_DIVE, IN_LUNGE, 0, 0, 0, 0, 0, 0]);
    const first = q.take();
    expect(first & (IN_DROP | IN_DIVE | IN_LUNGE)).toBe(IN_DROP | IN_DIVE | IN_LUNGE);
    expect(first & IN_VARIANT).toBe(0);
  });

  it('accepts every input bit up to INPUT_MASK and rejects larger values', () => {
    expect(parseClientMessage(JSON.stringify({ t: 'input', seq: 0, bits: [INPUT_MASK] }))).not.toBeNull();
    expect(parseClientMessage(JSON.stringify({ t: 'input', seq: 0, bits: [INPUT_MASK + 1] }))).toBeNull();
  });
});
