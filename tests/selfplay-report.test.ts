import { describe, expect, it } from 'vitest';
import { appendFileSync, mkdirSync } from 'node:fs';
import { selfPlay, type SelfPlayReport } from '../scripts/selfplay';
import { AI_PROFILES, HUMAN_PROXY, type Difficulty } from '../src/sim/ai';

const RALLIES = 300;
const LEVELS: Difficulty[] = ['easy', 'normal', 'hard'];

describe('AI difficulty parameters', () => {
  it('get stricter from easy to hard on every axis', () => {
    const [e, n, h] = LEVELS.map((d) => AI_PROFILES[d]);
    expect(e.reaction).toBeGreaterThan(n.reaction);
    expect(n.reaction).toBeGreaterThan(h.reaction);
    expect(e.noise).toBeGreaterThan(n.noise);
    expect(n.noise).toBeGreaterThan(h.noise);
    expect(e.timingErr).toBeGreaterThan(n.timingErr);
    expect(n.timingErr).toBeGreaterThan(h.timingErr);
    expect(e.duty).toBeLessThan(n.duty);
    expect(n.duty).toBeLessThan(h.duty);
    expect(e.tactics).toBeLessThan(n.tactics);
    expect(n.tactics).toBeLessThan(h.tactics);
  });

  it('human proxy has a fixed reaction between normal and easy', () => {
    expect(HUMAN_PROXY.reaction).toBeGreaterThan(AI_PROFILES.normal.reaction);
    expect(HUMAN_PROXY.reaction).toBeLessThan(AI_PROFILES.easy.reaction);
  });
});

describe(`human proxy vs each difficulty (${RALLIES} rallies)`, { timeout: 300_000 }, () => {
  const reports = new Map<Difficulty, SelfPlayReport>();
  const report = (d: Difficulty): SelfPlayReport => {
    if (!reports.has(d)) reports.set(d, selfPlay(RALLIES, HUMAN_PROXY, d));
    return reports.get(d)!;
  };

  it('normal averages 5–10 shots per point with every shot type in use', () => {
    const r = report('normal');
    expect(r.rallies).toBe(RALLIES);
    expect(r.avgShots).toBeGreaterThanOrEqual(5);
    expect(r.avgShots).toBeLessThanOrEqual(10);
    for (const shot of ['drive', 'cross', 'drop', 'lob', 'boast'] as const) expect(r.shotMix[shot]).toBeGreaterThan(20);
  });

  it('the proxy wins fewer points as the AI gets harder, and rallies get longer', () => {
    const [e, n, h] = LEVELS.map(report);
    expect(e.won[0]).toBeGreaterThan(n.won[0]);
    expect(n.won[0]).toBeGreaterThan(h.won[0]);
    expect(h.avgShots).toBeGreaterThan(e.avgShots);
    mkdirSync('tmp', { recursive: true });
    const rows = LEVELS.map((d, i) => {
      const r = [e, n, h][i];
      const pct = ((r.won[1] / r.rallies) * 100).toFixed(1);
      return `| ${d} | ${r.avgShots.toFixed(2)} | ${r.longest} | ${r.won[0]}:${r.won[1]} | ${pct}% | ${(r.errorRate * 100).toFixed(0)}% | ${r.calls.let}/${r.calls.stroke}/${r.calls.noLet} |`;
    });
    appendFileSync('tmp/ai-metrics.md', ['| 難度 | 平均拍數 | 最長 | 分數 代理:AI | AI 得分率 | 失誤收尾 | let/stroke/no let |', '|---|---|---|---|---|---|---|', ...rows, ''].join('\n'));
  }, 600_000);
});

const POINTS = 200;

describe(`AI vs AI at each difficulty (${POINTS} points)`, { timeout: 300_000 }, () => {
  let cache: SelfPlayReport[] | null = null;
  const all = (): SelfPlayReport[] => (cache ??= LEVELS.map((d) => selfPlay(POINTS, d, d, 11)));
  const total = (r: SelfPlayReport): number => Object.values(r.shotMix).reduce((a, b) => a + b, 0);
  const errorsPerShot = (r: SelfPlayReport): number =>
    ((r.reasons.tin ?? 0) + (r.reasons.out ?? 0)) / Math.max(1, total(r));

  it('no shot type is more than 40% of all shots, and every rally shot appears', () => {
    for (const r of all()) {
      const n = total(r);
      for (const count of Object.values(r.shotMix)) expect(count / n).toBeLessThanOrEqual(0.4);
      for (const shot of ['drive', 'cross', 'drop', 'lob', 'kill', 'boast', 'rboast'] as const) {
        expect(r.shotMix[shot]).toBeGreaterThan(0);
      }
    }
  });

  it('every level uses all five serves, variants, lunges and dives', () => {
    for (const r of all()) {
      for (const count of Object.values(r.serves)) expect(count).toBeGreaterThan(0);
      expect(r.variants).toBeGreaterThan(0);
      expect(r.lunges).toBeGreaterThan(0);
      expect(r.dives).toBeGreaterThan(0);
    }
  });

  it('experts play longer rallies, more variants and fewer errors per shot than beginners', () => {
    const reports = all();
    const [e, n, h] = reports;
    expect(n.avgShots).toBeGreaterThan(e.avgShots);
    expect(h.avgShots).toBeGreaterThan(e.avgShots);
    expect(h.variants).toBeGreaterThan(n.variants);
    expect(n.variants).toBeGreaterThan(e.variants);
    expect(errorsPerShot(h)).toBeLessThan(errorsPerShot(e));
    mkdirSync('tmp', { recursive: true });
    const rows = reports.map((r, i) => {
      const n = total(r);
      const top = Object.entries(r.shotMix).sort((a, b) => b[1] - a[1])[0];
      const mix = Object.entries(r.shotMix).map(([k, v]) => `${k} ${((v / n) * 100).toFixed(0)}%`).join(' ');
      return `| ${LEVELS[i]} | ${r.avgShots.toFixed(2)} | ${r.longest} | ${(errorsPerShot(r) * 100).toFixed(1)}% | ${(r.errorRate * 100).toFixed(0)}% | ${top[0]} ${((top[1] / n) * 100).toFixed(0)}% | ${r.variants}/${r.denied} | ${r.lunges} | ${r.dives} | ${r.clears} | ${mix} |`;
    });
    appendFileSync('tmp/ai-metrics.md', [
      '| 難度 | 平均拍數 | 最長 | 每拍失誤 | 失誤收尾 | 最高球種 | 變化/拒絕 | 弓步 | 撲救 | 讓位 | 球種分佈 |',
      '|---|---|---|---|---|---|---|---|---|---|---|', ...rows, ''].join('\n'));
  });
});
