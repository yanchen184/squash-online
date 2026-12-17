import { describe, expect, it } from 'vitest';
import { mkdirSync, writeFileSync } from 'node:fs';
import { BASELINE_TUNE, playHuman, type HumanReport } from '../../scripts/feel/simhuman';
import { DEFAULT_TUNE } from '../../src/game/pulltune';

const POINTS = 200;

function line(name: string, r: HumanReport): string {
  const m = Object.entries(r.misses).filter(([, n]) => n > 0).map(([k, n]) => `${k} ${n}`).join(', ');
  return `| ${name} | ${(r.returnRate * 100).toFixed(1)}% | ${r.avgShots.toFixed(2)} | ${r.pointsWon}/${r.points} | ${r.avgWaited.toFixed(1)} | ${m} |`;
}

describe(`simulated person in simple mode (${POINTS} points each)`, { timeout: 600_000 }, () => {
  it('reaches ≥ 4 shots per point and ≥ 70% returns against easy AI', () => {
    const runs = {
      'easy, before': playHuman({ points: POINTS, opponent: 'easy', tune: BASELINE_TUNE, snap: 0 }),
      'easy, after': playHuman({ points: POINTS, opponent: 'easy', tune: DEFAULT_TUNE, snap: DEFAULT_TUNE.snap.easy }),
      'normal, before': playHuman({ points: POINTS, opponent: 'normal', tune: BASELINE_TUNE, snap: 0 }),
      'normal, after': playHuman({ points: POINTS, opponent: 'normal', tune: DEFAULT_TUNE, snap: DEFAULT_TUNE.snap.normal }),
    };
    const table = [
      '| run | return rate | shots/point | points won | buffered ticks | lost points by cause |',
      '|---|---|---|---|---|---|',
      ...Object.entries(runs).map(([k, r]) => line(k, r)),
    ].join('\n');
    mkdirSync('tmp', { recursive: true });
    writeFileSync('tmp/simhuman-report.md', `${table}\n`);
    console.info(table);
    const after = runs['easy, after'];
    expect(after.avgShots).toBeGreaterThanOrEqual(4);
    expect(after.returnRate).toBeGreaterThanOrEqual(0.7);
  });
});
