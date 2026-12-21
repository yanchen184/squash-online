/** Facts from one finished match, used for daily goals and XP. */
export interface MatchFacts {
  readonly won: boolean;
  /** Player hits with perfect timing. */
  readonly perfect: number;
  /** Longest rally in shots. */
  readonly longest: number;
  /** Player kill shots. */
  readonly kills: number;
  /** Tour stars earned (0 outside a tour). */
  readonly stars: number;
}

export const DAILY_IDS = ['wins', 'perfect', 'rally', 'kills', 'stars', 'play'] as const;
export type DailyId = (typeof DAILY_IDS)[number];

interface DailyGoal {
  readonly target: number;
  /** Chinese text with {0} for the target; shown through tr(). */
  readonly label: string;
  readonly gain: (f: MatchFacts) => number;
}

export const DAILY_GOALS: Readonly<Record<DailyId, DailyGoal>> = {
  wins: { target: 2, label: '贏 {0} 場比賽', gain: (f) => (f.won ? 1 : 0) },
  perfect: { target: 15, label: '打出 {0} 次完美擊球', gain: (f) => f.perfect },
  rally: { target: 12, label: '打出 {0} 拍以上的長回合', gain: (f) => f.longest },
  kills: { target: 5, label: '打出 {0} 次殺球', gain: (f) => f.kills },
  stars: { target: 3, label: '在巡迴賽拿到 {0} 顆星', gain: (f) => f.stars },
  play: { target: 3, label: '完成 {0} 場比賽', gain: () => 1 },
};

/** The rally goal tracks the best rally of the day; the others add up. */
export function addProgress(id: DailyId, count: number, f: MatchFacts): number {
  const gain = DAILY_GOALS[id].gain(f);
  const next = id === 'rally' ? Math.max(count, gain) : count + gain;
  return Math.min(DAILY_GOALS[id].target, next);
}

/** Three goals per day, the same for everyone on that date. */
export function dailyFor(day: string): DailyId[] {
  let h = 2166136261;
  for (const ch of day) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  const pool = [...DAILY_IDS];
  const picked: DailyId[] = [];
  while (picked.length < 3) {
    h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0;
    picked.push(pool.splice(h % pool.length, 1)[0]!);
  }
  return picked;
}

/** Local calendar date as YYYY-MM-DD. */
export function dayKey(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

/** The calendar day before `day` (YYYY-MM-DD). */
export function previousDay(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  return dayKey(new Date(y!, m! - 1, d! - 1));
}
