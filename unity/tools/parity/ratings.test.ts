import { test } from 'vitest';
import { ratingsOf } from '../../../src/game/ratings';

test('print web ratings', () => {
  for (const s of ['speed', 'allround', 'control', 'power'] as const) {
    process.stdout.write(`RATING ${s} ${ratingsOf(s).map((r) => r.score).join(",")}\n`);
  }
});
