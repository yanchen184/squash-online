import { test } from 'vitest';
import { writeFileSync } from 'node:fs';
import { aiInput, createAi, viewFor } from '../../../src/sim/ai';
import { createMatch, step } from '../../../src/sim/match';
import { lineupStyles } from '../../../src/game/characters';
import type { MatchState } from '../../../src/sim/types';

const STRIDE = 97;
const REPLAY = 90;

function line(s: MatchState): string {
  const f = (n: number) => n.toFixed(9);
  const b = s.ball;
  const p = s.players;
  return [s.tick, s.phase, s.phaseT, s.rng >>> 0, f(b.p.x), f(b.p.y), f(b.p.z), f(b.v.x), f(b.v.y), f(b.v.z), b.lastHitter, b.shot ?? '-',
    f(p[0].x), f(p[0].z), p[0].swingT, f(p[1].x), f(p[1].z), p[1].swingT, s.score.points.join('-'), s.score.server, s.shotsThisRally, s.lets].join(' ');
}

// Writes server-style JSON snapshots taken every STRIDE ticks of an AI match, the next REPLAY inputs and the expected
// per-tick lines; the C# side (simreport "snapshot") decodes each snapshot, replays the inputs and compares the lines.
test('snapshot', () => {
  const seeds = (process.env.SNAP_SEEDS ?? '777,4242').split(',').map(Number);
  const out: string[] = [];
  for (const seed of seeds) {
    let s = createMatch({ mode: 'match', bestOf: 1, seed, firstServer: (seed & 1) as 0 | 1, styles: lineupStyles(['baobo', 'xiaobai']) });
    const m0 = createAi(seed + 1, 'hard');
    const m1 = createAi(seed + 2, 'normal');
    const inputs: [number, number][] = [];
    const states: MatchState[] = [s];
    for (let t = 0; t < 60 * 60 * 20 && s.phase !== 'matchover'; t++) {
      const a = aiInput(viewFor(s, 0), 0, m0);
      const b = aiInput(viewFor(s, 1), 1, m1);
      inputs.push([a, b]);
      s = step(s, [a, b]);
      states.push(s);
    }
    for (let i = STRIDE; i + REPLAY < states.length; i += STRIDE) {
      const json = JSON.stringify(states[i]);
      const expect = states.slice(i + 1, i + 1 + REPLAY).map(line);
      out.push(JSON.stringify({ seed, state: JSON.parse(json), inputs: inputs.slice(i, i + REPLAY), expect }));
    }
  }
  writeFileSync(process.env.SNAP_OUT ?? 'snapshots-ts.jsonl', out.join('\n') + '\n');
});
