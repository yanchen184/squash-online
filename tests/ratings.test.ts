import { describe, expect, it } from 'vitest';
import { CHARACTERS, characterOf, type CharacterId } from '../src/game/characters';
import { RATING_MAX, RATING_MIN, ratingsOf, type RatingKey } from '../src/game/ratings';

const score = (id: CharacterId, key: RatingKey): number =>
  ratingsOf(characterOf(id).style).find((r) => r.key === key)!.score;

describe('ratingsOf', () => {
  it('gives four integer scores in 1..10 for every character', () => {
    for (const c of CHARACTERS) {
      const rs = ratingsOf(c.style);
      expect(rs.map((r) => r.label)).toEqual(['速度', '力量', '準度', '體力']);
      for (const r of rs) {
        expect(Number.isInteger(r.score)).toBe(true);
        expect(r.score).toBeGreaterThanOrEqual(RATING_MIN);
        expect(r.score).toBeLessThanOrEqual(RATING_MAX);
      }
    }
  });

  it('matches the current sim tables', () => {
    const table = Object.fromEntries(CHARACTERS.map((c) => [c.id, ratingsOf(c.style).map((r) => r.score)]));
    expect(table).toEqual({
      dada: [6, 6, 6, 6],
      xiaobai: [4, 9, 5, 7],
      baobo: [8, 5, 6, 5],
      jimmy: [6, 5, 9, 7],
    });
  });

  it('達達 is balanced: all four scores equal', () => {
    expect(new Set(ratingsOf('allround').map((r) => r.score)).size).toBe(1);
  });

  it.each<[CharacterId, RatingKey]>([
    ['xiaobai', 'power'],
    ['baobo', 'speed'],
    ['jimmy', 'accuracy'],
  ])('%s has the strictly highest %s', (id, key) => {
    const others = CHARACTERS.filter((c) => c.id !== id).map((c) => score(c.id, key));
    expect(score(id, key)).toBeGreaterThan(Math.max(...others));
  });
});
