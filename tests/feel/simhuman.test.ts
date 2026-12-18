import { describe, expect, it } from 'vitest';
import { mkdirSync, writeFileSync } from 'node:fs';
import {
  BASELINE_TUNE, EXPERT_HUMAN, NOVICE_HUMAN, playHuman, SHOT_KEYS, spread, tallyRate, TIMING_BUCKETS, WALL_MIX,
  type HumanReport, type IntentKey, type Tally,
} from '../../scripts/feel/simhuman';
import { intentTable, landingPlot, missTable, SUMMARY_HEAD, summaryRow } from '../../scripts/feel/report';
import { DEFAULT_TUNE } from '../../src/game/pulltune';

const POINTS = 500;
const WALL_POINTS = 300;
const OUT = 'tmp/feel';
const GAP_SEEDS = [11, 23, 37, 41, 53, 67];
const GAP_POINTS = 600;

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
      '## 六種球路：合法回球率（拉出對應球種的比例）', '', ...intentTable(runs, SHOT_KEYS), '',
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
    expect.soft(err.mean, '落點超出預覽圈平均 < 0.3 m').toBeLessThan(0.3);
    expect.soft(err.p90, '落點超出預覽圈 p90 < 0.3 m').toBeLessThan(0.3);
    const inside = novice.landingErrors.filter((e) => e.offCentre <= e.spread + 0.3).length / novice.landingErrors.length;
    process.stdout.write(`落點在準度圈內（+0.3 m）比例 ${(inside * 100).toFixed(1)}%\n`);
    expect.soft(inside, '落點在準度圈內 ≥ 90%').toBeGreaterThanOrEqual(0.9);
    expect.soft(novice.swingLag.max, '放開到揮拍 ≤ 1 frame').toBeLessThanOrEqual(1);
    expect.soft(expert.swingLag.max, '老手放開到揮拍 ≤ 1 frame').toBeLessThanOrEqual(1);
    expect.soft(novice.swingLag.unswung + expert.swingLag.unswung, '回合還在時就緒放開一定揮拍').toBe(0);
  });

  it('keeps experts at least 5 points ahead of novices over six seeds against easy AI', () => {
    const rate = (model: typeof NOVICE_HUMAN): number => GAP_SEEDS
      .map((seed) => playHuman({ points: GAP_POINTS, opponent: 'easy', tune: DEFAULT_TUNE, snap: DEFAULT_TUNE.snap.easy, model, seed }).returnRate)
      .reduce((a, b) => a + b, 0) / GAP_SEEDS.length;
    const novice = rate(NOVICE_HUMAN);
    const expert = rate(EXPERT_HUMAN);
    process.stdout.write(`六個 seed 平均回球率：新手 ${(novice * 100).toFixed(2)}%、老手 ${(expert * 100).toFixed(2)}%\n`);
    expect(expert - novice, '老手回球率比新手高 ≥ 5 個百分點').toBeGreaterThanOrEqual(0.05);
  });

  it('returns more from a planted stance than on the run, and less the further off the timing', () => {
    const add = (a: Tally, b: Tally): Tally => ({ ok: a.ok + b.ok, bad: a.bad + b.bad });
    const runs = [NOVICE_HUMAN, EXPERT_HUMAN].flatMap((model) => GAP_SEEDS.slice(0, 3)
      .map((seed) => playHuman({ points: POINTS, opponent: 'easy', tune: DEFAULT_TUNE, snap: DEFAULT_TUNE.snap.easy, model, seed, paired: true })));
    const still = runs.map((r) => r.byFootwork.still).reduce(add);
    const moving = runs.map((r) => r.byFootwork.moving).reduce(add);
    const pairedStill = runs.map((r) => r.paired.still).reduce(add);
    const pairedMoving = runs.map((r) => r.paired.moving).reduce(add);
    const timing = TIMING_BUCKETS.map((_, i) => runs.map((r) => r.byTiming[i]).reduce(add));
    const pct = (t: Tally): string => `${(tallyRate(t) * 100).toFixed(1)}%（${t.ok + t.bad} 拍）`;
    const lines = [
      '## 站穩 vs 跑動、時機誤差：擊到球後的合法回球率', '',
      '| 分組 | 回球率 |', '|---|---|',
      `| 站穩（速度 < 20% 極速） | ${pct(still)} |`,
      `| 跑動中（速度 ≥ 50% 極速） | ${pct(moving)} |`,
      `| 同一拍重播：站定擊球 | ${pct(pairedStill)} |`,
      `| 同一拍重播：全速橫跑擊球 | ${pct(pairedMoving)} |`,
      ...TIMING_BUCKETS.map((b, i) => `| 時機誤差 ${i === 0 ? 0 : TIMING_BUCKETS[i - 1]}–${Math.min(1, b)} | ${pct(timing[i])} |`),
      '',
    ].join('\n');
    mkdirSync(OUT, { recursive: true });
    writeFileSync(`${OUT}/footwork.md`, lines);
    process.stdout.write(`\n${lines}\n`);
    expect.soft(tallyRate(pairedStill) - tallyRate(pairedMoving), '同一拍站定比全速跑動回球率高 ≥ 3 點').toBeGreaterThanOrEqual(0.03);
    for (let i = 1; i < timing.length; i++) {
      expect.soft(tallyRate(timing[i]), `時機誤差第 ${i + 1} 組回球率低於第 ${i} 組`).toBeLessThan(tallyRate(timing[i - 1]));
    }
  });

  it('returns side-wall and back-wall shots', () => {
    const easy = { tune: DEFAULT_TUNE, snap: DEFAULT_TUNE.snap.easy, mix: WALL_MIX };
    const walls: readonly IntentKey[] = ['boast', 'rboast', 'backwall'];
    const runs: [string, HumanReport][] = [
      ['新手 vs easy（只打牆球）', playHuman({ points: WALL_POINTS, opponent: 'easy', ...easy, model: NOVICE_HUMAN })],
      ['老手 vs easy（只打牆球）', playHuman({ points: WALL_POINTS, opponent: 'easy', ...easy, model: EXPERT_HUMAN })],
    ];
    const report = [
      '## 牆球：合法回球率（拉出對應球種的比例）', '', ...intentTable(runs, walls), '',
      ...SUMMARY_HEAD, ...runs.map(([n, r]) => summaryRow(n, r)), '',
    ].join('\n');
    mkdirSync(OUT, { recursive: true });
    writeFileSync(`${OUT}/walls.md`, report);
    process.stdout.write(`\n${report}\n`);

    for (const [name, r] of runs) {
      for (const k of walls) {
        const i = r.intents[k];
        expect.soft(i.released, `${name} ${k} 有出手`).toBeGreaterThan(20);
        expect.soft(i.mapped / i.released, `${name} ${k} 拉對 ≥ 90%`).toBeGreaterThanOrEqual(0.9);
        expect.soft(i.legal / i.released, `${name} ${k} 合法回球 ≥ 60%`).toBeGreaterThanOrEqual(0.6);
      }
    }
  });
});
