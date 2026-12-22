import { describe, expect, it } from 'vitest';
import { applyMatch, emptyProgress, equipRacket, parseProgress } from '../src/career/progress';
import { DEFAULT_RACKET, RACKETS, nextRacketGoal, unlockedRackets } from '../src/career/rackets';
import { ALL_STAGES, stageById } from '../src/career/tour';
import type { MatchFacts } from '../src/career/daily';
import { EN } from '../src/i18n/en';

const DAY = '2026-12-22';
const win = (stars: number): MatchFacts => ({ won: true, perfect: 0, longest: 0, kills: 0, stars });
const allStars = (n: number, upTo: number): Record<string, number> =>
  Object.fromEntries(ALL_STAGES.slice(0, upTo).map((s) => [s.id, n]));

describe('racket skins', () => {
  it('has six unlockable skins plus the standard racket, each tied to a real stage or reachable star count', () => {
    const locked = RACKETS.filter((r) => r.unlock);
    expect(locked).toHaveLength(6);
    for (const r of locked) {
      if (r.unlock!.kind === 'stage') expect(stageById(r.unlock!.stage)).not.toBeNull();
      else expect(r.unlock!.stars).toBeLessThanOrEqual(ALL_STAGES.length * 3);
      expect(r.flash).toHaveLength(7);
      expect(r.perfect).toHaveLength(7);
    }
  });

  it('stage skins never share a stage with a character unlock', () => {
    for (const r of RACKETS) {
      if (r.unlock?.kind === 'stage') expect(stageById(r.unlock.stage)!.unlocks).toBeUndefined();
    }
  });

  it('starts with only the standard racket', () => {
    expect(unlockedRackets({})).toEqual([DEFAULT_RACKET]);
    expect(emptyProgress(DAY).racket).toBe(DEFAULT_RACKET);
  });

  it('winning club-3 unlocks Ember and reports it once', () => {
    const p = { ...emptyProgress(DAY), stars: { 'club-1': 1, 'club-2': 1 } };
    const r = applyMatch(p, win(1), stageById('club-3'));
    expect(r.rackets).toEqual(['ember']);
    const again = applyMatch(r.progress, win(3), stageById('club-3'));
    expect(again.rackets).not.toContain('ember');
  });

  it('crossing 6 total stars unlocks Tidal', () => {
    const p = { ...emptyProgress(DAY), stars: { 'club-1': 3, 'club-2': 2 } };
    expect(applyMatch(p, win(1), stageById('club-3')).rackets).toEqual(['ember', 'tidal']);
  });

  it('a loss unlocks nothing', () => {
    const p = { ...emptyProgress(DAY), stars: { 'club-1': 1, 'club-2': 1 } };
    expect(applyMatch(p, { ...win(0), won: false }, stageById('club-3')).rackets).toEqual([]);
  });

  it('every skin is unlocked with all 36 stars', () => {
    expect(unlockedRackets(allStars(3, ALL_STAGES.length))).toHaveLength(RACKETS.length);
    expect(nextRacketGoal(allStars(3, ALL_STAGES.length))).toBeNull();
  });

  it('next goal points at the nearest locked skin', () => {
    expect(nextRacketGoal({})?.racket.id).toBe('ember');
    expect(nextRacketGoal({ 'club-1': 1, 'club-2': 1, 'club-3': 1 })).toMatchObject({ racket: { id: 'tidal' }, starsLeft: 3 });
  });

  it('only equips unlocked skins and drops a stored skin that is no longer unlocked', () => {
    const p = emptyProgress(DAY);
    expect(equipRacket(p, 'aurora').racket).toBe(DEFAULT_RACKET);
    const won = { ...p, stars: { 'club-1': 1, 'club-2': 1, 'club-3': 1 } };
    expect(equipRacket(won, 'ember').racket).toBe('ember');
    expect(parseProgress(JSON.stringify({ ...won, racket: 'ember' }), DAY).racket).toBe('ember');
    expect(parseProgress(JSON.stringify({ racket: 'aurora' }), DAY).racket).toBe(DEFAULT_RACKET);
    expect(parseProgress(JSON.stringify({ racket: 'nope' }), DAY).racket).toBe(DEFAULT_RACKET);
  });

  it('reads saves from before rackets existed', () => {
    expect(parseProgress(JSON.stringify({ xp: 10, stars: { 'club-1': 2 } }), DAY).racket).toBe(DEFAULT_RACKET);
  });

  it('has English names for every skin', () => {
    for (const r of RACKETS) expect(EN[r.name]).toBeTruthy();
  });
});
