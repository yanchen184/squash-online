import { test } from 'vitest';
import { writeFileSync } from 'node:fs';
import { aiInput, createAi, viewFor } from '../../../src/sim/ai';
import { createMatch, step } from '../../../src/sim/match';

// Writes one line per tick (ball position, both players, score) for an AI-vs-AI match; compared against the C# port.
test('trace', () => {
  const seeds = (process.env.TRACE_SEEDS ?? '12345').split(',').map(Number);
  const lines: string[] = [];
  for (const seed of seeds) {
    let s = createMatch({ mode: 'match', bestOf: 1, seed });
    const m0 = createAi(seed + 1, 'hard');
    const m1 = createAi(seed + 2, 'normal');
    for (let t = 0; t < 60 * 60 * 20 && s.phase !== 'matchover'; t++) {
      const a = aiInput(viewFor(s, 0), 0, m0);
      const b = aiInput(viewFor(s, 1), 1, m1);
      s = step(s, [a, b]);
      const f = (n: number) => n.toFixed(6);
      lines.push(`${seed} ${s.tick} ${a} ${b} ${s.phase} ${f(s.ball.p.x)} ${f(s.ball.p.y)} ${f(s.ball.p.z)} ${f(s.players[0].x)} ${f(s.players[0].z)} ${f(s.players[1].x)} ${f(s.players[1].z)} ${s.score.points.join('-')}`);
    }
  }
  writeFileSync(process.env.TRACE_OUT ?? 'trace-ts.txt', lines.join('\n') + '\n');
});
