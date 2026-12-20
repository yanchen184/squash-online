import { test } from 'vitest';
import { DEFAULT_TUNE } from '../../../src/game/pulltune';
import { EXPERT_HUMAN, NOVICE_HUMAN, playHuman } from '../../../scripts/feel/simhuman';

const SEEDS = [11, 23, 37, 41, 53, 67];
const POINTS = Number(process.env.HUMAN_POINTS ?? 0);

test.skipIf(!POINTS)('web return rate per seed', { timeout: 1_800_000 }, () => {
  for (const [name, model] of [['novice', NOVICE_HUMAN], ['expert', EXPERT_HUMAN]] as const) {
    let sum = 0;
    for (const seed of SEEDS) {
      const r = playHuman({ points: POINTS, opponent: 'easy', tune: DEFAULT_TUNE, snap: DEFAULT_TUNE.snap.easy, model, seed });
      sum += r.returnRate;
      process.stdout.write(`${name} seed ${seed}: returnRate ${r.returnRate.toFixed(6)} points ${r.points} won ${r.pointsWon} avgShots ${r.avgShots.toFixed(4)}\n`);
    }
    process.stdout.write(`${name} mean returnRate ${(sum / SEEDS.length).toFixed(6)}\n`);
  }
});
