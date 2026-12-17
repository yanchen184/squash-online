import { appendFileSync, mkdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { histogram, shareBelow, staminaReport, type StaminaReport } from '../scripts/stamina-report';
import type { Difficulty } from '../src/sim/ai';
import type { PlayStyle } from '../src/sim/types';

const POINTS = 200;
const LEVELS: Difficulty[] = ['easy', 'normal', 'hard'];
const STYLES: PlayStyle[] = ['allround', 'power', 'speed', 'control'];
const NAMES: Record<PlayStyle, string> = { allround: '達達', power: '小白', speed: '包柏', control: '吉米' };
const pct = (v: number): string => `${(v * 100).toFixed(0)}%`;
const ms = (v: number): string => v.toFixed(2);

describe(`stamina in AI vs AI (${POINTS} points per difficulty)`, { timeout: 600_000 }, () => {
  const reports = new Map<Difficulty, StaminaReport>();
  const report = (d: Difficulty): StaminaReport => {
    if (!reports.has(d)) reports.set(d, staminaReport(POINTS, d, d));
    return reports.get(d)!;
  };

  it('normal and hard leave at least 30% of point ends under 40; long rallies end lower', () => {
    for (const d of ['normal', 'hard'] as const) {
      const r = report(d);
      expect(r.points).toBe(POINTS);
      expect(shareBelow(r.endStamina, 40)).toBeGreaterThanOrEqual(0.3);
      expect(shareBelow(r.longEnd, 40)).toBeGreaterThan(shareBelow(r.endStamina, 40));
    }
  });

  it('tired players sprint slower than fresh ones, and the one made to run tires more', () => {
    for (const d of LEVELS) {
      const r = report(d);
      expect(r.sprintSpeed.tired).toBeGreaterThan(0);
      expect(r.sprintSpeed.tired).toBeLessThan(r.sprintSpeed.fresh * 0.85);
      expect(r.ranMore).toBeGreaterThan(r.ranLess);
    }
    mkdirSync('tmp', { recursive: true });
    const rows = LEVELS.map((d) => {
      const r = report(d);
      const h = histogram(r.endStamina).map((n) => pct(n / r.endStamina.length)).join(' / ');
      return `| ${d} | ${r.points} | ${h} | ${pct(shareBelow(r.endStamina, 40))} | ${pct(shareBelow(r.endStamina, 20))} | ${pct(shareBelow(r.longEnd, 40))} (${r.longEnd.length / 2} 分) | ${ms(r.sprintSpeed.fresh)} / ${ms(r.sprintSpeed.low)} / ${ms(r.sprintSpeed.tired)} | ${ms(r.moveSpeed.fresh)} / ${ms(r.moveSpeed.low)} / ${ms(r.moveSpeed.tired)} | ${r.ranMore.toFixed(1)} / ${r.ranLess.toFixed(1)} |`;
    });
    appendFileSync('tmp/stamina-metrics.md', [
      '| 難度 | 分數 | 每分結束體力分佈 0–20 / 20–40 / 40–60 / 60–80 / 80+ | <40 | <20 | ≥8 拍回合 <40 | 衝刺 p90 m/s 滿 / 低 / 累 | 平均移動 m/s 滿 / 低 / 累 | 回合內掉體力 跑多 / 跑少 |',
      '|---|---|---|---|---|---|---|---|---|', ...rows, ''].join('\n'));
  });
});

/** Six pairings both ways round; slow, so only with STAMINA_PAIRS=<points per side>. */
describe.runIf(process.env.STAMINA_PAIRS)('play-style pairings', { timeout: 3_600_000 }, () => {
  it('every pairing wins 40–60% of points', () => {
    const pts = Number(process.env.STAMINA_PAIRS);
    const rows: string[] = [];
    for (let i = 0; i < STYLES.length; i++) {
      for (let j = i + 1; j < STYLES.length; j++) {
        const a = staminaReport(pts, 'normal', 'normal', [STYLES[i], STYLES[j]], 3);
        const b = staminaReport(pts, 'normal', 'normal', [STYLES[j], STYLES[i]], 5);
        const share = (a.won[0] + b.won[1]) / (a.points + b.points);
        rows.push(`| ${NAMES[STYLES[i]]} vs ${NAMES[STYLES[j]]} | ${a.points + b.points} | ${pct(share)} | ${a.matches[0] + b.matches[1]} : ${a.matches[1] + b.matches[0]} |`);
        expect(share).toBeGreaterThanOrEqual(0.4);
        expect(share).toBeLessThanOrEqual(0.6);
      }
    }
    mkdirSync('tmp', { recursive: true });
    appendFileSync('tmp/stamina-metrics.md', [
      '| 對戰（普通 AI，雙方換邊各打一半） | 分數 | 前者得分率 | 勝場 前者 : 後者 |', '|---|---|---|---|', ...rows, ''].join('\n'));
  });
});
