import { CHARACTER_IDS, type CharacterId, isCharacterId } from '../game/characters';
import type { CourtChoice } from '../game/settings';
import type { WeatherId } from '../game/weather';
import { addProgress, DAILY_GOALS, DAILY_IDS, type DailyId, dailyFor, type MatchFacts, previousDay } from './daily';
import { DEFAULT_RACKET, isRacketId, isRacketUnlocked, racketOf, type RacketId, unlockedRackets } from './rackets';
import { ALL_STAGES, type Stage, stageById, TOURS } from './tour';

export const PROGRESS_KEY = 'wallrally.cg.progress.v1';
export const STARTER: CharacterId = 'dada';
export const DAILY_XP = 50;
export const DAILY_BONUS_XP = 100;
export const GLASS_LEVEL = 5;

/** Weather unlocked at each player level. */
export const WEATHER_LEVELS: Readonly<Record<WeatherId, number>> = { clear: 1, dusk: 2, sakura: 3, snow: 4, night: 6, aurora: 8 };

export interface Daily {
  readonly day: string;
  readonly goals: readonly DailyId[];
  readonly counts: Readonly<Partial<Record<DailyId, number>>>;
  readonly bonus: boolean;
}

export interface Progress {
  readonly xp: number;
  readonly stars: Readonly<Record<string, number>>;
  readonly characters: readonly CharacterId[];
  readonly daily: Daily;
  readonly streak: number;
  readonly hintSeen: boolean;
  /** Equipped racket skin; the unlocked set follows from stars. */
  readonly racket: RacketId;
}

export function emptyProgress(day: string): Progress {
  return { xp: 0, stars: {}, characters: [STARTER], daily: newDaily(day), streak: 1, hintSeen: false, racket: DEFAULT_RACKET };
}

function newDaily(day: string): Daily {
  return { day, goals: dailyFor(day), counts: {}, bonus: false };
}

const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;

/** Reads stored progress; anything malformed falls back to a fresh start. */
export function parseProgress(raw: string | null, today: string): Progress {
  const fresh = emptyProgress(today);
  if (!raw) return fresh;
  let o: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return fresh;
    o = parsed as Record<string, unknown>;
  } catch {
    return fresh;
  }
  const stars: Record<string, number> = {};
  if (typeof o.stars === 'object' && o.stars !== null) {
    for (const [id, n] of Object.entries(o.stars)) if (stageById(id) && isCount(n)) stars[id] = Math.min(3, Math.floor(n));
  }
  const chars = Array.isArray(o.characters) ? o.characters.filter(isCharacterId) : [];
  const d = typeof o.daily === 'object' && o.daily !== null ? (o.daily as Record<string, unknown>) : {};
  const counts: Partial<Record<DailyId, number>> = {};
  if (typeof d.counts === 'object' && d.counts !== null) {
    for (const id of DAILY_IDS) {
      const n = (d.counts as Record<string, unknown>)[id];
      if (isCount(n)) counts[id] = n;
    }
  }
  const daily: Daily = isDay(d.day) ? { day: d.day, goals: dailyFor(d.day), counts, bonus: d.bonus === true } : fresh.daily;
  const p: Progress = {
    xp: isCount(o.xp) ? Math.floor(o.xp) : 0,
    stars,
    characters: [...new Set<CharacterId>([STARTER, ...chars])],
    daily,
    streak: isCount(o.streak) && o.streak >= 1 ? Math.floor(o.streak) : 1,
    hintSeen: o.hintSeen === true,
    racket: isRacketId(o.racket) && isRacketUnlocked(racketOf(o.racket), stars) ? o.racket : DEFAULT_RACKET,
  };
  return rollDay(p, today);
}

/** Starts a new set of daily goals on a new date; playing on consecutive days grows the streak. */
export function rollDay(p: Progress, today: string): Progress {
  if (p.daily.day === today) return p;
  const streak = p.daily.day === previousDay(today) ? p.streak + 1 : 1;
  return { ...p, daily: newDaily(today), streak };
}

/** XP needed to go from level n to n+1. */
export const xpForLevel = (n: number): number => 100 + 50 * (n - 1);

export interface Level {
  readonly level: number;
  readonly into: number;
  readonly need: number;
}

export function levelOf(xp: number): Level {
  let level = 1;
  let left = xp;
  while (left >= xpForLevel(level)) {
    left -= xpForLevel(level);
    level += 1;
  }
  return { level, into: left, need: xpForLevel(level) };
}

export function weathersAt(level: number): WeatherId[] {
  return (Object.keys(WEATHER_LEVELS) as WeatherId[]).filter((w) => WEATHER_LEVELS[w] <= level);
}

export function courtsAt(level: number): CourtChoice[] {
  return level >= GLASS_LEVEL ? ['club', 'glass'] : ['club'];
}

export function isLocked(p: Progress, c: CharacterId): boolean {
  return !p.characters.includes(c);
}

export const lockedCharacters = (p: Progress): CharacterId[] => CHARACTER_IDS.filter((c) => isLocked(p, c));

/** A stage is open when it is the first one or the stage before it has been won. */
export function isStageOpen(p: Progress, stage: Stage): boolean {
  const i = ALL_STAGES.indexOf(stage);
  return i <= 0 || (p.stars[ALL_STAGES[i - 1]!.id] ?? 0) > 0;
}

/** The first stage not yet won; after the last tour, the stage with the fewest stars. */
export function nextStage(p: Progress): Stage {
  const open = ALL_STAGES.find((s) => (p.stars[s.id] ?? 0) === 0);
  if (open) return open;
  return ALL_STAGES.reduce((best, s) => ((p.stars[s.id] ?? 0) < (p.stars[best.id] ?? 0) ? s : best), ALL_STAGES[0]!);
}

export function totalStars(p: Progress): number {
  return Object.values(p.stars).reduce((a, b) => a + b, 0);
}

export const MAX_STARS = ALL_STAGES.length * 3;

export function matchXp(f: MatchFacts, tour: boolean): number {
  if (tour) return f.won ? 50 + 25 * f.stars : 25;
  return f.won ? 40 : 15;
}

export interface MatchReward {
  readonly progress: Progress;
  readonly xp: number;
  readonly levelUp: boolean;
  readonly unlocked: readonly CharacterId[];
  readonly completedGoals: readonly DailyId[];
  readonly newStars: number;
  readonly rackets: readonly RacketId[];
}

/** Applies a finished match: stars, character unlocks, daily goals and XP. */
export function applyMatch(p: Progress, f: MatchFacts, stage: Stage | null): MatchReward {
  const before = p.stars[stage?.id ?? ''] ?? 0;
  const stars = stage && f.stars > before ? { ...p.stars, [stage.id]: f.stars } : p.stars;
  const newStars = stage ? Math.max(0, f.stars - before) : 0;
  const unlock = stage?.unlocks && f.won && isLocked(p, stage.unlocks) ? [stage.unlocks] : [];
  const counted: MatchFacts = { ...f, stars: newStars };
  const counts: Partial<Record<DailyId, number>> = { ...p.daily.counts };
  const completedGoals: DailyId[] = [];
  for (const id of p.daily.goals) {
    const was = counts[id] ?? 0;
    const now = addProgress(id, was, counted);
    counts[id] = now;
    if (was < DAILY_GOALS[id].target && now >= DAILY_GOALS[id].target) completedGoals.push(id);
  }
  const allDone = p.daily.goals.every((id) => (counts[id] ?? 0) >= DAILY_GOALS[id].target);
  const bonus = allDone && !p.daily.bonus;
  const xp = matchXp(f, stage !== null) + completedGoals.length * DAILY_XP + (bonus ? DAILY_BONUS_XP : 0);
  const progress: Progress = {
    ...p,
    xp: p.xp + xp,
    stars,
    characters: [...p.characters, ...unlock],
    daily: { ...p.daily, counts, bonus: p.daily.bonus || allDone },
  };
  const had = unlockedRackets(p.stars);
  const rackets = unlockedRackets(stars).filter((r) => !had.includes(r));
  return { progress, xp, levelUp: levelOf(progress.xp).level > levelOf(p.xp).level, unlocked: unlock, completedGoals, newStars, rackets };
}

/** Equips a racket when it is unlocked; otherwise returns the progress unchanged. */
export function equipRacket(p: Progress, id: RacketId): Progress {
  return isRacketUnlocked(racketOf(id), p.stars) ? { ...p, racket: id } : p;
}

export function addXp(p: Progress, xp: number): Progress {
  return { ...p, xp: p.xp + xp };
}

export function tourCleared(p: Progress, tourIndex: number): boolean {
  const tour = TOURS[tourIndex];
  return tour !== undefined && tour.stages.every((s) => (p.stars[s.id] ?? 0) > 0);
}
