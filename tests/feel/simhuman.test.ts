import { describe, expect, it } from 'vitest';
import { mkdirSync, writeFileSync } from 'node:fs';
import { BASELINE_TUNE, EXPERT_HUMAN, NOVICE_HUMAN, playHuman, spread, type HumanReport } from '../../scripts/feel/simhuman';
import { intentTable, landingPlot, missTable, SUMMARY_HEAD, summaryRow } from '../../scripts/feel/report';
import { DEFAULT_TUNE } from '../../src/game/pulltune';

const POINTS = 500;
const OUT = 'tmp/feel';

describe(`simulated players in simple mode (${POINTS} points each)`, { timeout: 900_000 }, () => {
  it('meets the feel targets against easy AI', () => {
    const easy = { tune: DEFAULT_TUNE, snap: DEFAULT_TUNE.snap.easy };
    const normal = { tune: DEFAULT_TUNE, snap: DEFAULT_TUNE.snap.normal };
    const runs: [string, HumanReport][] = [
      ['新手 vs easy（調校前）', playHuman({ points: POINTS, opponent: 'easy', tune: BASELINE_TUNE, snap: 0, model: NOVICE_HUMAN })],
      ['新手 vs easy', playHuman({ points: POINTS, opponent: 'easy', ...easy, model: NOVICE_HUMAN })],
      ['老手 vs easy', playHuman({ points: POINTS, opponent: 'easy', ...easy, model: EXPERT_HUMAN })],
      ['新手 vs normal', playHuman({ points: POINTS, opponent: 'normal', ...normal, model: NOVICE_HUMAN })],
      ['老手 vs normal', playHuman({ points: POINTS, opponent: 'normal', ...normal, model: EXPERT_HUMAN })],
    ];
    const report = [
      '## 指標', '', ...SUMMARY_HEAD, ...runs.map(([n, r]) => summaryRow(n, r)), '',
      '## 失分原因（佔失分）', '', ...missTable(runs), '',
      '## 六種球路：合法回球率（拉出對應球種的比例）', '', ...intentTable(runs), '',
    ].join('\n');
    mkdirSync(OUT, { recursive: true });
    writeFileSync(`${OUT}/report.md`, report);
    const novice = runs[1][1];
    const expert = runs[2][1];
    writeFileSync(`${OUT}/landing.png`, landingPlot(novice.landings));
    process.stdout.write(`\n${report}\n`);

    const err = spread(novice.landingErrors.map((e) => e.metres));
    expect.soft(novice.returnRate, '回球率 ≥ 70%').toBeGreaterThanOrEqual(0.7);
    expect.soft(novice.avgShots, '每分平均拍數 ≥ 4').toBeGreaterThanOrEqual(4);
    expect.soft(err.mean, '預覽落點誤差平均 < 0.3 m').toBeLessThan(0.3);
    expect.soft(err.p90, '預覽落點誤差 p90 < 0.3 m').toBeLessThan(0.3);
    expect.soft(novice.swingLag.max, '放開到揮拍 ≤ 1 frame').toBeLessThanOrEqual(1);
    expect.soft(expert.swingLag.max, '老手放開到揮拍 ≤ 1 frame').toBeLessThanOrEqual(1);
    expect.soft(novice.swingLag.unswung + expert.swingLag.unswung, '回合還在時就緒放開一定揮拍').toBe(0);
    expect.soft(expert.returnRate - novice.returnRate, '老手回球率比新手高 ≥ 5 個百分點').toBeGreaterThanOrEqual(0.05);
  });
});
