import { CENTER_X, COURT_L, COURT_W, SHORT_LINE } from '../../src/sim/constants';
import { Canvas, type Rgb } from './png';
import { INTENT_KEYS, MISS_REASONS, spread, type HumanReport, type IntentKey, type Landing, type MissReason } from './simhuman';

export const MISS_TEXT: Record<MissReason, string> = {
  unreached: '沒追到', late: '揮拍太晚', early: '揮拍太早', tin: '下網(tin)', out: '出界', serveFault: '發球失誤', other: '其他',
};

export const SHOT_TEXT: Record<IntentKey, string> = {
  drive: '抽球', lob: '高球', drop: '短球', kill: '殺球', boast: '反角', rboast: '逆反角', backwall: '後牆球',
};

const pct = (x: number): string => `${(x * 100).toFixed(1)}%`;

/** One row of the summary table. */
export function summaryRow(name: string, r: HumanReport): string {
  const err = spread(r.landingErrors.map((e) => e.metres));
  return `| ${name} | ${r.points} | ${pct(r.returnRate)} | ${r.avgShots.toFixed(2)} | ${err.mean.toFixed(3)} / ${err.p90.toFixed(3)} | ${r.swingLag.max}（${r.swingLag.n} 次，沒揮 ${r.swingLag.unswung}） | ${r.avgWaited.toFixed(1)} |`;
}

export const SUMMARY_HEAD = [
  '| 情境 | 分數 | 回球率 | 每分拍數 | 落點超出預覽圈 平均/p90 (m) | 放開到揮拍 最大 (frame) | 預拉緩衝 平均 (tick) |',
  '|---|---|---|---|---|---|---|',
];

export function missTable(runs: readonly [string, HumanReport][]): string[] {
  return [
    `| 情境 | ${MISS_REASONS.map((m) => MISS_TEXT[m]).join(' | ')} |`,
    `|---|${MISS_REASONS.map(() => '---').join('|')}|`,
    ...runs.map(([name, r]) => {
      const lost = Math.max(1, r.points - r.pointsWon);
      return `| ${name} | ${MISS_REASONS.map((m) => `${r.misses[m]} (${pct(r.misses[m] / lost)})`).join(' | ')} |`;
    }),
  ];
}

export function intentTable(runs: readonly [string, HumanReport][], keys: readonly IntentKey[] = INTENT_KEYS): string[] {
  return [
    `| 情境 | ${keys.map((k) => SHOT_TEXT[k]).join(' | ')} |`,
    `|---|${keys.map(() => '---').join('|')}|`,
    ...runs.map(([name, r]) => `| ${name} | ${keys.map((k) => {
      const i = r.intents[k];
      return `${pct(i.legal / Math.max(1, i.released))} (拉對 ${pct(i.mapped / Math.max(1, i.released))})`;
    }).join(' | ')} |`),
  ];
}

export const SHOT_COLOR: Record<IntentKey, Rgb> = {
  drive: [31, 119, 180], lob: [44, 160, 44], drop: [214, 39, 40], kill: [148, 103, 189], boast: [255, 127, 14], rboast: [140, 86, 75],
  backwall: [23, 190, 207],
};

/** Top view of the court, front wall at the top, one dot per first bounce coloured by the intended shot. */
export function landingPlot(landings: readonly Landing[]): Buffer {
  const scale = 50;
  const pad = 10;
  const c = new Canvas(Math.round(COURT_W * scale) + pad * 2, Math.round(COURT_L * scale) + pad * 2, [250, 250, 247]);
  const X = (x: number): number => pad + x * scale;
  const Z = (z: number): number => pad + z * scale;
  const ink: Rgb = [90, 90, 90];
  c.line(X(0), Z(0), X(COURT_W), Z(0), [200, 30, 30]);
  c.line(X(0), Z(0), X(0), Z(COURT_L), ink);
  c.line(X(COURT_W), Z(0), X(COURT_W), Z(COURT_L), ink);
  c.line(X(0), Z(COURT_L), X(COURT_W), Z(COURT_L), ink);
  c.line(X(0), Z(SHORT_LINE), X(COURT_W), Z(SHORT_LINE), ink);
  c.line(X(CENTER_X), Z(SHORT_LINE), X(CENTER_X), Z(COURT_L), ink);
  for (const l of landings) c.dot(X(l.x), Z(l.z), 2, SHOT_COLOR[l.intent]);
  return c.png();
}
