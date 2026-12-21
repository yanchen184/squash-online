import { ALL_STAGES } from './tour';

/** Racket skins for the CrazyGames tour. They only change how a swing looks: trail colour and hit flash. */
export const RACKET_IDS = ['standard', 'ember', 'tidal', 'volt', 'sakura', 'frost', 'aurora'] as const;
export type RacketId = (typeof RACKET_IDS)[number];

export type RacketUnlock = { readonly kind: 'stage'; readonly stage: string } | { readonly kind: 'stars'; readonly stars: number };

export interface Racket {
  readonly id: RacketId;
  /** 中文名，英文經 tr() 轉 */
  readonly name: string;
  /** 揮拍殘影的色調 */
  readonly trail: number;
  /** 一般擊球閃光色盤（暗到亮） */
  readonly flash: readonly string[];
  /** 完美擊球閃光色盤 */
  readonly perfect: readonly string[];
  readonly unlock: RacketUnlock | null;
}

export const DEFAULT_RACKET: RacketId = 'standard';

export const RACKETS: readonly Racket[] = [
  {
    id: 'standard', name: '標準拍', trail: 0xbfe3ff, unlock: null,
    flash: ['#0a1a2a', '#16324a', '#2a5a7a', '#4a8ab0', '#8cc8e8', '#d4f0ff', '#ffffff'],
    perfect: ['#2a1a05', '#6a4410', '#b07a1a', '#e8b030', '#ffe066', '#fff6c4', '#ffffff'],
  },
  {
    id: 'ember', name: '餘燼', trail: 0xff8a4a, unlock: { kind: 'stage', stage: 'club-3' },
    flash: ['#2a0a02', '#5c1a06', '#a0360c', '#e0601a', '#ff9a3c', '#ffd49a', '#fff4e0'],
    perfect: ['#2a0602', '#7a1a04', '#d03a0a', '#ff6a1a', '#ffb040', '#ffe8a0', '#ffffff'],
  },
  {
    id: 'tidal', name: '潮汐', trail: 0x4ad8d0, unlock: { kind: 'stars', stars: 6 },
    flash: ['#021a1e', '#063a40', '#0a6a6e', '#18a0a0', '#40d0c8', '#a8f4ec', '#f0fffc'],
    perfect: ['#021428', '#04305c', '#0a5ca0', '#1a90e0', '#50c8ff', '#b4ecff', '#ffffff'],
  },
  {
    id: 'volt', name: '霓虹', trail: 0xc8ff3a, unlock: { kind: 'stage', stage: 'city-2' },
    flash: ['#141e02', '#2c4404', '#4e7a08', '#80c010', '#b8f02a', '#e8ffa0', '#fbfff0'],
    perfect: ['#200228', '#4a0660', '#8a10b0', '#c83cf0', '#e88cff', '#f8d4ff', '#ffffff'],
  },
  {
    id: 'sakura', name: '櫻舞', trail: 0xffa8d0, unlock: { kind: 'stars', stars: 15 },
    flash: ['#2a0614', '#5a1230', '#9a2a58', '#d85a8c', '#ff9cc0', '#ffd8e8', '#fff4f8'],
    perfect: ['#2a0a1a', '#6a1a40', '#b83a78', '#f06aa8', '#ffb0d4', '#ffe8f2', '#ffffff'],
  },
  {
    id: 'frost', name: '霜晶', trail: 0xd0ecff, unlock: { kind: 'stage', stage: 'glass-1' },
    flash: ['#0a1430', '#18285c', '#30509a', '#5a88d0', '#98c4f4', '#dcf0ff', '#ffffff'],
    perfect: ['#101a3a', '#203a7a', '#3a68c0', '#6aa4f0', '#b0dcff', '#eef8ff', '#ffffff'],
  },
  {
    id: 'aurora', name: '北極光', trail: 0x9af0b0, unlock: { kind: 'stars', stars: 27 },
    flash: ['#06142a', '#0c3a4a', '#127060', '#2aa878', '#70e0a0', '#c8ffd8', '#ffffff'],
    perfect: ['#1a0630', '#3a1070', '#4a40c0', '#30a0d0', '#60f0b0', '#d8ffe8', '#ffffff'],
  },
];

export const isRacketId = (v: unknown): v is RacketId => typeof v === 'string' && (RACKET_IDS as readonly string[]).includes(v);

export function racketOf(id: RacketId): Racket {
  return RACKETS.find((r) => r.id === id) ?? RACKETS[0]!;
}

const sumStars = (stars: Readonly<Record<string, number>>): number => Object.values(stars).reduce((a, b) => a + b, 0);

export function isRacketUnlocked(r: Racket, stars: Readonly<Record<string, number>>): boolean {
  if (!r.unlock) return true;
  if (r.unlock.kind === 'stage') return (stars[r.unlock.stage] ?? 0) > 0;
  return sumStars(stars) >= r.unlock.stars;
}

export function unlockedRackets(stars: Readonly<Record<string, number>>): RacketId[] {
  return RACKETS.filter((r) => isRacketUnlocked(r, stars)).map((r) => r.id);
}

export interface RacketGoal {
  readonly racket: Racket;
  /** stars 條件還差幾顆；stage 條件為 0 */
  readonly starsLeft: number;
  /** stage 條件要贏的那一站；stars 條件為 null */
  readonly stage: string | null;
}

/** The locked racket to show as the next goal. Stage goals rank at 3 stars per earlier stage, star goals at their star count. */
export function nextRacketGoal(stars: Readonly<Record<string, number>>): RacketGoal | null {
  const total = sumStars(stars);
  const locked = RACKETS.filter((r) => !isRacketUnlocked(r, stars));
  const goals = locked.map((racket): RacketGoal => {
    const u = racket.unlock!;
    return u.kind === 'stars' ? { racket, starsLeft: u.stars - total, stage: null } : { racket, starsLeft: 0, stage: u.stage };
  });
  const order = (g: RacketGoal): number => (g.stage ? ALL_STAGES.findIndex((st) => st.id === g.stage) * 3 : total + g.starsLeft);
  return goals.reduce<RacketGoal | null>((best, g) => (best === null || order(g) < order(best) ? g : best), null);
}
