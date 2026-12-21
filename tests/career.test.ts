import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ALL_STAGES, TOURS, starsFor, stageById } from '../src/career/tour';
import { DAILY_GOALS, addProgress, dailyFor, previousDay, type MatchFacts } from '../src/career/daily';
import {
  DAILY_XP, STARTER, applyMatch, emptyProgress, isLocked, isStageOpen, levelOf, nextStage, parseProgress, rollDay, weathersAt,
} from '../src/career/progress';
import { AdPolicy, MIDGAME_GAP_MS, REWARDED_GAP_MS } from '../src/platform/adpolicy';
import { EN } from '../src/i18n/en';

const facts = (o: Partial<MatchFacts> = {}): MatchFacts => ({ won: true, perfect: 0, longest: 0, kills: 0, stars: 3, ...o });
const DAY = '2026-12-22';

describe('tour stars', () => {
  it('scores a loss 0 and a dropped game 1', () => {
    expect(starsFor(false, [0, 1], [5, 11])).toBe(0);
    expect(starsFor(true, [2, 1], [11, 2])).toBe(1);
  });
  it('rewards a dominant straight win', () => {
    expect(starsFor(true, [1, 0], [11, 3])).toBe(3);
    expect(starsFor(true, [1, 0], [11, 7])).toBe(2);
    expect(starsFor(true, [1, 0], [11, 9])).toBe(1);
  });
  it('has unique stage ids and difficulty never drops along the path', () => {
    const order = { easy: 0, normal: 1, hard: 2 } as const;
    expect(new Set(ALL_STAGES.map((s) => s.id)).size).toBe(ALL_STAGES.length);
    for (let i = 1; i < ALL_STAGES.length; i++) {
      expect(order[ALL_STAGES[i]!.difficulty]).toBeGreaterThanOrEqual(order[ALL_STAGES[i - 1]!.difficulty]);
    }
  });
});

describe('daily goals', () => {
  it('picks three distinct goals deterministically per day', () => {
    const a = dailyFor(DAY);
    expect(a).toHaveLength(3);
    expect(new Set(a).size).toBe(3);
    expect(dailyFor(DAY)).toEqual(a);
  });
  it('tracks the longest rally as a max and others as sums', () => {
    expect(addProgress('rally', 10, facts({ longest: 6 }))).toBe(10);
    expect(addProgress('rally', 4, facts({ longest: 6 }))).toBe(6);
    expect(addProgress('wins', 1, facts())).toBe(2);
    expect(addProgress('wins', 1, facts({ won: false }))).toBe(1);
  });
  it('steps back across month and year boundaries', () => {
    expect(previousDay('2027-01-01')).toBe('2026-12-31');
    expect(previousDay('2026-03-01')).toBe('2026-02-28');
  });
});

describe('progress', () => {
  it('starts with only the starter character unlocked', () => {
    const p = emptyProgress(DAY);
    expect(p.characters).toEqual([STARTER]);
    expect(isLocked(p, 'baobo')).toBe(true);
  });
  it('falls back to a fresh start on malformed storage', () => {
    expect(parseProgress('not json', DAY)).toEqual(emptyProgress(DAY));
    expect(parseProgress('{"xp":-5,"stars":{"nope":3,"club-1":9},"characters":["evil"]}', DAY).stars).toEqual({ 'club-1': 3 });
  });
  it('round-trips through JSON', () => {
    const p = applyMatch(emptyProgress(DAY), facts(), ALL_STAGES[0]!).progress;
    expect(parseProgress(JSON.stringify(p), DAY)).toEqual(p);
  });
  it('grows the streak on consecutive days and resets after a gap', () => {
    const p = emptyProgress('2026-12-21');
    expect(rollDay(p, DAY).streak).toBe(2);
    expect(rollDay(p, '2026-12-25').streak).toBe(1);
    expect(rollDay(p, DAY).daily.counts).toEqual({});
  });
  it('opens stages in order and unlocks characters on winning their stage', () => {
    let p = emptyProgress(DAY);
    expect(isStageOpen(p, ALL_STAGES[1]!)).toBe(false);
    p = applyMatch(p, facts(), stageById('club-1')).progress;
    expect(isStageOpen(p, ALL_STAGES[1]!)).toBe(true);
    expect(nextStage(p).id).toBe('club-2');
    const r = applyMatch(p, facts(), stageById('club-2'));
    expect(r.unlocked).toEqual(['baobo']);
    expect(applyMatch(r.progress, facts(), stageById('club-2')).unlocked).toEqual([]);
  });
  it('does not unlock on a loss and only counts improved stars', () => {
    const p = emptyProgress(DAY);
    expect(applyMatch(p, facts({ won: false, stars: 0 }), stageById('club-2')).unlocked).toEqual([]);
    const two = applyMatch(p, facts({ stars: 2 }), stageById('club-1')).progress;
    expect(applyMatch(two, facts({ stars: 1 }), stageById('club-1')).newStars).toBe(0);
    expect(applyMatch(two, facts({ stars: 3 }), stageById('club-1')).newStars).toBe(1);
  });
  it('pays daily goal XP once when a goal is completed', () => {
    const p = { ...emptyProgress(DAY), daily: { day: DAY, goals: ['play', 'wins', 'kills'] as const, counts: { play: 2 }, bonus: false } };
    const r = applyMatch({ ...p, daily: { ...p.daily, goals: [...p.daily.goals] } }, facts({ won: false, stars: 0 }), null);
    expect(r.completedGoals).toEqual(['play']);
    expect(r.xp).toBe(15 + DAILY_XP);
    expect(applyMatch(r.progress, facts({ won: false, stars: 0 }), null).completedGoals).toEqual([]);
  });
  it('levels up on the XP curve and gates weathers by level', () => {
    expect(levelOf(0)).toEqual({ level: 1, into: 0, need: 100 });
    expect(levelOf(250).level).toBe(3);
    expect(weathersAt(1)).toEqual(['clear']);
    expect(weathersAt(8)).toContain('aurora');
  });
});

describe('ad policy', () => {
  it('waits a full gap before the first midgame ad and between ads', () => {
    const ads = new AdPolicy(0);
    expect(ads.canMidgame(MIDGAME_GAP_MS - 1)).toBe(false);
    expect(ads.canMidgame(MIDGAME_GAP_MS)).toBe(true);
    ads.adShown(MIDGAME_GAP_MS);
    expect(ads.canMidgame(MIDGAME_GAP_MS * 2 - 1)).toBe(false);
  });
  it('offers each rewarded kind once per match and never right after an ad', () => {
    const ads = new AdPolicy(0);
    expect(ads.canOffer('replay', REWARDED_GAP_MS)).toBe(true);
    ads.markOffered('replay');
    expect(ads.canOffer('replay', REWARDED_GAP_MS * 5)).toBe(false);
    ads.adShown(REWARDED_GAP_MS * 5);
    expect(ads.canOffer('double', REWARDED_GAP_MS * 5 + 1)).toBe(false);
    ads.newMatch();
    expect(ads.canOffer('replay', REWARDED_GAP_MS * 6)).toBe(true);
  });
});

describe('english strings', () => {
  const cjk = /[\u3400-\u9fff\uff00-\uffef]/;
  it('translates every tour name and daily goal label without CJK', () => {
    const keys = [...TOURS.map((t) => t.name), ...Object.values(DAILY_GOALS).map((g) => g.label)];
    for (const k of keys) {
      expect(EN[k], k).toBeDefined();
      expect(cjk.test(EN[k]!), k).toBe(false);
    }
  });
  it('translates every CJK text in index.html', () => {
    const html = readFileSync('index.html', 'utf8').replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<!--[\s\S]*?-->/g, '');
    const texts = [...html.matchAll(/>([^<]+)</g)].map((m) => m[1]!.trim())
      .concat([...html.matchAll(/(?:aria-label|placeholder|title|alt)="([^"]+)"/g)].map((m) => m[1]!.trim()))
      .filter((t) => cjk.test(t));
    const missing = [...new Set(texts)].filter((t) => EN[t] === undefined);
    expect(missing).toEqual([]);
  });
});
